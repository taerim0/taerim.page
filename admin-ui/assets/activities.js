// @ts-check
/**
 * 활동 목록 (/activities, 설계 15-5, 23) — 글 목록(list.js, 시안 M-6)과 같은 틀
 * - 위: 꼬리표(전체 · 많이 쓴 4개 · 기타 + 개수) · 영어(있음·없음) · 찾기(제목·내용, "#꼬리표"는 꼬리표로 거름) · [+ 새 활동]
 * - 왼쪽 목록: 줄마다 [꼬리표] 제목 / 날짜 · 내용 첫 줄, 오른쪽 칸에 EN · 글자 수. 20개씩 이전·다음
 * - 오른쪽 상세(넓은 화면): 한 번 누르면 고르기, 두 번 누르거나 Enter면 편집. ↑↓로 줄 옮기기. 좁은 화면은 누르면 바로 편집
 * - 활동은 몇 개 안 돼서 한 번에 다 받아 브라우저에서 거름 (API는 그대로)
 * - 조건·고른 것은 주소(?label=…&en=…&q=…&page=…&id=…)에 → 새로고침·뒤로 가기 그대로
 */
import { ApiError, activitiesApi } from "./api.js";
import { bindCodeCopy, loadEmbedsFor, loadHighlighterFor, loadMathFor } from "./code-blocks.js";
import { charCount, renderMarkdown } from "./lib.js";
import { clearNotice, el, notify, setQuery, showFlash } from "./ui.js";

/** @typedef {import("./api.js").Activity} Activity */
/** @typedef {"" | "yes" | "no"} EnFilter */
/** 화면 상태 = 주소의 ?… (label: "" = 전체, "-" = 기타, 그 밖 = 그 꼬리표) @typedef {{ label: string, en: EnFilter, q: string, page: number, id: number | null }} ListState */

/** 공개 사이트 주소 ([아카이브에서 보기]) */
const SITE_ORIGIN = "https://taerim.page";
/** 이 폭 이상이면 오른쪽 상세 (CSS의 .list-layout과 같게) */
const WIDE = matchMedia("(min-width: 1000px)");
const PAGE_SIZE = 20;
/** 꼬리표 나눔 버튼에 따로 보일 수 (나머지는 "기타") */
const LABEL_BUTTONS = 4;
/** 꼬리표를 비운 활동이 보이는 이름 */
const DEFAULT_LABEL = "활동";
/** "기타" 값 */
const OTHERS = "-";

/** @returns {ListState} */
function readState() {
  const params = new URLSearchParams(location.search);
  const en = params.get("en");
  const page = Number(params.get("page"));
  const id = Number(params.get("id"));
  return {
    label: params.get("label") ?? "",
    en: en === "yes" || en === "no" ? en : "",
    q: params.get("q") ?? "",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    id: Number.isInteger(id) && id >= 1 ? id : null,
  };
}

/** @param {ListState} state @param {{ replace?: boolean }} [options] */
function writeState(state, options = {}) {
  const params = new URLSearchParams();
  if (state.label) params.set("label", state.label);
  if (state.en) params.set("en", state.en);
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.page > 1) params.set("page", String(state.page));
  if (state.id !== null) params.set("id", String(state.id));
  if (options.replace) {
    const search = params.toString();
    history.replaceState(null, "", search ? `?${search}` : location.pathname);
  } else setQuery(params);
}

/** 조건을 바꾸고 다시 그린다. 조건이 바뀌면 1쪽부터, 고른 것은 새로 @param {Partial<ListState>} change */
function update(change) {
  writeState({ ...readState(), page: 1, id: null, ...change });
  render();
}

const list = /** @type {HTMLUListElement} */ (document.getElementById("activity-list"));
const summary = /** @type {HTMLElement} */ (document.getElementById("summary"));
const pager = /** @type {HTMLElement} */ (document.getElementById("pager"));
const detail = /** @type {HTMLElement} */ (document.getElementById("detail"));
const search = /** @type {HTMLInputElement} */ (document.getElementById("search"));

/** @type {Activity[]} 전부 (최신 순) */
let activities = [];
/** 지금 쪽에 보이는 것 @type {Activity[]} */
let items = [];
/** 꼬리표 버튼에 따로 보이는 꼬리표 (많이 쓴 순) @type {string[]} */
let topLabels = [];

const labelOf = (/** @type {Activity} */ activity) => activity.label || DEFAULT_LABEL;
const hasEnglish = (/** @type {Activity} */ activity) => Boolean(activity.labelEn || activity.titleEn || activity.bodyEn);

/** 내용 첫 줄 (Markdown 기호를 대충 걷어 냄. 숫자는 "1. " 같은 목록 번호만) @param {string} body */
function firstLine(body) {
  const line = body.split("\n").map((text) => text.trim()).find((text) => text !== "" && !text.startsWith("```")) ?? "";
  return line.replace(/^[>#\-*\s]*(?:\d{1,3}[.)]\s+)?/, "").replace(/\[!\w+\][+-]?/, "").replace(/[*_`]/g, "").trim();
}

/** 찾기 글자 → 낱말 + 꼬리표 ("#수상 대회" → words ["대회"], labels ["수상"]) @param {string} text */
function parseSearch(text) {
  const labels = [];
  const words = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (word.startsWith("#") && word.length > 1) labels.push(word.slice(1).toLowerCase());
    else words.push(word.toLowerCase());
  }
  return { words, labels };
}

/** @param {ListState} state */
function filtered(state) {
  const { words, labels } = parseSearch(state.q);
  return activities.filter((activity) => {
    const label = labelOf(activity);
    if (state.label === OTHERS ? topLabels.includes(label) : state.label && label !== state.label) return false;
    if (state.en === "yes" && !hasEnglish(activity)) return false;
    if (state.en === "no" && hasEnglish(activity)) return false;
    if (labels.length > 0 && !labels.every((wanted) => [label, activity.labelEn ?? ""].some((name) => name.toLowerCase().includes(wanted)))) return false;
    const haystack = [activity.title, activity.body, activity.titleEn ?? "", activity.bodyEn ?? ""].join("\n").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

function render() {
  const state = readState();
  renderFilters(state);
  const shown = filtered(state);
  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(state.page, totalPages);
  items = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filteredOut = Boolean(state.label || state.en || state.q.trim());
  summary.textContent = shown.length === 0 ? (filteredOut ? "조건에 맞는 활동이 없어요." : "아직 활동이 없어요. ‘+ 새 활동’으로 첫 활동을 써 보세요.") : "";
  summary.hidden = shown.length !== 0;
  const selected = items.find((activity) => activity.id === state.id) ?? items[0] ?? null;
  if (selected?.id !== state.id || page !== state.page) writeState({ ...state, page, id: selected?.id ?? null }, { replace: true });
  list.replaceChildren(...items.map((activity) => activityRow(activity, activity.id === selected?.id)));
  renderDetail(selected);
  renderPager(page, totalPages);
}

/** 꼬리표 버튼 (전체 · 많이 쓴 4개 · 기타) + 개수 @param {ListState} state */
function renderFilters(state) {
  const counts = new Map();
  for (const activity of activities) counts.set(labelOf(activity), (counts.get(labelOf(activity)) ?? 0) + 1);
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
  topLabels = sorted.slice(0, LABEL_BUTTONS).map(([name]) => name);
  const others = sorted.slice(LABEL_BUTTONS).reduce((sum, [, count]) => sum + count, 0);
  const button = (/** @type {string} */ value, /** @type {string} */ name, /** @type {number} */ count) =>
    el("button", { type: "button", "aria-pressed": String(state.label === value), onClick: () => update({ label: value }) }, name, " ", el("span", { class: "seg-count" }, String(count)));
  $("label-filter").replaceChildren(
    button("", "전체", activities.length),
    ...topLabels.map((name) => button(name, name, counts.get(name) ?? 0)),
    others > 0 ? button(OTHERS, "기타", others) : "",
  );
  for (const en of document.querySelectorAll("[data-en]")) {
    en.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (en).dataset.en === state.en));
  }
  const english = activities.filter(hasEnglish).length;
  for (const slot of document.querySelectorAll("[data-count]")) {
    slot.textContent = String(/** @type {HTMLElement} */ (slot).dataset.count === "en-yes" ? english : activities.length - english);
  }
  if (document.activeElement !== search) search.value = state.q;
}

/** @param {string} id */
function $(id) {
  return /** @type {HTMLElement} */ (document.getElementById(id));
}

/** 목록 한 줄 @param {Activity} activity @param {boolean} selected */
function activityRow(activity, selected) {
  const english = hasEnglish(activity);
  const length = charCount(activity.body);
  const link = el(
    "a",
    { class: "admin-row act-row", href: `/activities/edit/${activity.id}`, "data-id": String(activity.id), "aria-current": selected ? "true" : "false" },
    el(
      "span",
      { class: "row-main" },
      el("span", { class: "row-title" }, el("span", { class: "activity-badge" }, labelOf(activity)), " ", activity.title),
      el("span", { class: "row-sub" }, el("time", { datetime: activity.date }, activity.date.replaceAll("-", ".")), activity.body ? el("span", { class: "row-snippet" }, firstLine(activity.body)) : ""),
    ),
    el("span", { class: `row-english ${english ? "en-done" : "en-none"}` }, english ? "EN 있음" : "EN 없음"),
    el("span", { class: "row-views" }, length > 0 ? length.toLocaleString("ko-KR") : "—", el("small", {}, "자")),
  );
  return el("li", {}, link);
}

/** 지금 고른 활동으로 상세를 다시 그림 (묶음을 불러오는 동안 다른 줄을 골랐을 수 있음) */
function redrawDetail() {
  renderDetail(items.find((activity) => activity.id === readState().id) ?? null);
}

/** 오른쪽 상세 @param {Activity | null} activity */
function renderDetail(activity) {
  if (!activity || !WIDE.matches) {
    detail.hidden = true;
    return;
  }
  const english = hasEnglish(activity);
  const length = charCount(activity.body);
  const body = el("article", { class: "preview act-detail-body" });
  if (activity.body) {
    loadHighlighterFor(activity.body, redrawDetail);
    loadMathFor(activity.body, redrawDetail);
    loadEmbedsFor(activity.body, redrawDetail);
    // 우리 렌더러가 만든 HTML만 넣음 (편집 미리보기와 같음)
    body.innerHTML = renderMarkdown(activity.body);
  }
  detail.replaceChildren(
    el(
      "div",
      { class: "detail-head" },
      el("p", { class: "detail-pills" }, el("span", { class: "activity-badge" }, labelOf(activity)), activity.labelEn ? el("span", { class: "pill draft", lang: "en" }, activity.labelEn) : ""),
      el("h2", { class: "detail-title" }, activity.title),
      activity.titleEn ? el("p", { class: "detail-summary", lang: "en" }, activity.titleEn) : "",
    ),
    el(
      "div",
      { class: "detail-stats" },
      el("div", {}, el("strong", {}, activity.date.slice(5).replace("-", ".")), el("span", {}, activity.date.slice(0, 4))),
      el("div", {}, el("strong", {}, length > 0 ? length.toLocaleString("ko-KR") : "—"), el("span", {}, "내용 글자")),
      el("div", {}, el("strong", { class: english ? "en-done" : "en-none" }, english ? "있음" : "없음"), el("span", {}, "영어")),
    ),
    activity.body ? el("div", { class: "act-detail-preview" }, body) : el("p", { class: "muted act-detail-empty" }, "내용 없음 — 아카이브에 제목만 보여요"),
    el(
      "div",
      { class: "detail-actions" },
      el("a", { class: "button primary", href: `/activities/edit/${activity.id}` }, "편집"),
      el("a", { class: "button", href: `/activities/new?from=${activity.id}` }, "복제"),
      el("a", { class: "button act-detail-site", href: `${SITE_ORIGIN}/archive#activity-${activity.id}`, target: "_blank", rel: "noopener" }, "아카이브에서 보기 ↗"),
    ),
  );
  bindCodeCopy(body);
  detail.hidden = false;
}

/** 카드 안 맨 아래 이전 · n / m · 다음 @param {number} current @param {number} totalPages */
function renderPager(current, totalPages) {
  if (totalPages <= 1) {
    pager.replaceChildren();
    return;
  }
  const go = (/** @type {number} */ page) => () => {
    writeState({ ...readState(), page, id: null });
    render();
    window.scrollTo(0, 0);
  };
  pager.replaceChildren(
    el("button", { type: "button", class: "pager-link", disabled: current <= 1, onClick: go(current - 1) }, "‹ 이전"),
    el("span", { class: "muted" }, `${current} / ${totalPages}`),
    el("button", { type: "button", class: "pager-link", disabled: current >= totalPages, onClick: go(current + 1) }, "다음 ›"),
  );
}

/** 줄 고르기 (넓은 화면) @param {number} id @param {{ focus?: boolean }} [options] */
function select(id, options = {}) {
  const activity = items.find((item) => item.id === id);
  if (!activity) return;
  writeState({ ...readState(), id }, { replace: true });
  for (const row of list.querySelectorAll(".admin-row")) {
    const mine = /** @type {HTMLElement} */ (row).dataset.id === String(id);
    row.setAttribute("aria-current", String(mine));
    if (mine && options.focus) /** @type {HTMLElement} */ (row).focus();
  }
  renderDetail(activity);
}

// ── 이벤트 ──────────────────────────────────────────

for (const button of document.querySelectorAll("[data-en]")) {
  button.addEventListener("click", () => {
    const value = /** @type {HTMLElement} */ (button).dataset.en;
    update({ en: value === "yes" || value === "no" ? value : "" });
  });
}

// 찾기: 멈추고 0.3초 뒤에 (한글 조합 중에는 기다림)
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

// 줄: 넓은 화면에서 마우스로 누르면 고르기 (키보드 Enter = 링크대로 편집), 두 번 누르면 편집
list.addEventListener("click", (event) => {
  const row = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest(".admin-row"));
  if (!row || !WIDE.matches || event.detail === 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (event.detail >= 2) location.href = /** @type {HTMLAnchorElement} */ (row).href;
  else select(Number(row.dataset.id));
});

// ↑↓: 줄 옮기기 (넓은 화면, 글자 칸 밖에서)
document.addEventListener("keydown", (event) => {
  if (!WIDE.matches || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
  const target = event.target;
  if (target instanceof Element && target.closest("input, textarea, select, dialog")) return;
  const current = items.findIndex((activity) => activity.id === readState().id);
  const next = items[Math.min(items.length - 1, Math.max(0, current + (event.key === "ArrowDown" ? 1 : -1)))];
  if (!next) return;
  event.preventDefault();
  select(next.id, { focus: true });
});

WIDE.addEventListener("change", redrawDetail);
window.addEventListener("popstate", render);

async function load() {
  summary.textContent = "불러오는 중…";
  try {
    activities = await activitiesApi.list();
  } catch (error) {
    summary.textContent = "";
    notify(error instanceof ApiError ? error.message : "활동을 불러오지 못했어요");
    return;
  }
  clearNotice();
  render();
}

// 첫 목록을 그린 뒤에 남겨 둔 알림을 보여준다
void load().then(showFlash);
