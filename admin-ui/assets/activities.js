// @ts-check
/**
 * 활동 화면 (/activities, 설계 15-5, 15-8, 21)
 * - 넓은 화면은 목록 | 쓰기 | 미리보기 세 칸 (CSS). 미리보기는 아카이브에 보일 모양 (글 편집과 같은 렌더러)
 * - 목록: 찾기(제목·꼬리표·내용) + 연도 묶음, 줄마다 꼬리표 칩 · 제목 · 날짜 · EN
 * - [+ 새 활동]는 빈 칸(날짜 = 오늘), [복제]는 지금 내용을 담은 새 활동(날짜 = 오늘, 저장 전)
 * - [한국어] [영어] 전환: 꼬리표·제목·내용 칸이 그 언어로, 미리보기도 그 언어 모양 (빈 영어 칸은 한국어로 채움 — 공개 사이트와 같은 규칙)
 * - 내용 칸: 글 편집과 같은 Tab 들여쓰기 · 단축키 · 이미지(버튼·붙여넣기·끌어놓기) · 콜아웃 도움말
 * - 저장 = 새 활동면 POST, 있던 거면 PUT. 칸별 오류는 칸 아래 (영어 칸 오류면 영어로 전환). 공개 사이트는 [배포]해야 바뀜
 * - 자주 쓴 꼬리표는 칩으로 (누르면 꼬리표 칸에), datalist도 그대로
 * - 지우기 = 확인 후 바로 지움 (휴지통 없음)
 * - 저장 안 하고 다른 활동으로 가거나 떠나면 확인
 */
import { ApiError, activitiesApi } from "./api.js";
import { bindCalloutHelp } from "./callout-help.js";
import { bindCodeCopy, loadEmbedsFor, loadHighlighterFor, loadMathFor } from "./code-blocks.js";
import { bindImageUpload } from "./image-upload.js";
import { bindIndent } from "./indent.js";
import { charCount, renderMarkdown } from "./lib.js";
import { bindShortcuts } from "./shortcuts.js";
import { clearNotice, confirmDialog, el, formatDateTime, notify } from "./ui.js";

/** @typedef {import("./api.js").Activity} Activity */
/** @typedef {import("./api.js").ActivityInput} ActivityInput */
/** @typedef {"ko" | "en"} Lang */

const FIELDS = /** @type {const} */ (["date", "label", "title", "body", "labelEn", "titleEn", "bodyEn"]);
const EN_FIELDS = /** @type {const} */ (["labelEn", "titleEn", "bodyEn"]);
/** 서버 제한과 같게 (src/activities/activities.ts ACTIVITY_LIMITS) */
const LIMITS = { label: 20, title: 100, body: 5000, labelEn: 20, titleEn: 100, bodyEn: 5000 };
/** 자주 쓴 꼬리표 칩 수 (설계 21-5) */
const CHIP_COUNT = 6;
const DEFAULT_LABEL = { ko: "활동", en: "Activity" };

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const form = /** @type {HTMLFormElement} */ ($("activity-form"));
const inputs = /** @type {Record<typeof FIELDS[number], HTMLInputElement | HTMLTextAreaElement>} */ (
  Object.fromEntries(FIELDS.map((field) => [field, $(field)]))
);
const saveButton = /** @type {HTMLButtonElement} */ ($("save"));
const deleteButton = /** @type {HTMLButtonElement} */ ($("delete"));
const duplicateButton = /** @type {HTMLButtonElement} */ ($("duplicate"));
const searchInput = /** @type {HTMLInputElement} */ ($("activity-search"));
const preview = $("preview");

/** @type {Activity[]} */
let activities = [];
/** 지금 고치는 활동 (새 활동면 null) @type {Activity | null} */
let current = null;
/** 마지막으로 저장된(또는 불러온) 칸 값 */
let saved = /** @type {Record<string, string>} */ ({});
let busy = false;
/** 지금 쓰는 언어 @type {Lang} */
let lang = "ko";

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
 * @param {Partial<Record<typeof FIELDS[number], string>>} [draft] 새 활동에 미리 넣을 값 (복제)
 */
function fill(activity, draft) {
  current = activity;
  for (const field of FIELDS) inputs[field].value = activity?.[field] ?? "";
  if (!activity) inputs.date.value = today();
  saved = snapshot();
  if (draft) for (const [field, value] of Object.entries(draft)) inputs[/** @type {typeof FIELDS[number]} */ (field)].value = value ?? "";
  $("editing-label").textContent = activity ? `활동 #${activity.id} 고치기` : draft ? "새 활동 (복제)" : "새 활동";
  $("saved-at").textContent = activity ? `저장 ${formatDateTime(activity.updatedAt)}` : "";
  deleteButton.hidden = activity === null;
  duplicateButton.hidden = activity === null;
  clearErrors();
  renderList();
  refresh();
  for (const textarea of [inputs.body, inputs.bodyEn]) {
    textarea.style.height = "";
    grow(/** @type {HTMLTextAreaElement} */ (textarea));
  }
}

function refresh() {
  const dirty = isDirty();
  $("dirty-mark").hidden = !dirty;
  saveButton.disabled = busy || (current !== null && !dirty);
  deleteButton.disabled = busy;
  duplicateButton.disabled = busy;
  $("en-dot").hidden = !hasEnglish();
  for (const [field, max] of Object.entries(LIMITS)) {
    const target = document.querySelector(`[data-count-for="${field}"]`);
    if (!target) continue;
    const count = charCount(inputs[/** @type {keyof typeof LIMITS} */ (field)].value);
    target.textContent = `${count.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}자`;
    target.className = `count${count > max ? " over" : count > max * 0.9 ? " warn" : ""}`;
  }
  renderChips();
  schedulePreview();
}

// ── 언어 전환 (설계 21-6) ─────────────────────────────

/** @param {Lang} next @param {boolean} [focus] */
function setLang(next, focus = false) {
  lang = next;
  for (const pane of document.querySelectorAll("[data-lang-pane]")) {
    /** @type {HTMLElement} */ (pane).hidden = /** @type {HTMLElement} */ (pane).dataset.langPane !== lang;
  }
  for (const button of document.querySelectorAll(".act-lang-button")) {
    button.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (button).dataset.lang === lang));
  }
  $("body-label").setAttribute("for", lang === "ko" ? "body" : "bodyEn");
  bodyInput().style.height = "";
  grow(bodyInput());
  if (focus) (lang === "ko" ? inputs.title : inputs.titleEn).focus();
  refresh();
}

const bodyInput = () => /** @type {HTMLTextAreaElement} */ (lang === "ko" ? inputs.body : inputs.bodyEn);
const labelInput = () => /** @type {HTMLInputElement} */ (lang === "ko" ? inputs.label : inputs.labelEn);

/** 내용 칸이 쓰는 만큼 늘어나게 (최대 높이는 CSS max-height, 그 뒤로는 칸 안에서 스크롤) @param {HTMLTextAreaElement} textarea */
function grow(textarea) {
  if (textarea.offsetParent === null) return;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight + 2}px`;
}

// ── 미리보기 ──────────────────────────────────────────

let previewTimer = 0;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = window.setTimeout(renderPreview, 150);
}

/** 미리보기 (렌더러가 HTML을 막고 안전하게 만든 결과만 넣는다). 영어는 빈 칸을 한국어로 채움 */
function renderPreview() {
  const english = lang === "en";
  const pick = (/** @type {string} */ en, /** @type {string} */ ko) => (english && en.trim() !== "" ? en : ko);
  const bodyEn = inputs.bodyEn.value;
  const body = pick(bodyEn, inputs.body.value);
  loadHighlighterFor(body, renderPreview);
  loadMathFor(body, renderPreview);
  loadEmbedsFor(body, renderPreview);
  const label = english ? inputs.labelEn.value.trim() || inputs.label.value.trim() || DEFAULT_LABEL.en : inputs.label.value.trim() || DEFAULT_LABEL.ko;
  $("preview-label").textContent = label;
  $("preview-title").textContent = pick(inputs.titleEn.value, inputs.title.value).trim() || "(제목)";
  $("preview-untranslated").hidden = !(english && bodyEn.trim() === "" && inputs.body.value.trim() !== "");
  $("preview-note").textContent = english ? "미리보기 · 영어 페이지 (아카이브 모양)" : "미리보기 (아카이브 모양, 공개 사이트에서는 접힌 채 시작)";
  preview.innerHTML = renderMarkdown(body, { locale: english ? "en" : "ko" });
}

// ── 꼬리표 ────────────────────────────────────────────

/** 이미 쓴 꼬리표 (많이 쓴 순) @param {"label" | "labelEn"} key */
function usedLabels(key) {
  const counts = new Map();
  for (const activity of activities) {
    const value = activity[key];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko")).map(([value]) => value);
}

function renderLabelOptions() {
  for (const [id, key] of /** @type {const} */ ([["label-options", "label"], ["label-en-options", "labelEn"]])) {
    $(id).replaceChildren(...usedLabels(key).map((value) => el("option", { value })));
  }
}

/** 자주 쓴 꼬리표 칩 (지금 언어). 지금 칸 값과 같은 칩은 눌린 모양 */
function renderChips() {
  const labels = usedLabels(lang === "ko" ? "label" : "labelEn").slice(0, CHIP_COUNT);
  const value = labelInput().value.trim();
  const box = $("label-chips");
  box.hidden = labels.length === 0;
  box.replaceChildren(
    ...labels.map((label) =>
      el(
        "button",
        {
          type: "button",
          class: "act-chip",
          "aria-pressed": String(label === value),
          onClick: () => {
            const target = labelInput();
            target.value = label;
            target.dispatchEvent(new Event("input"));
          },
        },
        label,
      ),
    ),
  );
}

// ── 목록 (설계 21-4) ──────────────────────────────────

/** 찾기 칸에 맞는지 (제목·꼬리표·내용, 영어 칸 포함, 대소문자 무시) @param {Activity} activity @param {string} query */
function matches(activity, query) {
  if (!query) return true;
  const haystack = [activity.title, activity.label, activity.body, activity.titleEn, activity.labelEn, activity.bodyEn]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

function renderList() {
  renderLabelOptions();
  const query = searchInput.value.trim();
  const shown = activities.filter((activity) => matches(activity, query));
  /** @type {Map<string, Activity[]>} 연도 → 활동 (목록이 이미 최신 순) */
  const years = new Map();
  for (const activity of shown) {
    const year = activity.date.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), activity]);
  }
  const list = $("activity-list");
  list.replaceChildren(
    ...[...years.entries()].map(([year, items]) =>
      el(
        "section",
        { class: "act-year" },
        el("h2", { class: "act-year-head" }, year, el("span", { class: "muted" }, ` · ${items.length}`)),
        el("ul", { class: "act-items" }, ...items.map((activity) => el("li", {}, listItem(activity)))),
      ),
    ),
  );
  $("activity-empty").hidden = activities.length > 0;
  $("activity-no-match").hidden = activities.length === 0 || shown.length > 0;
}

/** @param {Activity} activity */
function listItem(activity) {
  const english = Boolean(activity.labelEn || activity.titleEn || activity.bodyEn);
  return el(
    "button",
    {
      type: "button",
      class: "act-item",
      "aria-current": activity.id === current?.id ? "true" : "false",
      onClick: () => void open(activity),
    },
    el(
      "span",
      { class: "act-item-title" },
      activity.label ? el("span", { class: "activity-badge" }, activity.label) : null,
      activity.label ? " " : null,
      activity.title,
    ),
    el("span", { class: "act-item-meta muted" }, activity.date.slice(5), english ? el("span", { class: "act-item-en" }, "EN") : null),
  );
}

// ── 열기 · 저장 · 지우기 · 복제 ───────────────────────

/** 지금 칸을 버려도 되는지 (고친 게 있으면 확인) */
async function canLeave() {
  if (!isDirty()) return true;
  return confirmDialog({ title: "저장하지 않은 내용이 있어요", message: "저장하지 않고 넘어가면 고친 내용이 사라져요.", confirmLabel: "버리고 넘어가기" });
}

/** 다른 활동(또는 새 활동)로 @param {Activity | null} activity */
async function open(activity) {
  if (activity !== null && activity.id === current?.id) return;
  if (!(await canLeave())) return;
  fill(activity);
  setLang("ko");
  inputs.title.focus();
}

/** 복제 (설계 21-7): 지금 칸 내용 그대로(안 저장한 것도) 새 활동, 날짜는 오늘, 저장 전. 고친 것이 복제본으로 넘어가서 확인 없음 */
function duplicate() {
  if (!current || busy) return;
  const draft = Object.fromEntries(FIELDS.filter((field) => field !== "date").map((field) => [field, inputs[field].value]));
  fill(null, draft);
  inputs.title.focus();
  notify("복제했어요. 저장하면 새 활동이 생겨요", "info");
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
  // 오류가 다른 언어 칸에만 있으면 그 언어로
  const fields = error.issues.map((issue) => issue.field);
  const enError = fields.some((field) => /** @type {readonly string[]} */ (EN_FIELDS).includes(field));
  const koError = fields.some((field) => field === "label" || field === "title" || field === "body");
  if (lang === "ko" && enError && !koError) setLang("en");
  if (lang === "en" && koError && !enError) setLang("ko");
  notify(error.issues.length > 0 ? "입력을 확인해 주세요" : error.message);
}

async function save() {
  if (busy || saveButton.disabled) return;
  busy = true;
  refresh();
  clearErrors();
  try {
    const result = current ? await activitiesApi.update(current.id, currentInput()) : await activitiesApi.create(currentInput());
    activities = await activitiesApi.list();
    fill(result);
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
    activities = await activitiesApi.list();
    fill(null);
    setLang("ko");
    notify("지웠어요", "info");
  } catch (error) {
    showError(error, "지우지 못했어요");
  } finally {
    busy = false;
    refresh();
  }
}

async function load() {
  try {
    activities = await activitiesApi.list();
  } catch (error) {
    $("loading").textContent = "활동을 불러오지 못했어요.";
    showError(error, "활동을 불러오지 못했어요");
    return;
  }
  $("loading").hidden = true;
  $("activities").hidden = false;
  fill(null);
  setLang("ko");
}

// ── 이벤트 ──────────────────────────────────────────

for (const field of FIELDS) inputs[field].addEventListener("input", refresh);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  void save();
});
deleteButton.addEventListener("click", () => void remove());
duplicateButton.addEventListener("click", duplicate);
$("new-activity").addEventListener("click", () => void open(null));
searchInput.addEventListener("input", renderList);
for (const button of document.querySelectorAll(".act-lang-button")) {
  button.addEventListener("click", () => setLang(/** @type {Lang} */ (/** @type {HTMLElement} */ (button).dataset.lang), true));
}

// 내용 칸 두 개(한국어·영어) 모두 글 편집과 같은 도구. [이미지] 버튼은 지금 보이는 칸에 넣음
const imageButton = /** @type {HTMLButtonElement} */ ($("image-button"));
/** @type {Record<Lang, HTMLButtonElement>} 칸마다 숨은 버튼 (bindImageUpload가 눌리면 파일 고르기를 엶) */
const pickers = { ko: el("button", { type: "button" }), en: el("button", { type: "button" }) };
const enFile = /** @type {HTMLInputElement} */ (el("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", multiple: true, hidden: true }));
form.append(enFile);
for (const [key, fileInput] of /** @type {const} */ ([["ko", $("image-file")], ["en", enFile]])) {
  const textarea = /** @type {HTMLTextAreaElement} */ (key === "ko" ? inputs.body : inputs.bodyEn);
  bindIndent(textarea);
  bindShortcuts(textarea);
  bindImageUpload({ textarea, button: pickers[key], fileInput: /** @type {HTMLInputElement} */ (fileInput) });
  textarea.addEventListener("input", () => grow(textarea));
}
imageButton.addEventListener("click", () => pickers[lang].click());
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
void load();
