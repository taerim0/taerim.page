// @ts-check
/**
 * 프로젝트 화면 (/projects, 설계 18, 22)
 * - 넓은 화면은 목록 | 쓰기 | 카드 미리보기 세 칸 (활동 화면과 같은 틀, CSS)
 * - 왼쪽 목록(보이는 순서)에서 고르면 가운데에서 고침, [+ 새 프로젝트]는 빈 칸
 * - 순서 바꾸기 = 끌어서 놓기 또는 ▲▼ (바로 저장). 새 프로젝트는 맨 앞
 * - 오른쪽 카드 미리보기 = 공개 /projects 카드와 같은 모양 (그림 3:1, 태그 두 줄 + "… +n", 누르면 어디로 가는지)
 * - 상태는 세 버튼. [끝남]을 눌렀는데 끝난 달이 비어 있으면 이번 달
 * - 대표 이미지: 칸을 눌러 고르기 · 붙여넣기 · 끌어놓기 (지금 이미지 올리기 그대로, WebP로 줄여서), [바꾸기] [빼기]
 * - 태그는 글·노트와 같은 태그: 칩 줄 끝 입력 칸(Enter·쉼표, 빈 칸 Backspace = 마지막 빼기), datalist, 많이 쓴 태그 제안
 * - 저장 = 새 것이면 POST, 있던 거면 PUT. 칸별 오류는 칸 아래. 공개 사이트는 [배포]해야 바뀜
 * - [휴지통으로] → 왼쪽 아래 휴지통에서 되살리기·완전 삭제
 * - 본문은 [본문 편집 →] 따로 화면 (설계 18-7, /projects/edit/:id)
 * - 저장 안 하고 다른 프로젝트로 가거나 떠나면 확인
 */
import { ApiError, listTags, projectsApi } from "./api.js";
import { uploadImageFile } from "./image-upload.js";
import { charCount, normalizeTag } from "./lib.js";
import { clearNotice, confirmDialog, el, formatDateTime, notify } from "./ui.js";

/** @typedef {import("./api.js").Project} Project */
/** @typedef {import("./api.js").ProjectInput} ProjectInput */
/** @typedef {ProjectInput["status"]} Status */

const TEXT_FIELDS = /** @type {const} */ (["title", "summary", "startedOn", "endedOn", "status", "repoUrl", "siteUrl", "thumbnail"]);
/** 서버 제한과 같게 (src/projects/projects.ts PROJECT_LIMITS) */
const LIMITS = { title: 100, summary: 200 };
const TAG_COUNT = 30;
/** 많이 쓴 태그 제안 수 (설계 22-5) */
const SUGGEST_COUNT = 8;
const STATUS_NAMES = { active: "진행 중", done: "끝남", paused: "쉬는 중" };
/** 공개 사이트 기본 그림과 같은 그림 (site-static/assets/default-thumbnail.svg 복사본) */
const DEFAULT_THUMBNAIL = "/assets/default-thumbnail.svg";
const SVG = "http://www.w3.org/2000/svg";
/** 공개 카드 링크 아이콘 (src/site/templates.ts GITHUB_ICON·SITE_ICON과 같은 선) */
const ICON_PATHS = {
  github: "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
  site: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
};

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const form = /** @type {HTMLFormElement} */ ($("project-form"));
const inputs = /** @type {Record<typeof TEXT_FIELDS[number], HTMLInputElement>} */ (Object.fromEntries(TEXT_FIELDS.map((field) => [field, $(field)])));
const visibleBox = /** @type {HTMLInputElement} */ ($("visible"));
const tagInput = /** @type {HTMLInputElement} */ ($("tag-input"));
const saveButton = /** @type {HTMLButtonElement} */ ($("save"));
const deleteButton = /** @type {HTMLButtonElement} */ ($("delete"));
const thumbFile = /** @type {HTMLInputElement} */ ($("thumb-file"));
const drop = $("thumb-drop");

/** @type {Project[]} */
let projects = [];
/** @type {Project[]} */
let trash = [];
/** 지금 고치는 프로젝트 (새 것이면 null) @type {Project | null} */
let current = null;
/** @type {string[]} */
let tags = [];
/** 태그 이름 → 글·노트 수 (GET /api/tags count). 프로젝트 수는 목록에서 더함 */
let postTagCounts = new Map();
/** 마지막으로 저장된(또는 불러온) 값 (비교용 글자) */
let saved = "";
let busy = false;
/** 이미지 올리는 중 */
let uploading = false;

const snapshot = () => JSON.stringify(currentInput());
const isDirty = () => snapshot() !== saved;

/** 지금 칸 값 → 서버에 보낼 모양 (빈 칸은 null) @returns {ProjectInput} */
function currentInput() {
  const optional = (/** @type {string} */ value) => (value.trim() === "" ? null : value.trim());
  return {
    title: inputs.title.value,
    summary: optional(inputs.summary.value),
    thumbnail: optional(inputs.thumbnail.value),
    startedOn: inputs.startedOn.value,
    endedOn: optional(inputs.endedOn.value),
    status: /** @type {Status} */ (inputs.status.value),
    repoUrl: optional(inputs.repoUrl.value),
    siteUrl: optional(inputs.siteUrl.value),
    // 본문은 본문 편집 화면에서 (설계 18-7). 여기서는 있던 그대로 보냄
    body: current?.body ?? "",
    tags: [...tags],
    visible: visibleBox.checked,
  };
}

/** 이번 달 YYYY-MM (한국) */
function thisMonth() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date()).slice(0, 7);
}

/** 공개 사이트와 같은 기간 글자 (src/site/i18n.ts projectPeriod) @param {string} start @param {string | null} end */
function period(start, end) {
  const dot = (/** @type {string} */ month) => month.replace("-", ".");
  if (!start) return "";
  if (!end) return `${dot(start)} ~`;
  return start.slice(0, 4) === end.slice(0, 4) ? `${dot(start)} ~ ${end.slice(5)}` : `${dot(start)} ~ ${dot(end)}`;
}

/** 칸 채우기 @param {Project | null} project */
function fill(project) {
  current = project;
  inputs.title.value = project?.title ?? "";
  inputs.summary.value = project?.summary ?? "";
  inputs.startedOn.value = project?.startedOn ?? thisMonth();
  inputs.endedOn.value = project?.endedOn ?? "";
  inputs.status.value = project?.status ?? "active";
  inputs.repoUrl.value = project?.repoUrl ?? "";
  inputs.siteUrl.value = project?.siteUrl ?? "";
  inputs.thumbnail.value = project?.thumbnail ?? "";
  const bodyLink = /** @type {HTMLAnchorElement} */ ($("body-link"));
  bodyLink.hidden = project === null;
  if (project) bodyLink.href = `/projects/edit/${project.id}`;
  const length = charCount(project?.body ?? "");
  $("body-state").textContent = project === null
    ? "먼저 저장하면 본문을 쓸 수 있어요"
    : length === 0
      ? "비어 있음 — 비어 있으면 카드 이름은 사이트·GitHub로"
      : `${length.toLocaleString("ko-KR")}자 · 상세 페이지 있음`;
  visibleBox.checked = project?.visible ?? true;
  tags = [...(project?.tags ?? [])];
  saved = snapshot();
  $("editing-label").textContent = project ? `프로젝트 #${project.id} 고치기` : "새 프로젝트";
  $("saved-at").textContent = project ? `저장 ${formatDateTime(project.updatedAt)}` : "";
  deleteButton.hidden = project === null;
  clearErrors();
  renderList();
  refresh();
}

function refresh() {
  $("dirty-mark").hidden = !isDirty();
  saveButton.disabled = busy || uploading || (current !== null && !isDirty());
  deleteButton.disabled = busy;
  for (const [field, max] of Object.entries(LIMITS)) {
    const target = document.querySelector(`[data-count-for="${field}"]`);
    if (!target) continue;
    const count = charCount(inputs[/** @type {keyof typeof LIMITS} */ (field)].value);
    target.textContent = `${count.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}자`;
    target.className = `count${count > max ? " over" : count > max * 0.9 ? " warn" : ""}`;
  }
  const tagCount = document.querySelector('[data-count-for="tags"]');
  if (tagCount) tagCount.textContent = `${tags.length} / ${TAG_COUNT}개`;
  $("visible-label").textContent = visibleBox.checked ? "공개" : "숨김";
  for (const button of document.querySelectorAll("[data-status]")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.status === inputs.status.value));
  }
  renderTags();
  renderSuggest();
  renderThumb();
  renderCard();
}

// ── 태그 (설계 22-5) ──────────────────────────────────

function renderTags() {
  $("tag-chips").replaceChildren(
    ...tags.map((tag) =>
      el("button", { type: "button", class: "pj-tag-chip", title: "누르면 빼기", "aria-label": `${tag} 빼기`, onClick: () => removeTag(tag) }, `#${tag}`, el("span", { "aria-hidden": "true" }, " ×")),
    ),
  );
}

/** 많이 쓴 태그 (글·노트 수 + 프로젝트 수), 이미 단 것은 빼고 */
function renderSuggest() {
  const counts = new Map(postTagCounts);
  for (const project of projects) for (const tag of project.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const names = [...counts.entries()]
    .filter(([name, count]) => count > 0 && !tags.includes(name))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
    .slice(0, SUGGEST_COUNT)
    .map(([name]) => name);
  const box = $("tag-suggest");
  box.hidden = names.length === 0 || tags.length >= TAG_COUNT;
  box.replaceChildren(
    el("span", { class: "muted pj-suggest-label" }, "많이 쓴 태그"),
    ...names.map((name) => el("button", { type: "button", class: "act-chip pj-suggest-chip", onClick: () => addTag(name) }, `+ ${name}`)),
  );
}

/** @param {string} text */
function addTag(text) {
  const tag = normalizeTag(text.replace(/^#/, ""));
  if (!tag || tags.includes(tag)) return;
  if (tags.length >= TAG_COUNT) {
    const target = document.querySelector('[data-error-for="tags"]');
    if (target) target.textContent = `태그는 ${TAG_COUNT}개까지예요`;
    return;
  }
  tags = [...tags, tag];
  refresh();
}

/** @param {string} tag */
function removeTag(tag) {
  tags = tags.filter((t) => t !== tag);
  const target = document.querySelector('[data-error-for="tags"]');
  if (target) target.textContent = "";
  refresh();
}

// ── 대표 이미지 (설계 22-4) ───────────────────────────

const thumbValue = () => inputs.thumbnail.value.trim();
const isImageUrl = (/** @type {string} */ value) => value.startsWith("/images/") || value.startsWith("https://");

function renderThumb() {
  const value = thumbValue();
  const ok = isImageUrl(value);
  const img = /** @type {HTMLImageElement} */ ($("thumb-img"));
  img.hidden = !ok;
  if (ok && img.getAttribute("src") !== value) img.src = value;
  $("thumb-empty").hidden = ok || uploading;
  $("thumb-tools").hidden = !ok;
  drop.classList.toggle("is-filled", ok);
  drop.classList.toggle("is-uploading", uploading);
}

/** 올리고 칸에 주소 @param {File} file */
async function uploadThumb(file) {
  if (uploading) return;
  if (!file.type.startsWith("image/")) {
    notify("이미지 파일만 올릴 수 있어요");
    return;
  }
  uploading = true;
  $("thumb-empty").textContent = "올리는 중…";
  refresh();
  try {
    inputs.thumbnail.value = await uploadImageFile(file);
  } catch (error) {
    notify(error instanceof Error ? error.message : "이미지를 올리지 못했어요");
  } finally {
    uploading = false;
    $("thumb-empty").textContent = "눌러서 고르기 · 붙여넣기 · 끌어놓기";
    refresh();
  }
}

/** 클립보드·끌어놓은 것에서 첫 이미지 파일 @param {DataTransfer | null} data */
function imageFrom(data) {
  return [...(data?.files ?? [])].find((file) => file.type.startsWith("image/")) ?? null;
}

// ── 카드 미리보기 (설계 22-1) ─────────────────────────

/** @param {"github" | "site"} kind @param {string} label */
function linkIcon(kind, label) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICON_PATHS[kind]);
  svg.append(path);
  return el("span", { class: "pj-card-link", title: label }, svg);
}

function renderCard() {
  const input = currentInput();
  const src = input.thumbnail && isImageUrl(input.thumbnail) ? input.thumbnail : DEFAULT_THUMBNAIL;
  const img = /** @type {HTMLImageElement} */ ($("card-img"));
  if (img.getAttribute("src") !== src) img.src = src;
  $("card-title").textContent = input.title.trim() || "(이름)";
  $("card-summary").textContent = input.summary ?? "";
  $("card-summary").hidden = !input.summary;
  const status = $("card-status");
  status.textContent = STATUS_NAMES[input.status];
  status.className = `pj-card-status is-${input.status}`;
  $("card-period").textContent = period(input.startedOn, input.endedOn);
  $("card-links").replaceChildren(...[input.repoUrl ? linkIcon("github", "GitHub") : null, input.siteUrl ? linkIcon("site", "사이트") : null].filter((node) => node !== null));
  const tagLine = $("card-tags");
  tagLine.hidden = tags.length === 0;
  tagLine.replaceChildren(...tags.map((tag) => el("span", { class: "pj-card-tag" }, `#${tag}`)));
  clampTags(tagLine, 2);
  $("card-hidden").hidden = input.visible;
  $("card").classList.toggle("is-hidden", !input.visible);
  // 누르면 어디로 (공개 카드와 같은 규칙: 본문 있으면 상세 → 사이트 → GitHub)
  const target = (current?.body ?? "").trim() !== ""
    ? `누르면 → 상세 페이지 /projects/${current?.id}`
    : input.siteUrl
      ? `누르면 → 사이트 ${input.siteUrl}`
      : input.repoUrl
        ? `누르면 → GitHub ${input.repoUrl}`
        : "링크 없음 — 이름만 보여요";
  $("card-target").textContent = target;
}

/**
 * 공개 사이트 태그 줄 줄이기와 같게: lines줄을 넘는 태그는 숨기고 끝에 "… +n" (이름은 title)
 * @param {HTMLElement} line @param {number} lines
 */
function clampTags(line, lines) {
  const items = /** @type {HTMLElement[]} */ ([...line.children]);
  if (items.length === 0 || line.offsetParent === null) return;
  const tops = () => [...new Set(items.filter((item) => !item.hidden).map((item) => item.offsetTop))];
  const allowed = tops().slice(0, lines);
  const limit = allowed[allowed.length - 1] ?? 0;
  const over = items.filter((item) => item.offsetTop > limit);
  if (over.length === 0) return;
  for (const item of over) item.hidden = true;
  const more = el("span", { class: "pj-card-tag is-more" }, "");
  line.append(more);
  // "… +n"이 줄을 넘기면 앞 태그를 하나씩 더 숨김
  const shown = items.filter((item) => !item.hidden);
  for (;;) {
    const hidden = items.filter((item) => item.hidden);
    more.textContent = `… +${hidden.length}`;
    more.title = hidden.map((item) => item.textContent).join(" ");
    if (more.offsetTop <= limit || shown.length === 0) break;
    const last = /** @type {HTMLElement} */ (shown.pop());
    last.hidden = true;
  }
}

// ── 목록 (설계 22-6) ──────────────────────────────────

/** 끌고 있는 줄의 번호 (없으면 -1) */
let dragIndex = -1;

/** 목록: 줄마다 손잡이 · 작은 그림 · 이름 · 상태 · 기간 · 숨김 + ▲▼ */
function renderList() {
  const list = $("project-list");
  list.replaceChildren(
    ...projects.map((project, index) => {
      const thumb = project.thumbnail && isImageUrl(project.thumbnail) ? project.thumbnail : DEFAULT_THUMBNAIL;
      const open = el(
        "button",
        { type: "button", class: "pj-item", "aria-current": project.id === current?.id ? "true" : "false", onClick: () => void openProject(project) },
        el("span", { class: "pj-item-thumb" }, el("img", { src: thumb, alt: "", loading: "lazy" })),
        el(
          "span",
          { class: "pj-item-text" },
          el("span", { class: "pj-item-title" }, project.title, project.visible ? null : el("span", { class: "pj-item-hidden" }, "숨김")),
          el("span", { class: "pj-item-meta" }, `${STATUS_NAMES[project.status]} · ${period(project.startedOn, project.endedOn)}`),
        ),
      );
      const move = (/** @type {number} */ step, /** @type {string} */ label) =>
        el("button", { type: "button", class: "project-move", "aria-label": `${project.title} ${label}`, title: label, disabled: busy || index + step < 0 || index + step >= projects.length, onClick: () => void moveTo(index, index + step) }, step < 0 ? "▲" : "▼");
      const row = el(
        "li",
        { class: `pj-row${project.visible ? "" : " is-hidden"}`, draggable: busy ? "false" : "true" },
        el("span", { class: "pj-handle", title: "끌어서 순서 바꾸기", "aria-hidden": "true" }, "⋮⋮"),
        open,
        el("span", { class: "project-moves" }, move(-1, "앞으로"), move(1, "뒤로")),
      );
      row.addEventListener("dragstart", (event) => {
        dragIndex = index;
        row.classList.add("is-dragging");
        event.dataTransfer?.setData("text/plain", String(project.id));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      });
      row.addEventListener("dragend", () => {
        dragIndex = -1;
        for (const other of list.querySelectorAll(".pj-row")) other.classList.remove("is-dragging", "drop-before", "drop-after");
      });
      row.addEventListener("dragover", (event) => {
        if (dragIndex < 0) return;
        event.preventDefault();
        const after = event.offsetY > row.offsetHeight / 2;
        row.classList.toggle("drop-before", !after);
        row.classList.toggle("drop-after", after);
      });
      row.addEventListener("dragleave", () => row.classList.remove("drop-before", "drop-after"));
      row.addEventListener("drop", (event) => {
        if (dragIndex < 0) return;
        event.preventDefault();
        const after = row.classList.contains("drop-after");
        row.classList.remove("drop-before", "drop-after");
        const from = dragIndex;
        // 빼낸 뒤 들어갈 자리
        let to = index + (after ? 1 : 0);
        if (from < to) to -= 1;
        void moveTo(from, to);
      });
      return row;
    }),
  );
  $("project-empty").hidden = projects.length > 0;
  // 휴지통
  $("project-trash").hidden = trash.length === 0;
  $("trash-count").textContent = `${trash.length}개`;
  $("trash-list").replaceChildren(
    ...trash.map((project) =>
      el(
        "li",
        { class: "project-trash-row" },
        el("span", { class: "activity-item-title" }, project.title),
        el("button", { type: "button", class: "button", disabled: busy, onClick: () => void restoreProject(project) }, "되살리기"),
        el("button", { type: "button", class: "button danger", disabled: busy, onClick: () => void purgeProject(project) }, "완전 삭제"),
      ),
    ),
  );
}

/** 다른 프로젝트(또는 새 것)로 — 고친 게 있으면 확인 @param {Project | null} project */
async function openProject(project) {
  if (project !== null && project.id === current?.id) return;
  if (isDirty()) {
    const leave = await confirmDialog({ title: "저장하지 않은 내용이 있어요", message: "저장하지 않고 넘어가면 고친 내용이 사라져요.", confirmLabel: "버리고 넘어가기" });
    if (!leave) return;
  }
  fill(project);
  inputs.title.focus();
}

function clearErrors() {
  for (const target of document.querySelectorAll("[data-error-for]")) target.textContent = "";
}

/** @param {unknown} error @param {string} fallback */
function showError(error, fallback) {
  if (!(error instanceof ApiError)) {
    notify(fallback);
    return;
  }
  for (const issue of error.issues) {
    const target = document.querySelector(`[data-error-for="${issue.field}"]`);
    if (target) target.textContent = issue.message;
  }
  notify(error.issues.length > 0 ? "입력을 확인해 주세요" : error.message);
}

async function reload() {
  [projects, trash] = await Promise.all([projectsApi.list(), projectsApi.list({ deleted: true })]);
}

/** 바쁜 동안 버튼 잠그고 실행 @param {() => Promise<void>} task @param {string} fallback */
async function run(task, fallback) {
  if (busy) return;
  busy = true;
  refresh();
  renderList();
  try {
    await task();
  } catch (error) {
    showError(error, fallback);
  } finally {
    busy = false;
    refresh();
    renderList();
  }
}

async function save() {
  if (busy || saveButton.disabled) return;
  clearErrors();
  await run(async () => {
    const result = current ? await projectsApi.update(current.id, currentInput()) : await projectsApi.create(currentInput());
    await reload();
    fill(result);
    notify("저장했어요. 배포하면 공개 사이트에 반영돼요", "info");
  }, "저장하지 못했어요");
}

/** 순서 바꾸기 (▲▼·끌어서 놓기), 바로 저장 @param {number} from @param {number} to */
async function moveTo(from, to) {
  if (from === to || to < 0 || to >= projects.length) return;
  const ids = projects.map((project) => project.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, /** @type {number} */ (moved));
  await run(async () => {
    projects = await projectsApi.reorder(ids);
  }, "순서를 바꾸지 못했어요");
}

async function remove() {
  if (!current) return;
  const target = current;
  const ok = await confirmDialog({ title: "휴지통으로 옮길까요?", message: `"${target.title}" — 왼쪽 아래 휴지통에서 되살릴 수 있어요. 공개 사이트는 배포하면 빠져요.`, confirmLabel: "휴지통으로" });
  if (!ok) return;
  await run(async () => {
    await projectsApi.remove(target.id);
    await reload();
    fill(null);
    notify("휴지통으로 옮겼어요", "info");
  }, "옮기지 못했어요");
}

/** @param {Project} project */
async function restoreProject(project) {
  await run(async () => {
    const restored = await projectsApi.restore(project.id);
    await reload();
    if (!isDirty()) fill(restored);
    notify("되살렸어요 (맨 앞)", "info");
  }, "되살리지 못했어요");
}

/** @param {Project} project */
async function purgeProject(project) {
  const ok = await confirmDialog({ title: "완전히 지울까요?", message: `"${project.title}" — 되돌릴 수 없어요.`, confirmLabel: "완전 삭제" });
  if (!ok) return;
  await run(async () => {
    await projectsApi.purge(project.id);
    await reload();
    notify("완전히 지웠어요", "info");
  }, "지우지 못했어요");
}

async function load() {
  try {
    await reload();
    const nodes = /** @type {{ name: string, count: number }[]} */ (await listTags().catch(() => []));
    $("tag-options").replaceChildren(...nodes.map((node) => el("option", { value: node.name })));
    postTagCounts = new Map(nodes.map((node) => [node.name, node.count]));
  } catch (error) {
    $("loading").textContent = "프로젝트를 불러오지 못했어요.";
    showError(error, "프로젝트를 불러오지 못했어요");
    return;
  }
  $("loading").hidden = true;
  $("projects").hidden = false;
  fill(null);
}

// ── 이벤트 ──────────────────────────────────────────

for (const field of TEXT_FIELDS) inputs[field].addEventListener("input", refresh);
visibleBox.addEventListener("change", refresh);

// 상태 세 버튼. [끝남]인데 끝난 달이 비어 있으면 이번 달
for (const button of document.querySelectorAll("[data-status]")) {
  button.addEventListener("click", () => {
    const status = /** @type {Status} */ (/** @type {HTMLElement} */ (button).dataset.status);
    inputs.status.value = status;
    if (status === "done" && inputs.endedOn.value === "") inputs.endedOn.value = thisMonth();
    refresh();
  });
}

// 태그 입력: Enter·쉼표 = 더하기, 빈 칸 Backspace = 마지막 빼기, 칩 줄을 누르면 입력 칸으로
tagInput.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    addTag(tagInput.value);
    tagInput.value = "";
  } else if (event.key === "Backspace" && tagInput.value === "" && tags.length > 0) {
    event.preventDefault();
    removeTag(/** @type {string} */ (tags[tags.length - 1]));
  }
});
// datalist에서 고르면 바로 더하기
tagInput.addEventListener("change", () => {
  if (!tagInput.value.trim()) return;
  addTag(tagInput.value);
  tagInput.value = "";
});
$("tag-box").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) tagInput.focus();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void save();
});
deleteButton.addEventListener("click", () => void remove());
$("new-project").addEventListener("click", () => void openProject(null));

// 대표 이미지: 칸 누르기·Enter = 고르기, 끌어놓기, 붙여넣기(칸이나 쓰기 칸 어디서든, 글자 칸 밖에서)
drop.addEventListener("click", (event) => {
  if (/** @type {HTMLElement} */ (event.target).closest("#thumb-clear")) return;
  thumbFile.click();
});
drop.addEventListener("keydown", (event) => {
  if (event.target === drop && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    thumbFile.click();
  }
});
$("thumb-clear").addEventListener("click", (event) => {
  event.stopPropagation();
  inputs.thumbnail.value = "";
  refresh();
});
thumbFile.addEventListener("change", () => {
  const file = thumbFile.files?.[0];
  thumbFile.value = "";
  if (file) void uploadThumb(file);
});
drop.addEventListener("dragover", (event) => {
  if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
  event.preventDefault();
  drop.classList.add("is-over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("is-over");
  const file = imageFrom(event.dataTransfer);
  if (file) void uploadThumb(file);
});
document.addEventListener("paste", (event) => {
  const file = imageFrom(event.clipboardData);
  if (!file) return;
  const target = /** @type {HTMLElement | null} */ (event.target instanceof HTMLElement ? event.target : null);
  const inText = target !== null && target !== drop && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
  if (inText || $("projects").hidden) return;
  event.preventDefault();
  void uploadThumb(file);
});

// 창 크기가 바뀌면 카드 태그 줄 다시 셈
let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(renderCard, 150);
});

// Ctrl+S = 저장
window.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    void save();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (!isDirty()) return;
  event.preventDefault();
  event.returnValue = "";
});

clearNotice();
void load();
