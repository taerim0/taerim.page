// @ts-check
/**
 * 프로젝트 편집 (/projects/new, /projects/edit/:id, 설계 18-7, 23) — 글 편집 화면(E-8)과 같은 틀
 * - 쓰기 카드: 큰 이름 칸 + 본문 (Tab 들여쓰기 · 단축키 · 이미지 버튼·붙여넣기·끌어놓기), 콜아웃 도움말
 * - 미리보기 [상세 | 카드]: 상세 = 공개 상세 페이지 본문, 카드 = 공개 /projects 카드 (태그 두 줄 + "… +n", 누르면 갈 곳)
 * - [프로젝트 정보] 창: 한 줄 소개 · 기간·상태(세 버튼, 끝남 → 끝난 달 이번 달) · 공개 스위치 · 링크 · 대표 이미지(3:1 칸, 누르기·붙여넣기·끌어놓기) · 태그(칩 안 입력, 많이 쓴 태그)
 *   열 때 값을 기억 → [취소]·Esc·×면 되돌림, [적용]은 닫기
 * - 저장 = 새 것이면 POST(이름·본문·정보 한 번에) 후 /projects/edit/:id로 주소만 바꿈, 있던 거면 PUT. 공개 사이트는 [배포]해야 바뀜
 * - [휴지통으로] → 목록 (목록의 [휴지통]에서 되살리기)
 * - 저장 안 하고 떠나면 확인. Ctrl+S = 저장
 * - 저장 안 한 내용 임시 보관(unsaved.js), 다른 곳에서 먼저 저장했을 때 비교(stale.js): 글 편집 화면과 같음 (설계 33)
 */
import { ApiError, listTags, projectsApi } from "./api.js";
import { bindCalloutHelp } from "./callout-help.js";
import { bindCodeCopy, loadEmbedsFor, loadHighlighterFor, loadMathFor } from "./code-blocks.js";
import { bindImageUpload, uploadImageFile, waitForUploads } from "./image-upload.js";
import { bindIndent } from "./indent.js";
import { charCount, normalizeTag, renderMarkdown } from "./lib.js";
import { cardTarget, clampCardTags, isImageUrl, projectCard, STATUS_NAMES } from "./project-card.js";
import { bindShortcuts } from "./shortcuts.js";
import { resolveStale, sendFresh } from "./stale.js";
import { clearNotice, confirmDialog, el, flash, formatDateTime, notify } from "./ui.js";
import { bindUnsaved } from "./unsaved.js";

/** @typedef {import("./api.js").Project} Project */
/** @typedef {import("./api.js").ProjectInput} ProjectInput */
/** @typedef {ProjectInput["status"]} Status */

const TEXT_FIELDS = /** @type {const} */ (["title", "summary", "startedOn", "endedOn", "status", "repoUrl", "siteUrl", "thumbnail"]);
/** 정보 창 칸 (취소하면 되돌림) */
const META_FIELDS = /** @type {const} */ (["summary", "startedOn", "endedOn", "status", "repoUrl", "siteUrl", "thumbnail"]);
/** 서버 제한과 같게 (src/projects/projects.ts PROJECT_LIMITS) */
const LIMITS = { title: 100, summary: 200, body: 50000 };
const TAG_COUNT = 30;
/** 서버에 보내는 칸 전부 (currentInput과 같게) */
const PROJECT_KEYS = /** @type {const} */ (["title", "summary", "thumbnail", "startedOn", "endedOn", "status", "repoUrl", "siteUrl", "body", "tags", "visible"]);
/** 칸 이름 (겹쳤을 때 알림) @type {Record<keyof ProjectInput, string>} */
const FIELD_LABELS = { title: "이름", summary: "소개", thumbnail: "대표 이미지", startedOn: "시작한 달", endedOn: "끝난 달", status: "상태", repoUrl: "저장소 링크", siteUrl: "사이트 링크", body: "본문", tags: "태그", visible: "공개 여부" };
/** 많이 쓴 태그 제안 수 */
const SUGGEST_COUNT = 8;
const PREVIEW_PREF_KEY = "project-preview";

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const editor = $("editor");
const inputs = /** @type {Record<typeof TEXT_FIELDS[number], HTMLInputElement>} */ (Object.fromEntries(TEXT_FIELDS.map((field) => [field, $(field)])));
const body = /** @type {HTMLTextAreaElement} */ ($("body"));
const visibleBox = /** @type {HTMLInputElement} */ ($("visible"));
const tagInput = /** @type {HTMLInputElement} */ ($("tag-input"));
const saveButton = /** @type {HTMLButtonElement} */ ($("save"));
const deleteButton = /** @type {HTMLButtonElement} */ ($("delete"));
const previewToggle = /** @type {HTMLButtonElement} */ ($("preview-toggle"));
const metaDialog = /** @type {HTMLDialogElement} */ ($("meta-dialog"));
const thumbFile = /** @type {HTMLInputElement} */ ($("thumb-file"));
const drop = $("thumb-drop");
const preview = $("preview");
const narrowScreen = matchMedia("(max-width: 899px)");

/** 지금 고치는 프로젝트 (새 것이면 null) @type {Project | null} */
let current = null;
/** @type {Project[]} 많이 쓴 태그 셈에 씀 */
let projects = [];
/** @type {string[]} */
let tags = [];
/** 태그 이름 → 글·노트 수 (GET /api/tags count) */
let postTagCounts = new Map();
let saved = "";
/** 저장된 내용의 수정 시각. 저장할 때 같이 보내서 비교한다 (설계 33) */
let base = /** @type {string | null} */ (null);
let busy = false;
let uploading = false;
/** @type {"detail" | "card"} */
let view = "detail";
/** 정보 창을 열 때의 값 */
let metaBefore = /** @type {{ values: Record<string, string>, tags: string[], visible: boolean }} */ ({ values: {}, tags: [], visible: true });
/** 정보 창을 연 한 번. 취소한 뒤에 끝난 업로드는 버린다 */
let metaSession = { cancelled: false };

const snapshot = () => JSON.stringify(currentInput());
const isDirty = () => snapshot() !== saved;
const sameField = (/** @type {ProjectInput} */ a, /** @type {ProjectInput} */ b, /** @type {keyof ProjectInput} */ field) => JSON.stringify(a[field]) === JSON.stringify(b[field]);

/** 이번 달 YYYY-MM (한국) */
function thisMonth() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date()).slice(0, 7);
}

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
    body: body.value,
    tags: [...tags],
    visible: visibleBox.checked,
  };
}

/**
 * 칸 채우기
 * @param {Project | null} project
 * @param {{ sent?: ProjectInput, only?: readonly (keyof ProjectInput)[] }} [options]
 *   sent: 저장할 때 보낸 값. 있으면 저장하는 동안 또 고친 칸은 건드리지 않음 / only: 이 칸만 채움
 */
function fill(project, { sent, only } = {}) {
  current = project;
  base = project?.updatedAt ?? null;
  const now = currentInput();
  const touched = PROJECT_KEYS.filter((key) => (only ? !only.includes(key) : sent !== undefined && !sameField(now, sent, key)));
  /** @param {keyof ProjectInput} key @param {() => void} set */
  const put = (key, set) => {
    if (!touched.includes(key)) set();
  };
  put("title", () => (inputs.title.value = project?.title ?? ""));
  put("summary", () => (inputs.summary.value = project?.summary ?? ""));
  put("startedOn", () => (inputs.startedOn.value = project?.startedOn ?? thisMonth()));
  put("endedOn", () => (inputs.endedOn.value = project?.endedOn ?? ""));
  put("status", () => (inputs.status.value = project?.status ?? "active"));
  put("repoUrl", () => (inputs.repoUrl.value = project?.repoUrl ?? ""));
  put("siteUrl", () => (inputs.siteUrl.value = project?.siteUrl ?? ""));
  put("thumbnail", () => (inputs.thumbnail.value = project?.thumbnail ?? ""));
  put("body", () => (body.value = project?.body ?? ""));
  put("visible", () => (visibleBox.checked = project?.visible ?? true));
  put("tags", () => (tags = [...(project?.tags ?? [])]));
  // 또 고친 칸은 서버 값을 저장된 값으로 쳐서 "저장 안 됨"으로 남김
  saved = JSON.stringify({ ...currentInput(), ...Object.fromEntries(touched.map((key) => [key, project?.[key] ?? null])) });
  $("saved-at").textContent = project ? `저장 ${formatDateTime(project.updatedAt)}` : "새 프로젝트";
  deleteButton.hidden = project === null;
  document.title = `${project ? project.title : "새 프로젝트"} · taerim.page 관리자`;
  clearErrors();
  refresh();
}

function refresh() {
  $("dirty-mark").hidden = !isDirty();
  saveButton.disabled = busy || uploading || (current !== null && !isDirty());
  deleteButton.disabled = busy;
  for (const [field, max] of Object.entries(LIMITS)) {
    const value = field === "body" ? body.value : inputs[/** @type {"title" | "summary"} */ (field)].value;
    const count = charCount(value);
    for (const target of document.querySelectorAll(`[data-count-for="${field}"]`)) {
      target.textContent = `${count.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}자`;
      target.className = `count${count > max ? " over" : count > max * 0.9 ? " warn" : ""}`;
    }
  }
  const tagCount = document.querySelector('[data-count-for="tags"]');
  if (tagCount) tagCount.textContent = `${tags.length} / ${TAG_COUNT}개`;
  const status = /** @type {Status} */ (inputs.status.value);
  const statusPill = $("status-pill");
  statusPill.textContent = STATUS_NAMES[status];
  statusPill.className = `pill ${status === "active" ? "published" : "draft"}`;
  $("hidden-pill").hidden = visibleBox.checked;
  $("visible-label").textContent = visibleBox.checked ? "공개" : "숨김";
  for (const button of document.querySelectorAll("[data-status]")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.status === status));
  }
  renderTags();
  renderSuggest();
  renderThumb();
  schedulePreview();
  unsaved.changed();
}

// ── 임시 보관 (설계 33) ───────────────────────────────

/** 보관한 값이나 합친 값을 칸에 @param {ProjectInput} values */
function setInputs(values) {
  for (const field of TEXT_FIELDS) inputs[field].value = values[field] ?? "";
  body.value = values.body;
  visibleBox.checked = values.visible;
  tags = [...values.tags];
}

const unsaved = bindUnsaved({
  fields: PROJECT_KEYS,
  same: sameField,
  snapshot: () => ({ target: current ? `project:${current.id}` : "project:new", values: currentInput(), saved: /** @type {ProjectInput} */ (JSON.parse(saved)), base }),
  label: (item) => (current === null && item.values.title ? `저장 안 한 새 프로젝트가 있어요 · ${item.values.title}` : "저장 안 한 내용이 있어요"),
  restore: (values, item, rewind) => {
    if (rewind) {
      saved = JSON.stringify(item.saved);
      base = item.base;
    }
    setInputs(values);
    clearErrors();
    refresh();
  },
});

// ── 미리보기 [상세 | 카드] ────────────────────────────

let previewTimer = 0;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = window.setTimeout(renderPreview, 150);
}

function renderPreview() {
  if (editor.dataset.preview !== "open") return;
  const input = currentInput();
  $("view-detail").hidden = view !== "detail";
  $("view-card").hidden = view !== "card";
  for (const button of document.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.view === view));
  }
  if (view === "detail") {
    loadHighlighterFor(input.body, renderPreview);
    loadMathFor(input.body, renderPreview);
    loadEmbedsFor(input.body, renderPreview);
    $("preview-title").textContent = input.title.trim() || "(이름)";
    $("detail-empty").hidden = input.body.trim() !== "";
    preview.innerHTML = renderMarkdown(input.body);
  } else {
    const card = projectCard(input);
    $("card-slot").replaceChildren(input.visible ? "" : el("p", { class: "pj-hidden-note" }, "숨김 — 공개 사이트에 안 보여요"), card);
    clampCardTags(card);
    $("card-target").textContent = `누르면 → ${cardTarget({ ...input, id: current?.id ?? null })}`;
  }
}

/** @param {boolean} open @param {{ remember?: boolean }} [options] */
function setPreviewOpen(open, { remember = false } = {}) {
  editor.dataset.preview = open ? "open" : "closed";
  previewToggle.setAttribute("aria-pressed", String(open));
  previewToggle.title = open ? "미리보기 접기" : "미리보기 펴기";
  previewToggle.setAttribute("aria-label", previewToggle.title);
  if (remember && !narrowScreen.matches) {
    try {
      localStorage.setItem(PREVIEW_PREF_KEY, open ? "open" : "closed");
    } catch {
      // 기억 못 해도 동작에는 문제없음
    }
  }
  if (open) renderPreview();
}

function initialPreviewState() {
  if (narrowScreen.matches) return false;
  try {
    return localStorage.getItem(PREVIEW_PREF_KEY) !== "closed";
  } catch {
    return true;
  }
}

// ── 태그 ──────────────────────────────────────────────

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

// ── 대표 이미지 ───────────────────────────────────────

function renderThumb() {
  const value = inputs.thumbnail.value.trim();
  const ok = isImageUrl(value);
  const img = /** @type {HTMLImageElement} */ ($("thumb-img"));
  img.hidden = !ok;
  if (ok && img.getAttribute("src") !== value) img.src = value;
  $("thumb-empty").hidden = ok && !uploading;
  $("thumb-tools").hidden = !ok;
  drop.classList.toggle("is-filled", ok);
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
  const session = metaSession;
  try {
    const url = await uploadImageFile(file);
    if (!session.cancelled) inputs.thumbnail.value = url;
  } catch (error) {
    notify(error instanceof Error ? error.message : "이미지를 올리지 못했어요");
  } finally {
    uploading = false;
    $("thumb-empty").textContent = "눌러서 고르기 · 붙여넣기 · 끌어놓기";
    refresh();
  }
}

/** @param {DataTransfer | null} data */
function imageFrom(data) {
  return [...(data?.files ?? [])].find((file) => file.type.startsWith("image/")) ?? null;
}

// ── 정보 창 ───────────────────────────────────────────

function openMeta() {
  metaBefore = { values: Object.fromEntries(META_FIELDS.map((field) => [field, inputs[field].value])), tags: [...tags], visible: visibleBox.checked };
  metaSession = { cancelled: false };
  metaDialog.showModal();
  inputs.summary.focus();
}

function cancelMeta() {
  metaSession.cancelled = true;
  // 치다 만 태그: 남겨 두면 창이 닫히며 change가 일어나 되돌린 뒤에 붙음
  tagInput.value = "";
  for (const field of META_FIELDS) inputs[field].value = metaBefore.values[field] ?? "";
  tags = [...metaBefore.tags];
  visibleBox.checked = metaBefore.visible;
  metaDialog.close();
  refresh();
}

// ── 저장 · 휴지통 ─────────────────────────────────────

function clearErrors() {
  for (const target of document.querySelectorAll("[data-error-for]")) target.textContent = "";
  $("meta-errors").textContent = "";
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
  // 정보 창 칸 오류는 창 밖에도 한 줄 (창을 열어 보게)
  const metaIssues = error.issues.filter((issue) => issue.field !== "title" && issue.field !== "body");
  $("meta-errors").textContent = metaIssues.length > 0 ? `프로젝트 정보를 확인해 주세요: ${metaIssues.map((issue) => issue.message).join(" · ")}` : "";
  notify(error.issues.length > 0 ? "입력을 확인해 주세요" : error.message);
}

async function save() {
  if (busy || saveButton.disabled || !(await waitForUploads()) || busy || saveButton.disabled) return;
  busy = true;
  refresh();
  clearErrors();
  try {
    const created = current === null;
    const send = async () => {
      const sent = currentInput();
      const result = current ? await projectsApi.update(current.id, sent, base) : await projectsApi.create(sent);
      projects = [result, ...projects.filter((project) => project.id !== result.id)];
      fill(result, { sent });
      if (created) history.replaceState(null, "", `/projects/edit/${result.id}`);
    };
    const { stopped, taken } = await sendFresh({ send, catchUp, isDirty });
    if (stopped) return;
    void unsaved.offer();
    notify(taken ? `다른 곳에서 바꾼 ${taken}도 함께 저장했어요` : "저장했어요. 배포하면 공개 사이트에 반영돼요", "info");
  } catch (error) {
    showError(error, "저장하지 못했어요");
  } finally {
    busy = false;
    refresh();
  }
}

/** 다른 곳에서 먼저 저장했을 때: 다시 읽어 편집기에 합친다. 저장은 하지 않는다 @returns {Promise<import("./stale.js").CaughtUp>} */
async function catchUp() {
  if (!current) return null;
  const project = await projectsApi.get(current.id);
  if (project.deletedAt !== null) throw new ApiError(409, "conflict", "다른 곳에서 휴지통으로 옮긴 프로젝트예요. 목록의 [휴지통]에서 먼저 되살려 주세요");
  const theirs = /** @type {ProjectInput} */ (Object.fromEntries(PROJECT_KEYS.map((key) => [key, project[key]])));
  const result = await resolveStale({
    labels: FIELD_LABELS,
    same: sameField,
    values: { opened: JSON.parse(saved), mine: currentInput(), theirs },
    savedAt: project.updatedAt,
    href: `/projects/edit/${project.id}`,
    stash: unsaved.stash,
  });
  if (!result) return null;
  if (result.use === "mine") {
    fill(project, { only: result.taken });
    return { asked: result.asked, taken: result.takenNames };
  }
  fill(project);
  void unsaved.offer();
  notify("저장된 내용을 열었어요. 쓰던 내용은 위 줄에서 다시 열 수 있어요", "info");
  return null;
}

async function remove() {
  if (!current || busy) return;
  const target = current;
  const ok = await confirmDialog({ title: "휴지통으로 옮길까요?", message: `"${target.title}" — 프로젝트 목록의 [휴지통]에서 되살릴 수 있어요. 공개 사이트는 배포하면 빠져요.`, confirmLabel: "휴지통으로" });
  if (!ok) return;
  busy = true;
  refresh();
  try {
    await projectsApi.remove(target.id);
    saved = snapshot();
    unsaved.forget();
    flash("휴지통으로 옮겼어요");
    location.href = "/projects";
  } catch (error) {
    showError(error, "옮기지 못했어요");
    busy = false;
    refresh();
  }
}

async function load() {
  const match = location.pathname.match(/^\/projects\/edit\/(\d+)$/);
  try {
    const [list, nodes, project] = await Promise.all([
      projectsApi.list(),
      listTags().catch(() => []),
      match ? projectsApi.get(Number(match[1])) : Promise.resolve(null),
    ]);
    if (project && project.deletedAt !== null) throw new ApiError(409, "conflict", "휴지통에 있는 프로젝트예요. 목록의 [휴지통]에서 먼저 되살려 주세요");
    projects = list;
    // 프로젝트는 Tech 쪽: 제안·자동완성에 Tech 태그만 (설계 28, Life 태그는 저장 때 거절됨)
    const tagNodes = /** @type {{ name: string, count: number, side: "tech" | "life" }[]} */ (nodes).filter((node) => node.side !== "life");
    $("tag-options").replaceChildren(...tagNodes.map((node) => el("option", { value: node.name })));
    postTagCounts = new Map(tagNodes.map((node) => [node.name, node.count]));
    fill(project);
  } catch (error) {
    $("loading").textContent = error instanceof ApiError ? error.message : "프로젝트를 불러오지 못했어요.";
    return;
  }
  $("loading").hidden = true;
  editor.hidden = false;
  setPreviewOpen(initialPreviewState());
  unsaved.start();
  (current ? body : inputs.title).focus();
}

// ── 이벤트 ──────────────────────────────────────────

for (const field of TEXT_FIELDS) inputs[field].addEventListener("input", refresh);
body.addEventListener("input", refresh);
visibleBox.addEventListener("change", refresh);
saveButton.addEventListener("click", () => void save());
deleteButton.addEventListener("click", () => void remove());
previewToggle.addEventListener("click", () => setPreviewOpen(editor.dataset.preview !== "open", { remember: true }));
narrowScreen.addEventListener("change", () => setPreviewOpen(initialPreviewState()));
for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => {
    view = /** @type {HTMLElement} */ (button).dataset.view === "card" ? "card" : "detail";
    renderPreview();
  });
}

// 상태 세 버튼. [끝남]인데 끝난 달이 비어 있으면 이번 달
for (const button of document.querySelectorAll("[data-status]")) {
  button.addEventListener("click", () => {
    const status = /** @type {Status} */ (/** @type {HTMLElement} */ (button).dataset.status);
    inputs.status.value = status;
    if (status === "done" && inputs.endedOn.value === "") inputs.endedOn.value = thisMonth();
    refresh();
  });
}

// 정보 창
$("meta-button").addEventListener("click", openMeta);
$("meta-apply").addEventListener("click", () => {
  metaDialog.close();
  refresh();
});
$("meta-cancel").addEventListener("click", cancelMeta);
$("meta-close").addEventListener("click", cancelMeta);
metaDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  cancelMeta();
});

// 태그 입력: Enter·쉼표 = 더하기, 빈 칸 Backspace = 마지막 빼기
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
tagInput.addEventListener("change", () => {
  if (!tagInput.value.trim()) return;
  addTag(tagInput.value);
  tagInput.value = "";
});
$("tag-box").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) tagInput.focus();
});

// 대표 이미지: 칸 누르기·Enter = 고르기, 끌어놓기, 정보 창이 열린 동안 붙여넣기(글자 칸 밖)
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
metaDialog.addEventListener("paste", (event) => {
  const file = imageFrom(event.clipboardData);
  if (!file) return;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target && target !== drop && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
  event.preventDefault();
  void uploadThumb(file);
});

// 본문 도구 (글 편집과 같음): 본문에 붙여넣은 그림은 본문 이미지로
bindIndent(body);
bindShortcuts(body);
bindImageUpload({ textarea: body, button: /** @type {HTMLButtonElement} */ ($("image-button")), fileInput: /** @type {HTMLInputElement} */ ($("image-file")) });
bindCodeCopy(preview);
bindCalloutHelp("ko");

let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (view === "card") renderPreview();
  }, 150);
});

window.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    void save();
  }
  if (event.key === "Escape" && narrowScreen.matches && editor.dataset.preview === "open" && !document.querySelector("dialog[open]")) setPreviewOpen(false);
});

window.addEventListener("beforeunload", (event) => {
  // saved가 비어 있으면 불러오지 못한 화면
  if (saved === "" || !isDirty()) return;
  event.preventDefault();
  event.returnValue = "";
});

clearNotice();
void load();
