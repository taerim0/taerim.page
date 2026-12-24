// @ts-check
/**
 * 프로젝트 목록 (/projects, 설계 18, 23) — 글 목록(list.js, 시안 M-6)과 같은 틀
 * - 위: 상태(전체·진행 중·끝남·쉬는 중 + 개수) · 공개(전체·공개·숨김) · 찾기(이름·소개, "#태그"는 태그로 거름) · [휴지통 n] · [+ 새 프로젝트]
 * - 왼쪽 목록: 줄 순서 = 공개 /projects 카드 순서. 줄마다 작은 3:1 그림 · 이름 / 태그 · 기간, 오른쪽 칸에 상태 · 숨김 · 본문
 * - 순서: 시작한 달 최신순. 같은 달끼리만, 거르지 않았을 때(전체·찾기 없음) 손잡이로 끌기 + ▲▼ (바로 저장)
 * - 오른쪽 상세(넓은 화면): 공개 카드 미리보기 + 정보 + [편집] [사이트에서 보기 ↗]. 한 번 누르면 고르기, 두 번·Enter = 편집, ↑↓
 * - [휴지통 n]: 목록이 휴지통 프로젝트로, 상세에 [되살리기] [완전 삭제]
 * - 조건·고른 것은 주소(?status=…&visible=…&q=…&trash=1&id=…)에
 */
import { ApiError, projectsApi } from "./api.js";
import { charCount, normalizeTag } from "./lib.js";
import { cardTarget, clampCardTags, DEFAULT_THUMBNAIL, isImageUrl, period, projectCard, STATUS_NAMES } from "./project-card.js";
import { clearNotice, confirmDialog, el, notify, setQuery, showFlash } from "./ui.js";

/** @typedef {import("./api.js").Project} Project */
/** @typedef {"" | Project["status"]} StatusFilter */
/** @typedef {"" | "yes" | "no"} VisibleFilter */
/** @typedef {{ status: StatusFilter, visible: VisibleFilter, q: string, trash: boolean, id: number | null }} ListState */

/** 공개 사이트 주소 ([사이트에서 보기]) */
const SITE_ORIGIN = "https://taerim.page";
/** 이 폭 이상이면 오른쪽 상세 (CSS의 .list-layout과 같게) */
const WIDE = matchMedia("(min-width: 1000px)");

/** @returns {ListState} */
function readState() {
  const params = new URLSearchParams(location.search);
  const status = params.get("status");
  const visible = params.get("visible");
  const id = Number(params.get("id"));
  return {
    status: status === "active" || status === "done" || status === "paused" ? status : "",
    visible: visible === "yes" || visible === "no" ? visible : "",
    q: params.get("q") ?? "",
    trash: params.get("trash") === "1",
    id: Number.isInteger(id) && id >= 1 ? id : null,
  };
}

/** @param {ListState} state @param {{ replace?: boolean }} [options] */
function writeState(state, options = {}) {
  const params = new URLSearchParams();
  if (state.status) params.set("status", state.status);
  if (state.visible) params.set("visible", state.visible);
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.trash) params.set("trash", "1");
  if (state.id !== null) params.set("id", String(state.id));
  if (options.replace) {
    const search = params.toString();
    history.replaceState(null, "", search ? `?${search}` : location.pathname);
  } else setQuery(params);
}

/** @param {Partial<ListState>} change */
function update(change) {
  writeState({ ...readState(), id: null, ...change });
  render();
}

/** 찾기 글자 → 낱말 + 태그 @param {string} text */
function parseSearch(text) {
  const tags = [];
  const words = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (word.startsWith("#") && word.length > 1) {
      const tag = normalizeTag(word.slice(1));
      if (tag) tags.push(tag);
    } else words.push(word.toLowerCase());
  }
  return { words, tags };
}

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const list = /** @type {HTMLUListElement} */ ($("project-list"));
const summary = $("summary");
const detail = $("detail");
const search = /** @type {HTMLInputElement} */ ($("search"));

/** @type {Project[]} 보이는 순서 */
let projects = [];
/** @type {Project[]} */
let trash = [];
/** 지금 목록에 보이는 것 @type {Project[]} */
let items = [];
let busy = false;

/** 거르지 않았는지 (순서 바꾸기는 이때만) @param {ListState} state */
const unfiltered = (state) => !state.trash && !state.status && !state.visible && !state.q.trim();

/** 순서를 서로 바꿀 수 있는지 (시작한 달이 같을 때만) @param {Project | undefined} a @param {Project | undefined} b */
const sameMonth = (a, b) => a !== undefined && b !== undefined && a.startedOn === b.startedOn;

/** @param {ListState} state */
function filtered(state) {
  const { words, tags } = parseSearch(state.q);
  return (state.trash ? trash : projects).filter((project) => {
    if (state.status && project.status !== state.status) return false;
    if (state.visible === "yes" && !project.visible) return false;
    if (state.visible === "no" && project.visible) return false;
    if (!tags.every((tag) => project.tags.includes(tag))) return false;
    const haystack = `${project.title}\n${project.summary ?? ""}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

function render() {
  const state = readState();
  renderFilters(state);
  items = filtered(state);
  const canOrder = unfiltered(state) && items.length > 1;
  const help = $("order-help");
  help.hidden = state.trash || items.length < 2;
  help.textContent = canOrder ? "시작한 달이 최근인 것부터 보여요. 순서는 같은 달끼리만 바꿔요" : "순서는 거르지 않은 전체 목록에서 바꿔요";
  summary.textContent = items.length > 0
    ? ""
    : state.trash
      ? "휴지통이 비어 있어요."
      : unfiltered(state)
        ? "아직 프로젝트가 없어요. ‘+ 새 프로젝트’로 첫 카드를 만들어 보세요."
        : "조건에 맞는 프로젝트가 없어요.";
  summary.hidden = items.length > 0;
  const selected = items.find((project) => project.id === state.id) ?? items[0] ?? null;
  if (selected?.id !== state.id) writeState({ ...state, id: selected?.id ?? null }, { replace: true });
  list.classList.toggle("can-order", canOrder);
  list.replaceChildren(...items.map((project, index) => projectRow(project, index, project.id === selected?.id, canOrder, state.trash)));
  renderDetail(selected, state.trash);
}

/** @param {ListState} state */
function renderFilters(state) {
  for (const button of document.querySelectorAll("[data-status]")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.status === state.status));
  }
  for (const button of document.querySelectorAll("[data-visible]")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.visible === state.visible));
  }
  const source = state.trash ? trash : projects;
  const counts = /** @type {Record<string, number>} */ ({
    all: source.length,
    active: source.filter((p) => p.status === "active").length,
    done: source.filter((p) => p.status === "done").length,
    paused: source.filter((p) => p.status === "paused").length,
    visible: source.filter((p) => p.visible).length,
    hidden: source.filter((p) => !p.visible).length,
  });
  for (const slot of document.querySelectorAll("[data-count]")) slot.textContent = String(counts[/** @type {HTMLElement} */ (slot).dataset.count ?? ""] ?? "");
  const toggle = $("trash-toggle");
  toggle.hidden = trash.length === 0 && !state.trash;
  toggle.setAttribute("aria-pressed", String(state.trash));
  $("trash-count").textContent = String(trash.length);
  if (document.activeElement !== search) search.value = state.q;
}

/** 목록 한 줄 @param {Project} project @param {number} index @param {boolean} selected @param {boolean} canOrder @param {boolean} inTrash */
function projectRow(project, index, selected, canOrder, inTrash) {
  const thumb = isImageUrl(project.thumbnail) ? /** @type {string} */ (project.thumbnail) : DEFAULT_THUMBNAIL;
  const length = charCount(project.body);
  const link = el(
    "a",
    { class: "admin-row pj-row", href: inTrash ? "#" : `/projects/edit/${project.id}`, "data-id": String(project.id), "aria-current": selected ? "true" : "false" },
    el("span", { class: "pj-item-thumb" }, el("img", { src: thumb, alt: "", loading: "lazy" })),
    el(
      "span",
      { class: "row-main" },
      el("span", { class: "row-title" }, project.title),
      el(
        "span",
        { class: "row-sub" },
        project.tags.length > 0 ? el("span", { class: "row-tags" }, project.tags.map((tag) => `#${tag}`).join(" ")) : "",
        el("span", {}, period(project.startedOn, project.endedOn)),
      ),
    ),
    el(
      "span",
      { class: "row-status" },
      el("span", { class: `pill ${project.status === "active" ? "published" : "draft"}` }, STATUS_NAMES[project.status]),
      project.visible ? "" : el("span", { class: "pill editing" }, "숨김"),
    ),
    el("span", { class: `row-english ${length > 0 ? "en-done" : "en-none"}` }, length > 0 ? `본문 ${length.toLocaleString("ko-KR")}자` : "본문 없음"),
  );
  const row = el("li", { class: `pj-list-row${project.visible ? "" : " is-hidden"}` });
  if (canOrder) {
    const movable = sameMonth(project, items[index - 1]) || sameMonth(project, items[index + 1]);
    row.draggable = movable && !busy;
    row.classList.toggle("is-fixed", !movable);
    const move = (/** @type {number} */ step, /** @type {string} */ label) =>
      el("button", { type: "button", class: "project-move", "aria-label": `${project.title} ${label}`, title: label, disabled: busy || !sameMonth(project, items[index + step]), onClick: () => void moveTo(index, index + step) }, step < 0 ? "▲" : "▼");
    row.append(el("span", { class: "pj-handle", title: "끌어서 순서 바꾸기", "aria-hidden": "true" }, "⋮⋮"), link, el("span", { class: "project-moves" }, move(-1, "앞으로"), move(1, "뒤로")));
    bindDrag(row, index);
  } else row.append(link);
  return row;
}

/** 끌고 있는 줄의 번호 (없으면 -1) */
let dragIndex = -1;

/** @param {HTMLElement} row @param {number} index */
function bindDrag(row, index) {
  row.addEventListener("dragstart", (event) => {
    dragIndex = index;
    row.classList.add("is-dragging");
    event.dataTransfer?.setData("text/plain", String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  });
  row.addEventListener("dragend", () => {
    dragIndex = -1;
    for (const other of list.querySelectorAll("li")) other.classList.remove("is-dragging", "drop-before", "drop-after");
  });
  row.addEventListener("dragover", (event) => {
    if (!sameMonth(items[dragIndex], items[index])) return;
    event.preventDefault();
    // offsetY는 마우스 아래 자식 요소 기준이라 줄 기준으로 잰다
    const after = event.clientY - row.getBoundingClientRect().top > row.offsetHeight / 2;
    row.classList.toggle("drop-before", !after);
    row.classList.toggle("drop-after", after);
  });
  row.addEventListener("dragleave", () => row.classList.remove("drop-before", "drop-after"));
  row.addEventListener("drop", (event) => {
    if (!sameMonth(items[dragIndex], items[index])) return;
    event.preventDefault();
    const after = row.classList.contains("drop-after");
    row.classList.remove("drop-before", "drop-after");
    const from = dragIndex;
    let to = index + (after ? 1 : 0);
    if (from < to) to -= 1;
    void moveTo(from, to);
  });
}

/** 순서 바꾸기 (▲▼·끌어서 놓기), 바로 저장 @param {number} from @param {number} to */
async function moveTo(from, to) {
  if (busy || from === to || !sameMonth(projects[from], projects[to])) return;
  const ids = projects.map((project) => project.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, /** @type {number} */ (moved));
  busy = true;
  try {
    projects = await projectsApi.reorder(ids);
    notify("순서를 바꿨어요. 배포하면 공개 사이트에 반영돼요", "info");
  } catch (error) {
    notify(error instanceof ApiError ? error.message : "순서를 바꾸지 못했어요");
  } finally {
    busy = false;
    render();
  }
}

/** 오른쪽 상세 @param {Project | null} project @param {boolean} inTrash */
function renderDetail(project, inTrash) {
  // 좁은 화면도 휴지통은 목록 아래에 상세 ([되살리기]·[완전 삭제]가 여기에만 있음)
  if (!project || (!WIDE.matches && !inTrash)) {
    detail.hidden = true;
    return;
  }
  const length = charCount(project.body);
  const card = projectCard(project);
  const links = [project.repoUrl ? "GitHub" : "", project.siteUrl ? "사이트" : ""].filter(Boolean).join(" · ") || "—";
  const siteHref = project.body.trim() !== "" ? `${SITE_ORIGIN}/projects/${project.id}` : `${SITE_ORIGIN}/projects`;
  detail.replaceChildren(
    el("div", { class: "pj-detail-card" }, project.visible ? "" : el("p", { class: "pj-hidden-note" }, "숨김 — 공개 사이트에 안 보여요"), card),
    el(
      "dl",
      { class: "detail-meta" },
      el("dt", {}, "기간"),
      el("dd", {}, `${STATUS_NAMES[project.status]} · ${period(project.startedOn, project.endedOn)}`),
      el("dt", {}, "링크"),
      el("dd", {}, links),
      el("dt", {}, "태그"),
      el("dd", { class: "detail-tags" }, project.tags.length > 0 ? `${project.tags.length}개` : "—"),
      el("dt", {}, "본문"),
      el("dd", {}, length > 0 ? `${length.toLocaleString("ko-KR")}자` : "없음"),
      el("dt", {}, "누르면"),
      el("dd", {}, cardTarget(project)),
    ),
    inTrash
      ? el(
          "div",
          { class: "detail-actions" },
          el("button", { type: "button", class: "button primary", onClick: () => void restore(project) }, "되살리기"),
          el("button", { type: "button", class: "button danger", onClick: () => void purge(project) }, "완전 삭제"),
        )
      : el(
          "div",
          { class: "detail-actions" },
          el("a", { class: "button primary", href: `/projects/edit/${project.id}` }, "편집"),
          project.visible ? el("a", { class: "button", href: siteHref, target: "_blank", rel: "noopener" }, "사이트에서 보기 ↗") : "",
        ),
  );
  detail.hidden = false;
  clampCardTags(card);
}

/** @param {Project} project */
async function restore(project) {
  try {
    await projectsApi.restore(project.id);
    await reload();
    notify("되살렸어요 (같은 달의 맨 앞)", "info");
    update({ trash: trash.length > 0, id: project.id });
  } catch (error) {
    notify(error instanceof ApiError ? error.message : "되살리지 못했어요");
  }
}

/** @param {Project} project */
async function purge(project) {
  const ok = await confirmDialog({ title: "완전히 지울까요?", message: `"${project.title}" — 되돌릴 수 없어요.`, confirmLabel: "완전 삭제" });
  if (!ok) return;
  try {
    await projectsApi.purge(project.id);
    await reload();
    notify("완전히 지웠어요", "info");
    update({ trash: trash.length > 0 });
  } catch (error) {
    notify(error instanceof ApiError ? error.message : "지우지 못했어요");
  }
}

/** 줄 고르기 (넓은 화면) @param {number} id @param {{ focus?: boolean }} [options] */
function select(id, options = {}) {
  const project = items.find((item) => item.id === id);
  if (!project) return;
  writeState({ ...readState(), id }, { replace: true });
  for (const row of list.querySelectorAll(".admin-row")) {
    const mine = /** @type {HTMLElement} */ (row).dataset.id === String(id);
    row.setAttribute("aria-current", String(mine));
    if (mine && options.focus) /** @type {HTMLElement} */ (row).focus();
  }
  renderDetail(project, readState().trash);
}

async function reload() {
  [projects, trash] = await Promise.all([projectsApi.list(), projectsApi.list({ deleted: true })]);
}

// ── 이벤트 ──────────────────────────────────────────

for (const button of document.querySelectorAll("[data-status]")) {
  button.addEventListener("click", () => {
    const value = /** @type {HTMLElement} */ (button).dataset.status;
    update({ status: value === "active" || value === "done" || value === "paused" ? value : "" });
  });
}
for (const button of document.querySelectorAll("[data-visible]")) {
  button.addEventListener("click", () => {
    const value = /** @type {HTMLElement} */ (button).dataset.visible;
    update({ visible: value === "yes" || value === "no" ? value : "" });
  });
}
$("trash-toggle").addEventListener("click", () => update({ trash: !readState().trash, status: "", visible: "", q: "" }));

let searchTimer = 0;
search.addEventListener("input", (event) => {
  if (/** @type {InputEvent} */ (event).isComposing) return;
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => update({ q: search.value }), 300);
});
search.addEventListener("compositionend", () => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => update({ q: search.value }), 300);
});

// 줄: 넓은 화면에서 누르면 고르기, 두 번 누르면 편집 (휴지통은 좁은 화면도 고르기만). 좁은 화면은 바로 편집
list.addEventListener("click", (event) => {
  const row = /** @type {HTMLAnchorElement | null} */ (/** @type {Element} */ (event.target).closest(".admin-row"));
  if (!row) return;
  const inTrash = readState().trash;
  if (inTrash) event.preventDefault();
  // 휴지통 줄은 갈 곳이 없어서 키보드 Enter(detail 0)도 고르기
  if ((!WIDE.matches && !inTrash) || (event.detail === 0 && !inTrash) || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (event.detail >= 2 && !inTrash) location.href = row.href;
  else {
    select(Number(row.dataset.id));
    // 좁은 화면은 상세가 목록 아래라 안 보일 수 있음
    if (!WIDE.matches) detail.scrollIntoView({ block: "nearest" });
  }
});

document.addEventListener("keydown", (event) => {
  if (!WIDE.matches || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
  const target = event.target;
  if (target instanceof Element && target.closest("input, textarea, select, dialog")) return;
  const current = items.findIndex((project) => project.id === readState().id);
  const next = items[Math.min(items.length - 1, Math.max(0, current + (event.key === "ArrowDown" ? 1 : -1)))];
  if (!next) return;
  event.preventDefault();
  select(next.id, { focus: true });
});

WIDE.addEventListener("change", render);
window.addEventListener("popstate", render);
let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const card = /** @type {HTMLElement | null} */ (detail.querySelector(".pj-card"));
    if (card) clampCardTags(card);
  }, 150);
});

async function load() {
  summary.textContent = "불러오는 중…";
  try {
    await reload();
  } catch (error) {
    summary.textContent = "";
    notify(error instanceof ApiError ? error.message : "프로젝트를 불러오지 못했어요");
    return;
  }
  clearNotice();
  render();
}

void load().then(showFlash);
