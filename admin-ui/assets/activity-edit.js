// @ts-check
/**
 * 활동 편집 (/activities/new, /activities/edit/:id, 설계 23) — 글 편집 화면(E-8)과 같은 틀
 * - 쓰기 카드: 큰 제목 칸 + 내용 (Tab 들여쓰기 · 단축키 · 이미지 버튼·붙여넣기·끌어놓기), 오른쪽 미리보기(아카이브 모양)
 * - [한국어] [영어] 전환: 제목·내용 칸이 그 언어로, 미리보기도 그 언어 모양 (빈 영어 칸은 한국어로 채움 — 공개 사이트와 같은 규칙)
 * - [활동 정보] 창: 날짜 · 꼬리표 · 영어 꼬리표 (자주 쓴 꼬리표 칩). 열 때 값을 기억 → [취소]·Esc·×면 되돌림
 * - 저장 = 새 활동면 POST 후 /activities/edit/:id로 주소만 바꿈, 있던 거면 PUT. 공개 사이트는 [배포]해야 바뀜
 * - [복제] = 지금 칸 내용으로 새 활동 화면 (/activities/new?from=id면 그 활동 내용을 담아 시작, 날짜는 오늘)
 * - [지우기] = 확인 후 바로 지움 (휴지통 없음) → 목록으로
 * - 저장 안 하고 떠나면 확인. Ctrl+S = 저장
 */
import { ApiError, activitiesApi } from "./api.js";
import { bindCalloutHelp } from "./callout-help.js";
import { bindCodeCopy, loadEmbedsFor, loadHighlighterFor, loadMathFor } from "./code-blocks.js";
import { bindImageUpload, waitForUploads } from "./image-upload.js";
import { bindIndent } from "./indent.js";
import { charCount, renderMarkdown } from "./lib.js";
import { bindShortcuts } from "./shortcuts.js";
import { clearNotice, confirmDialog, el, flash, formatDateTime, notify, showFlash } from "./ui.js";

/** @typedef {import("./api.js").Activity} Activity */
/** @typedef {import("./api.js").ActivityInput} ActivityInput */
/** @typedef {"ko" | "en"} Lang */

const FIELDS = /** @type {const} */ (["date", "label", "title", "body", "labelEn", "titleEn", "bodyEn"]);
const EN_FIELDS = /** @type {const} */ (["labelEn", "titleEn", "bodyEn"]);
/** 서버 제한과 같게 (src/activities/activities.ts ACTIVITY_LIMITS) */
const LIMITS = { label: 20, title: 100, body: 5000, labelEn: 20, titleEn: 100, bodyEn: 5000 };
/** 자주 쓴 꼬리표 칩 수 */
const CHIP_COUNT = 6;
const DEFAULT_LABEL = { ko: "활동", en: "Activity" };
const PREVIEW_PREF_KEY = "activity-preview";

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const editor = $("editor");
const inputs = /** @type {Record<typeof FIELDS[number], HTMLInputElement | HTMLTextAreaElement>} */ (
  Object.fromEntries(FIELDS.map((field) => [field, $(field)]))
);
const saveButton = /** @type {HTMLButtonElement} */ ($("save"));
const deleteButton = /** @type {HTMLButtonElement} */ ($("delete"));
const duplicateButton = /** @type {HTMLButtonElement} */ ($("duplicate"));
const previewToggle = /** @type {HTMLButtonElement} */ ($("preview-toggle"));
const metaDialog = /** @type {HTMLDialogElement} */ ($("meta-dialog"));
const preview = $("preview");
const narrowScreen = matchMedia("(max-width: 899px)");

/** @type {Activity[]} 전부 (꼬리표 칩·복제에 씀) */
let activities = [];
/** 지금 고치는 활동 (새 활동면 null) @type {Activity | null} */
let current = null;
/** 마지막으로 저장된(또는 불러온) 칸 값 */
let saved = /** @type {Record<string, string>} */ ({});
let busy = false;
/** @type {Lang} */
let lang = "ko";
/** 정보 창을 열 때의 값 (취소하면 되돌림) */
let metaBefore = /** @type {Record<string, string>} */ ({});

/** 오늘 (한국 날짜) YYYY-MM-DD */
function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

const snapshot = () => Object.fromEntries(FIELDS.map((field) => [field, inputs[field].value]));
const isDirty = () => FIELDS.some((field) => inputs[field].value !== (saved[field] ?? ""));
const hasEnglish = () => EN_FIELDS.some((field) => inputs[field].value.trim() !== "");

/** 지금 칸 값 → 서버에 보낼 모양 (빈 영어 칸은 null) @returns {ActivityInput} */
function currentInput() {
  const optional = (/** @type {string} */ value) => (value.trim() === "" ? null : value);
  return {
    date: inputs.date.value,
    label: optional(inputs.label.value),
    title: inputs.title.value,
    body: inputs.body.value,
    labelEn: optional(inputs.labelEn.value),
    titleEn: optional(inputs.titleEn.value),
    bodyEn: optional(inputs.bodyEn.value),
  };
}

/**
 * 칸 채우기
 * @param {Activity | null} activity 고칠 활동 (새 활동면 null)
 * @param {{ draft?: Partial<Record<typeof FIELDS[number], string | null>>, sent?: Record<string, string> }} [options]
 *   draft: 새 활동에 미리 넣을 값 (복제). 활동을 통째로 줘도 칸에 있는 것만 씀
 *   sent: 저장할 때 보낸 칸 값. 있으면 저장하는 동안 또 고친 칸은 건드리지 않음
 */
function fill(activity, { draft, sent } = {}) {
  current = activity;
  for (const field of FIELDS) {
    const value = activity?.[field] ?? (field === "date" ? today() : "");
    const untouched = !sent || inputs[field].value === sent[field];
    if (untouched) inputs[field].value = value;
    saved[field] = untouched ? inputs[field].value : value;
  }
  if (draft) for (const field of FIELDS) if (field !== "date") inputs[field].value = draft[field] ?? "";
  $("saved-at").textContent = activity ? `저장 ${formatDateTime(activity.updatedAt)}` : draft ? "새 활동 (복제)" : "새 활동";
  deleteButton.hidden = activity === null;
  duplicateButton.hidden = activity === null;
  document.title = `${activity ? activity.title : "새 활동"} · taerim.page 관리자`;
  clearErrors();
  refresh();
}

function refresh() {
  const dirty = isDirty();
  $("dirty-mark").hidden = !dirty;
  saveButton.disabled = busy || (current !== null && !dirty);
  deleteButton.disabled = busy;
  $("en-dot").hidden = !hasEnglish();
  $("label-pill").textContent = inputs.label.value.trim() || DEFAULT_LABEL.ko;
  $("date-text").textContent = inputs.date.value.replaceAll("-", ".");
  const count = (/** @type {keyof typeof LIMITS} */ field, /** @type {HTMLElement | null} */ target, /** @type {string} */ name) => {
    if (!target) return;
    const value = charCount(inputs[field].value);
    const max = LIMITS[field];
    target.textContent = `${name}${value.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}자`;
    target.className = `count${value > max ? " over" : value > max * 0.9 ? " warn" : ""}`;
  };
  count(lang === "ko" ? "title" : "titleEn", $("title-count"), "제목 ");
  count(lang === "ko" ? "body" : "bodyEn", $("body-count"), "내용 ");
  count("label", document.querySelector('[data-count-for="label"]'), "");
  count("labelEn", document.querySelector('[data-count-for="labelEn"]'), "");
  renderChips();
  schedulePreview();
}

// ── 언어 전환 ─────────────────────────────────────────

/** @param {Lang} next @param {boolean} [focus] */
function setLang(next, focus = false) {
  lang = next;
  for (const pane of document.querySelectorAll("[data-lang-pane]")) {
    /** @type {HTMLElement} */ (pane).hidden = /** @type {HTMLElement} */ (pane).dataset.langPane !== lang;
  }
  for (const button of document.querySelectorAll(".act-lang-button")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.lang === lang));
  }
  if (focus) (lang === "ko" ? inputs.title : inputs.titleEn).focus();
  refresh();
}

// ── 미리보기 ──────────────────────────────────────────

let previewTimer = 0;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = window.setTimeout(renderPreview, 150);
}

/** 미리보기 (렌더러가 안전하게 만든 HTML만). 영어는 빈 칸을 한국어로 채움 */
function renderPreview() {
  if (editor.dataset.preview !== "open") return;
  const english = lang === "en";
  const pick = (/** @type {string} */ en, /** @type {string} */ ko) => (english && en.trim() !== "" ? en : ko);
  const body = pick(inputs.bodyEn.value, inputs.body.value);
  loadHighlighterFor(body, renderPreview);
  loadMathFor(body, renderPreview);
  loadEmbedsFor(body, renderPreview);
  $("preview-label").textContent = english
    ? inputs.labelEn.value.trim() || inputs.label.value.trim() || DEFAULT_LABEL.en
    : inputs.label.value.trim() || DEFAULT_LABEL.ko;
  $("preview-title").textContent = pick(inputs.titleEn.value, inputs.title.value).trim() || (english ? "(Title)" : "(제목)");
  $("preview-untranslated").hidden = !(english && inputs.bodyEn.value.trim() === "" && inputs.body.value.trim() !== "");
  $("preview-note").textContent = english ? "미리보기 · 영어 페이지 (아카이브 모양)" : "미리보기 (아카이브 모양, 공개 사이트에서는 접힌 채 시작)";
  preview.innerHTML = renderMarkdown(body, { locale: english ? "en" : "ko" });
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

// ── 꼬리표 칩 · 정보 창 ───────────────────────────────

/** 이미 쓴 꼬리표 (많이 쓴 순) @param {"label" | "labelEn"} key */
function usedLabels(key) {
  const counts = new Map();
  for (const activity of activities) {
    const value = activity[key];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko")).map(([value]) => value);
}

function renderChips() {
  for (const [boxId, listId, key] of /** @type {const} */ ([["label-chips", "label-options", "label"], ["label-en-chips", "label-en-options", "labelEn"]])) {
    const labels = usedLabels(key);
    $(listId).replaceChildren(...labels.map((value) => el("option", { value })));
    const input = inputs[key];
    const value = input.value.trim();
    const box = $(boxId);
    box.hidden = labels.length === 0;
    box.replaceChildren(
      ...labels.slice(0, CHIP_COUNT).map((label) =>
        el("button", { type: "button", class: "act-chip", "aria-pressed": String(label === value), onClick: () => {
          input.value = label;
          refresh();
        } }, label),
      ),
    );
  }
}

const META_FIELDS = /** @type {const} */ (["date", "label", "labelEn"]);

function openMeta() {
  metaBefore = Object.fromEntries(META_FIELDS.map((field) => [field, inputs[field].value]));
  metaDialog.showModal();
  inputs.date.focus();
}

function cancelMeta() {
  for (const field of META_FIELDS) inputs[field].value = metaBefore[field] ?? "";
  metaDialog.close();
  refresh();
}

// ── 저장 · 지우기 · 복제 ──────────────────────────────

function clearErrors() {
  for (const target of document.querySelectorAll("[data-error-for]")) target.textContent = "";
}

/** @param {unknown} error @param {string} fallback */
function showError(error, fallback) {
  if (!(error instanceof ApiError)) {
    notify(fallback);
    return;
  }
  const names = /** @type {Record<string, string>} */ ({ date: "날짜", label: "꼬리표", labelEn: "영어 꼬리표", titleEn: "영어 제목", bodyEn: "영어 내용" });
  for (const issue of error.issues) {
    const target = document.querySelector(`[data-error-for="${issue.field}"]`);
    if (target) target.textContent = names[issue.field] ? `${names[issue.field]}: ${issue.message}` : issue.message;
  }
  // 오류가 다른 언어 칸에만 있으면 그 언어로
  const fields = error.issues.map((issue) => issue.field);
  const enError = fields.some((field) => field === "titleEn" || field === "bodyEn");
  const koError = fields.some((field) => field === "title" || field === "body");
  if (lang === "ko" && enError && !koError) setLang("en");
  if (lang === "en" && koError && !enError) setLang("ko");
  notify(error.issues.length > 0 ? "입력을 확인해 주세요" : error.message);
}

async function save() {
  if (busy || saveButton.disabled || !(await waitForUploads()) || busy || saveButton.disabled) return;
  busy = true;
  refresh();
  clearErrors();
  const sent = snapshot();
  try {
    const result = current ? await activitiesApi.update(current.id, currentInput()) : await activitiesApi.create(currentInput());
    const created = current === null;
    activities = [result, ...activities.filter((activity) => activity.id !== result.id)];
    fill(result, { sent });
    if (created) history.replaceState(null, "", `/activities/edit/${result.id}`);
    notify("저장했어요. 배포하면 공개 사이트에 반영돼요", "info");
  } catch (error) {
    showError(error, "저장하지 못했어요");
  } finally {
    busy = false;
    refresh();
  }
}

async function remove() {
  if (!current || busy) return;
  const ok = await confirmDialog({
    title: "활동을 지울까요?",
    message: `"${current.title}" — 휴지통 없이 바로 지워져요. 공개 사이트는 배포하면 빠져요.`,
    confirmLabel: "지우기",
  });
  if (!ok) return;
  busy = true;
  refresh();
  try {
    await activitiesApi.remove(current.id);
    saved = snapshot();
    flash("활동을 지웠어요");
    location.href = "/activities";
  } catch (error) {
    showError(error, "지우지 못했어요");
    busy = false;
    refresh();
  }
}

/** 복제: 지금 칸 내용(안 저장한 것도) 그대로 새 활동, 날짜는 오늘. 원래 활동은 저장된 그대로 */
function duplicate() {
  if (!current || busy) return;
  const draft = Object.fromEntries(FIELDS.map((field) => [field, inputs[field].value]));
  fill(null, { draft });
  history.replaceState(null, "", "/activities/new");
  inputs.title.focus();
  notify("복제했어요. 저장하면 새 활동이 생겨요", "info");
}

async function load() {
  const match = location.pathname.match(/^\/activities\/edit\/(\d+)$/);
  const from = Number(new URLSearchParams(location.search).get("from"));
  try {
    activities = await activitiesApi.list();
  } catch (error) {
    $("loading").textContent = error instanceof ApiError ? error.message : "활동을 불러오지 못했어요.";
    return;
  }
  if (match) {
    const activity = activities.find((item) => item.id === Number(match[1]));
    if (!activity) {
      $("loading").textContent = "없는 활동이에요. 이미 지웠을 수 있어요.";
      return;
    }
    fill(activity);
  } else {
    const source = activities.find((item) => item.id === from);
    fill(null, { draft: source });
    if (source) history.replaceState(null, "", "/activities/new");
  }
  $("loading").hidden = true;
  editor.hidden = false;
  setPreviewOpen(initialPreviewState());
  setLang("ko");
  inputs.title.focus();
}

// ── 이벤트 ──────────────────────────────────────────

for (const field of FIELDS) inputs[field].addEventListener("input", refresh);
saveButton.addEventListener("click", () => void save());
deleteButton.addEventListener("click", () => void remove());
duplicateButton.addEventListener("click", duplicate);
previewToggle.addEventListener("click", () => setPreviewOpen(editor.dataset.preview !== "open", { remember: true }));
narrowScreen.addEventListener("change", () => setPreviewOpen(initialPreviewState()));
for (const button of document.querySelectorAll(".act-lang-button")) {
  button.addEventListener("click", () => setLang(/** @type {Lang} */ (/** @type {HTMLElement} */ (button).dataset.lang), true));
}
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

// 내용 칸 두 개(한국어·영어) 모두 글 편집과 같은 도구. [이미지] 버튼은 지금 보이는 칸에 넣음
/** @type {Record<Lang, HTMLButtonElement>} 칸마다 숨은 버튼 (bindImageUpload가 눌리면 파일 고르기를 엶) */
const pickers = { ko: /** @type {HTMLButtonElement} */ (el("button", { type: "button" })), en: /** @type {HTMLButtonElement} */ (el("button", { type: "button" })) };
const enFile = /** @type {HTMLInputElement} */ (el("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", multiple: true, hidden: true }));
editor.append(enFile);
for (const [key, fileInput] of /** @type {const} */ ([["ko", $("image-file")], ["en", enFile]])) {
  const textarea = /** @type {HTMLTextAreaElement} */ (key === "ko" ? inputs.body : inputs.bodyEn);
  bindIndent(textarea);
  bindShortcuts(textarea);
  bindImageUpload({ textarea, button: pickers[key], fileInput: /** @type {HTMLInputElement} */ (fileInput) });
}
$("image-button").addEventListener("click", () => pickers[lang].click());
bindCalloutHelp("ko");
bindCodeCopy(preview);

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
void load().then(showFlash);
