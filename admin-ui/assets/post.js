// @ts-check
/**
 * 글 쓰기·편집 화면 (/posts/new, /posts/edit/:id)
 *
 * - 상태 3가지: 초안 / 공개 / 공개 + 작업본. 작업본이 있으면 편집기에 작업본 내용을 띄운다
 * - 저장은 **바뀐 칸만** 보낸다. 새 글은 처음 저장할 때 만들고 주소를 /posts/edit/{id}로 바꾼다
 * - 저장 안 한 변경이 있을 때 공개하기·수정본 반영 → 먼저 저장하고 이어서 실행
 * - 미리보기: 입력 중에는 바뀐 블록만, 입력이 멈추면 전체를 한 번 렌더링
 * - 본문과 미리보기의 스크롤은 따로. 입력하거나 커서를 옮기면 미리보기가 그 줄을 보여 준다 (preview-follow.js)
 * - 글자 수는 서버와 같은 방식(charCount)으로 세고, 제한값은 서버(GET /api/limits)에서 받는다
 * - 설계 16-12: 메인은 제목·본문·미리보기. 대표 이미지·소개글·태그는 [글 정보] 팝업(<dialog>)
 *   팝업의 칸이 곧 편집 화면 값 — 열 때 기억해 두고 [취소]·Esc면 되돌림, [적용]은 닫기만. 저장은 아래 [저장]
 *   시리즈 칸은 고르는 즉시 저장 (series-box.js, 설계 32)
 *   태그는 체크박스 트리 (하위를 고르면 상위는 자동), 찾기 칸에서 Enter = 새 태그, [+ 하위] = 그 아래 새 태그
 * - 저장 안 한 글은 브라우저에 임시 보관하고, 다시 열면 이어서 쓸지 묻는다 (unsaved.js, 설계 33)
 * - 다른 곳에서 먼저 저장했으면 칸마다 비교해서 합치거나 묻는다 (stale.js, 설계 33)
 * - 미리보기 접기·펴기는 본문 도구 줄 오른쪽 끝 동그라미 눈 버튼 (설계 16-13)
 */
import { bindCalloutHelp } from "./callout-help.js";
import { ApiError, getLimits, listTags, postsApi, setTagParent, translationsApi } from "./api.js";
import {
  charCount,
  createBlockPreview,
  entryPath,
  findImageNames,
  IMAGE_PATH_PREFIX,
  isAllowedTag,
  isLifeKind,
  KIND_LABELS,
  normalizeTag,
  normalizeTags,
  POST_KINDS,
  renderPreview,
  SIDE_LABELS,
  sideOfKind,
  TAG_CHARS_MESSAGE,
  TagTree,
} from "./lib.js";
import { bindCodeCopy, loadEmbedsFor, loadHighlighterFor, loadMathFor } from "./code-blocks.js";
import { bindIndent } from "./indent.js";
import { bindPreviewFollow } from "./preview-follow.js";
import { bindShortcuts } from "./shortcuts.js";
import { bindImageUpload, uploadImageFile, waitForUploads } from "./image-upload.js";
import { createSeriesBox } from "./series-box.js";
import { askStale, compareFields } from "./stale.js";
import { translationBadge } from "./translation-badge.js";
import { clearNotice, confirmDialog, confirmTwice, el, flash, formatDateTime, notify } from "./ui.js";
import { bindUnsaved, dropUploadMarks } from "./unsaved.js";

/** @typedef {import("./api.js").Post} Post */
/** @typedef {import("./api.js").PostDraft} PostDraft */
/** @typedef {import("./api.js").PostInput} PostInput */
/** @typedef {import("./api.js").PostPatch} PostPatch */
/** @typedef {import("./api.js").Limits} Limits */
/** @typedef {import("./unsaved.js").Unsaved<Values>} Unsaved */

/** 고칠 수 있는 칸 이름 (서버의 칸별 오류 field와 같은 이름) */
/** @typedef {"title" | "body" | "summary" | "thumbnail" | "tags"} Field */

/**
 * 편집기의 값. 서버와 비교할 수 있게 **서버가 저장할 모양으로 정리한 값**이다.
 * (제목·소개·이미지 주소는 앞뒤 공백 없이, 빈 소개·이미지는 "", 태그는 정리·이름순)
 * @typedef {{ title: string, body: string, summary: string, thumbnail: string, tags: string[] }} Values
 */

/**
 * 화면 상태
 * - new: 아직 저장 안 한 새 글
 * - draft: 초안
 * - published: 공개 (작업본 없음) → 저장하면 작업본이 생김
 * - editing: 공개 + 작업본
 * @typedef {"new" | "draft" | "published" | "editing"} Mode
 */

const FIELDS = /** @type {const} */ (["title", "body", "summary", "thumbnail", "tags"]);
const FIELD_LABELS = { title: "제목", body: "본문", summary: "소개글", thumbnail: "대표 이미지", tags: "태그" };
const fieldNames = (/** @type {readonly Field[]} */ fields) => fields.map((field) => FIELD_LABELS[field]).join(", ");

// ── 화면 요소 ────────────────────────────────────────

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const inputs = {
  title: /** @type {HTMLInputElement} */ ($("title")),
  body: /** @type {HTMLTextAreaElement} */ ($("body")),
  summary: /** @type {HTMLTextAreaElement} */ ($("summary")),
  thumbnail: /** @type {HTMLInputElement} */ ($("thumbnail")),
};
const tagChips = $("tag-chips");
const tagTreeList = $("tag-tree");
const tagSearch = /** @type {HTMLInputElement} */ ($("tag-search"));
const metaDialog = /** @type {HTMLDialogElement} */ ($("meta-dialog"));
const metaDot = $("meta-dot");
const editor = $("editor");
const preview = $("preview");
const previewPane = $("preview-pane");
const previewTitle = $("preview-title");
const previewToggle = /** @type {HTMLButtonElement} */ ($("preview-toggle"));
const buttons = {
  save: /** @type {HTMLButtonElement} */ ($("save")),
  publish: /** @type {HTMLButtonElement} */ ($("publish")),
  unpublish: /** @type {HTMLButtonElement} */ ($("unpublish")),
  apply: /** @type {HTMLButtonElement} */ ($("apply")),
  discard: /** @type {HTMLButtonElement} */ ($("discard")),
  trash: /** @type {HTMLButtonElement} */ ($("trash")),
};

// ── 상태 ────────────────────────────────────────────

/** 글 번호. 새 글이면 처음 저장하기 전까지 null */
let postId = /** @type {number | null} */ (null);
let mode = /** @type {Mode} */ ("new");
/** 공개본 (수정본 버리기 때 편집기를 되돌릴 내용). 새 글이면 null */
let publishedPost = /** @type {Post | null} */ (null);
/** 서버에 마지막으로 저장된 값 (편집 중인 쪽: 초안이면 글, 공개 글이면 작업본 또는 공개본) */
let saved = emptyValues();
/** 마지막 저장 시각. 저장할 때 같이 보내서 그 뒤에 다른 곳에서 바뀌었는지 비교한다 (설계 33) */
let savedAt = /** @type {string | null} */ (null);
/** 지금 태그 (띄어쓰기·엔터로 완성한 것만. 태그 칸에 치다 만 글자는 넣지 않는다) */
let tags = /** @type {string[]} */ ([]);
/** 태그 상하관계 (설계 14). 글에는 직접 고른 태그만, 상위 태그는 이 트리로 계산해 흐린 칩으로 보여 줌 */
let tagTree = new TagTree([]);
/** 태그 이름 → 글 수 (하위 태그 포함, 트리 옆 숫자) */
let tagTotals = /** @type {Map<string, number>} */ (new Map());
/** 요청 중이면 버튼을 잠근다 (두 번 누르기 방지) */
let busy = false;
/** 휴지통으로 보낸 뒤 목록으로 갈 때는 "떠날까요?" 경고를 하지 않는다 */
let leaving = false;
/** @type {Limits} */
let limits;

/** @returns {Values} */
function emptyValues() {
  return { title: "", body: "", summary: "", thumbnail: "", tags: [] };
}

/** 서버의 글·작업본 → 편집기 값 @param {Post | PostDraft} source @returns {Values} */
function toValues(source) {
  return {
    title: source.title,
    body: source.body,
    summary: source.summary ?? "",
    thumbnail: source.thumbnail ?? "",
    tags: [...source.tags],
  };
}

/** 지금 편집기 값 (서버와 같은 방식으로 정리) @returns {Values} */
function currentValues() {
  return {
    title: inputs.title.value.trim(),
    body: inputs.body.value,
    summary: inputs.summary.value.trim(),
    thumbnail: inputs.thumbnail.value.trim(),
    tags: normalizeTags(tags),
  };
}

/** @param {Values} a @param {Values} b @param {Field} field */
function sameField(a, b, field) {
  return field === "tags" ? a.tags.join("\n") === b.tags.join("\n") : a[field] === b[field];
}

/** 저장 이후 바뀐 칸 @returns {Field[]} */
function changedFields() {
  const now = currentValues();
  return FIELDS.filter((field) => !sameField(now, saved, field));
}

const isDirty = () => changedFields().length > 0;

// ── 불러오기 ─────────────────────────────────────────

/** 주소에서 글 번호 읽기. /posts/new 면 null */
function idFromPath() {
  const match = /^\/posts\/edit\/([1-9][0-9]*)$/.exec(location.pathname);
  return match ? Number(match[1]) : null;
}

/** @typedef {import("../../src/posts/types.ts").PostKind} Kind 글 종류 (설계 17·27·29) */
/** @param {unknown} value @returns {Kind} */
const asKind = (value) => POST_KINDS.find((known) => known === value) ?? "post";
/** 글 종류. 새 글은 주소 ?kind=note·travel·daily면 그 종류로 시작 @type {Kind} */
let kind = asKind(new URLSearchParams(location.search).get("kind"));
/** 공개 주소 (지금 종류) */
const publicPath = (/** @type {number} */ id) => entryPath({ id, kind });

/**
 * 종류 표시: 상태 줄 "노트"·"여행", 팝업 라디오·안내.
 * 설계 28: 태그가 하나라도 있으면 다른 쪽 라디오를 흐리게 + 안내 한 줄 (서버도 거절함)
 */
function renderKind() {
  const pill = $("kind-pill");
  pill.hidden = kind === "post";
  pill.textContent = KIND_LABELS[kind];
  const side = sideOfKind(kind);
  const locked = tags.length > 0;
  const inSeries = seriesBox.isIn(); // 시리즈에는 글과 노트만 (설계 32, 서버도 거절함)
  for (const radio of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('input[name="kind"]'))) {
    radio.checked = radio.value === kind;
    const next = asKind(radio.value);
    radio.disabled = (locked && sideOfKind(next) !== side) || (inSeries && isLifeKind(next));
  }
  const note = $("kind-side-note");
  const other = side === "tech" ? "life" : "tech";
  const reasons = [locked && `태그를 먼저 떼 주세요 (${SIDE_LABELS[side]} 태그 ${tags.length}개)`, inSeries && "시리즈에서 먼저 빼 주세요"].filter(Boolean);
  note.hidden = reasons.length === 0;
  note.textContent = reasons.length > 0 ? `${SIDE_LABELS[other]}로 바꾸려면 ${reasons.join(" · ")}` : "";
  $("kind-help").textContent =
    postId === null ? "저장할 때 이 종류로 만들어요." : publishedPost ? `공개 주소: ${publicPath(postId)} — 바꾸면 다음 배포부터 새 주소, 옛 주소는 자동으로 옮겨 줘요.` : "고르면 바로 바뀌어요.";
  $("tag-side-label").textContent = `· ${SIDE_LABELS[side]} 태그만`;
  tagSearch.placeholder = `찾기 · 없는 이름이면 Enter로 새 ${SIDE_LABELS[side]} 태그`;
  seriesBox.render();
}

/** 글 정보 팝업의 시리즈 칸 */
const seriesBox = createSeriesBox({ postId: () => postId, kind: () => kind, onChange: () => renderKind() });

/** 팝업에서 종류를 고름: 새 글이면 기억만, 있는 글이면 바로 서버에 (공개 글은 한 번 더 확인) @param {Kind} next */
async function chooseKind(next) {
  if (next === kind) return;
  const sideChanged = sideOfKind(next) !== sideOfKind(kind);
  if (postId === null) {
    kind = next;
    if (sideChanged) useTagNodes(allTagNodes);
    renderKind();
    renderTags();
    return;
  }
  const id = postId;
  if (publishedPost) {
    const label = KIND_LABELS[next];
    const ok = await confirmDialog({
      title: `${label}(으)로 바꿀까요?`,
      message: `공개 주소가 ${publicPath(id)} → ${entryPath({ id, kind: next })}로 바뀌어요 (다음 배포부터). 옛 주소로 들어오면 새 주소로 옮겨 줘요.`,
      confirmLabel: `${label}(으)로 바꾸기`,
    });
    if (!ok) {
      renderKind();
      return;
    }
  }
  await run(async () => {
    const post = await postsApi.setKind(id, next);
    kind = asKind(post.kind);
    if (sideChanged) useTagNodes(allTagNodes);
    renderKind();
    renderTags();
    notify(`${KIND_LABELS[kind]}(으)로 바꿨어요`, "info");
  });
  renderKind();
}

async function load() {
  const id = idFromPath();
  try {
    const [limitValues, forEdit, tagNodes] = await Promise.all([getLimits(), id === null ? null : postsApi.get(id), listTags()]);
    limits = limitValues;
    useTagNodes(tagNodes);
    if (forEdit) {
      postId = forEdit.post.id;
      kind = asKind(forEdit.post.kind);
      setFromServer(forEdit.post, forEdit.draft, { overwriteInputs: true });
    } else {
      setMode("new");
    }
  } catch (error) {
    $("loading").textContent =
      error instanceof ApiError && error.code === "not_found"
        ? "글을 찾을 수 없어요. 휴지통에 있거나 지워진 글일 수 있어요."
        : "글을 불러오지 못했어요.";
    if (!(error instanceof ApiError && error.code === "not_found")) showError(error);
    return;
  }
  $("loading").hidden = true;
  editor.hidden = false;
  renderTags();
  renderKind();
  setPreviewOpen(initialPreviewState()); // 열려 있으면 전체 렌더링까지
  refresh();
  unsaved.start();
  inputs.title.focus();
  void loadTranslationBadge();
}

/**
 * 서버에서 받은 글(+작업본)로 상태를 맞춘다.
 * overwriteInputs가 false면, 요청을 보내는 동안 사용자가 또 고친 칸은 건드리지 않고
 * 보낸 그대로인 칸만 서버 값으로 바꾼다. (서버가 공백·태그를 정리한 결과를 보여주기 위해)
 * @param {Post} post
 * @param {PostDraft | null} draft
 * only가 있으면 그 칸만 서버 값으로 바꾼다.
 * @param {{ overwriteInputs: boolean, sent?: Values, only?: readonly Field[] }} options
 */
function setFromServer(post, draft, { overwriteInputs, sent, only }) {
  publishedPost = post.status === "published" ? post : null;
  const source = draft ?? post;
  const next = toValues(source);
  const before = currentValues();

  for (const field of FIELDS) {
    const untouched = overwriteInputs || only?.includes(field) || (sent !== undefined && sameField(before, sent, field));
    if (!untouched) continue;
    if (field === "tags") tags = [...next.tags];
    else inputs[field].value = next[field];
  }
  saved = next;
  savedAt = source.updatedAt;
  setMode(post.status === "draft" ? "draft" : draft ? "editing" : "published");
  renderTags();
}

// ── 임시 보관 (설계 33) ───────────────────────────────

/** 지금 서버 내용 위에, 보관할 때 고쳤던 칸만 얹은 값. 그 사이 다른 곳에서 바꾼 칸은 살린다 @param {Unsaved} item @returns {Values} */
function restoredValues(item) {
  const next = { ...saved, tags: [...saved.tags] };
  for (const field of FIELDS) {
    if (sameField(item.values, item.saved, field)) continue;
    if (field === "tags") next.tags = [...item.values.tags];
    else next[field] = field === "body" ? dropUploadMarks(item.values.body) : item.values[field];
  }
  return next;
}

/** @type {ReturnType<typeof bindUnsaved<Values>>} */
const unsaved = bindUnsaved({
  elements: {
    bar: $("unsaved"),
    text: $("unsaved-text"),
    restore: /** @type {HTMLButtonElement} */ ($("unsaved-restore")),
    discard: /** @type {HTMLButtonElement} */ ($("unsaved-discard")),
  },
  isDirty,
  snapshot: () => ({ target: postId === null ? "post:new" : `post:${postId}`, values: currentValues(), saved, base: savedAt, kind }),
  isUseful: (item) => {
    const next = restoredValues(item);
    return FIELDS.some((field) => !sameField(next, saved, field));
  },
  label: (item) => {
    if (item.replaced) return "겹쳐서 남겨 둔 글이 있어요";
    return postId === null && item.values.title ? `저장 안 한 새 글이 있어요 · ${item.values.title}` : "저장 안 한 글이 있어요";
  },
  restore: (item) => {
    let next = restoredValues(item);
    // 그 사이 다른 곳에서 같은 칸을 고쳤으면 보관할 때의 상태로 돌아간다 → 저장할 때 겹친 것을 알아보고 묻는다
    const { both } = compareFields(FIELDS, sameField, { opened: item.saved, mine: item.values, theirs: saved });
    if (both.length > 0 && item.base !== null) {
      next = { ...item.values, body: dropUploadMarks(item.values.body) };
      saved = item.saved;
      savedAt = item.base;
    }
    for (const field of FIELDS) {
      if (field === "tags") tags = [...next.tags];
      else inputs[field].value = next[field];
    }
    if (postId === null) {
      kind = asKind(item.kind);
      useTagNodes(allTagNodes);
      renderKind();
    }
    clearErrors();
    renderTags();
    renderPreviewNow();
    refresh();
  },
});

// ── 화면 그리기 ──────────────────────────────────────

/** @param {Mode} next */
function setMode(next) {
  mode = next;
  const pill = $("status-pill");
  pill.className = `pill ${mode === "new" || mode === "draft" ? "draft" : "published"}`;
  pill.textContent = { new: "새 글", draft: "초안", published: "공개", editing: "공개 · 수정 중" }[mode];

  const help = $("state-help");
  help.textContent =
    mode === "published"
      ? "공개된 글이에요. 저장하면 수정본으로 임시저장되고, 반영하기 전까지 공개 사이트는 그대로예요."
      : mode === "editing"
        ? "반영하지 않은 수정본이 있어요. 편집기에는 수정본이 열려 있어요."
        : "";
  help.hidden = help.textContent === "";

  // 상태별 버튼 (설계 8-1 표)
  buttons.publish.hidden = !(mode === "new" || mode === "draft");
  buttons.unpublish.hidden = mode !== "published";
  buttons.apply.hidden = mode !== "editing";
  buttons.discard.hidden = mode !== "editing";
  buttons.trash.hidden = mode === "new";

  // 번역 화면으로 (저장한 글만)
  const link = /** @type {HTMLAnchorElement} */ ($("translation-link"));
  link.hidden = postId === null;
  if (postId !== null) link.href = `/posts/translate/${postId}/en`;
}

/** 번역 상태 표시 (실패해도 편집에는 상관없어서 조용히 넘어감) */
async function loadTranslationBadge() {
  if (postId === null) return;
  const id = postId;
  try {
    const view = await translationsApi.get(id, "en");
    $("translation-badge").replaceChildren(translationBadge(id, "en", view.status) ?? "");
  } catch {
    // 표시만 못 함
  }
}

/** 입력할 때마다: 글자 수, 저장 안 됨 표시, 버튼 켜고 끄기, 미리보기 제목 */
function refresh() {
  const now = currentValues();
  const over = renderCounts(now);
  const dirty = isDirty();

  $("dirty-mark").hidden = !dirty;
  // [글 정보] 단추의 점: 팝업 칸(대표 이미지·소개글·태그)에 저장 안 한 변경이 있음
  const changed = changedFields();
  metaDot.hidden = !(changed.includes("summary") || changed.includes("thumbnail") || changed.includes("tags"));
  $("saved-at").textContent = savedAt ? `저장 ${formatDateTime(savedAt)}` : "";
  previewTitle.textContent = now.title;
  document.title = `${now.title || "새 글"} · taerim.page 관리자`;

  // 제목이 비었거나 넘친 칸이 있으면 저장·공개 모두 불가 (서버도 거절할 내용)
  const blocked = busy || now.title === "" || over;
  buttons.save.disabled = blocked || !dirty;
  buttons.publish.disabled = blocked;
  buttons.apply.disabled = blocked;
  buttons.unpublish.disabled = busy;
  buttons.discard.disabled = busy;
  buttons.trash.disabled = busy;
  unsaved.changed();
}

/**
 * 칸별 "n / 최대". 90% 넘으면 주의, 넘치면 경고. 넘친 칸이 하나라도 있으면 true
 * @param {Values} now
 */
function renderCounts(now) {
  const fmt = (/** @type {number} */ n) => n.toLocaleString("ko-KR");
  let over = false;

  /** @param {Field} field @param {number} count @param {number} max @param {string} unit */
  const show = (field, count, max, unit) => {
    const target = document.querySelector(`[data-count-for="${field}"]`);
    if (!target) return;
    const exceeded = count > max;
    over ||= exceeded;
    target.textContent = `${fmt(count)} / ${fmt(max)}${unit}${exceeded ? ` (${fmt(count - max)}${unit} 초과)` : ""}`;
    target.className = `count${exceeded ? " over" : count > max * 0.9 ? " warn" : ""}`;
  };

  show("title", charCount(now.title), limits.title, "자");
  show("body", charCount(now.body), limits.body, "자");
  show("summary", charCount(now.summary), limits.summary, "자");
  show("thumbnail", charCount(now.thumbnail), limits.thumbnail, "자");
  show("tags", now.tags.length, limits.tagCount, "개");
  // 태그 하나가 너무 길면 그 태그 칩에 표시 (renderTags) + 저장 불가
  over ||= now.tags.some((tag) => charCount(tag) > limits.tagLength || !isAllowedTag(tag));
  return over;
}

/** 서버에서 받은 전체 태그 (두 쪽 모두, 설계 28) */
let allTagNodes = /** @type {import("./api.js").TagNode[]} */ ([]);
/** 태그 이름 → 쪽 (다른 쪽 이름을 고르려 할 때 알림) */
let tagSides = /** @type {Map<string, "tech" | "life">} */ (new Map());

/**
 * 서버의 태그 목록으로 트리·자동완성 갱신. 트리엔 이 글 쪽의 태그만 (설계 28)
 * @param {import("./api.js").TagNode[]} nodes
 */
function useTagNodes(nodes) {
  allTagNodes = nodes;
  tagSides = new Map(nodes.map((node) => [node.name, node.side]));
  const mine = nodes.filter((node) => node.side === sideOfKind(kind));
  tagTree = new TagTree(mine);
  tagTotals = new Map(mine.map((node) => [node.name, node.total]));
}

/**
 * 글 정보 팝업의 태그 (설계 16-12): 위에 고른 칩(× 빼기, 상위 태그는 점선 "자동"), 아래 체크박스 트리
 */
function renderTags() {
  renderKind(); // 태그가 생기거나 없어지면 다른 쪽 종류 잠금도 바뀜 (설계 28)
  const direct = new Set(tags);
  tagChips.replaceChildren(
    ...tagTree.withAncestors(tags).map((tag) => {
      if (!direct.has(tag)) {
        const because = tags.filter((t) => tagTree.ancestorsOf(t).includes(tag)).map((t) => `#${t}`).join(", ");
        return el("span", { class: "chip auto", title: `${because}의 상위 태그라서 자동으로 붙어요` }, `#${tag} 자동`);
      }
      const tooLong = charCount(tag) > limits.tagLength;
      const badChars = !isAllowedTag(tag);
      return el(
        "button",
        {
          type: "button",
          class: `chip${tooLong || badChars ? " over" : ""}`,
          title: badChars ? TAG_CHARS_MESSAGE : tooLong ? `태그는 ${limits.tagLength}자까지예요` : "누르면 빼기",
          onClick: () => removeTag(tag),
        },
        `#${tag} ×`,
      );
    }),
  );
  renderTagTree();
}

/** 열어 둔 [+ 하위] 칸의 부모 태그 (없으면 null) */
let addingUnder = /** @type {string | null} */ (null);
/** 접어 둔 태그 */
const collapsedTags = new Set();

/** 체크박스 트리. 찾기 칸에 글자가 있으면 맞는 태그와 그 상위만 (모두 펼침) */
function renderTagTree() {
  const query = tagSearch.value.trim().toLowerCase().replace(/^#/, "");
  const direct = new Set(tags);
  const auto = new Set(tagTree.withAncestors(tags).filter((tag) => !direct.has(tag)));
  const known = new Set(tagTree.names());
  // 아직 저장 안 한 새 태그도 맨 위 단계에 보이게
  const fresh = tags.filter((tag) => !known.has(tag));
  let visible = /** @type {Set<string> | null} */ (null);
  if (query) {
    visible = new Set();
    for (const name of [...known, ...fresh]) {
      if (!name.toLowerCase().includes(query)) continue;
      visible.add(name);
      for (const ancestor of tagTree.ancestorsOf(name)) visible.add(ancestor);
    }
  }
  /** @param {string} name @returns {HTMLLIElement | null} */
  const node = (name) => {
    if (visible && !visible.has(name)) return null;
    const kids = known.has(name) ? tagTree.childrenOf(name) : [];
    const open = Boolean(query) || !collapsedTags.has(name);
    const isAuto = auto.has(name);
    const box = el("input", {
      type: "checkbox",
      checked: direct.has(name) || isAuto,
      disabled: isAuto,
      title: isAuto ? "하위 태그를 골라서 자동으로 붙어요" : undefined,
      onChange: (/** @type {Event} */ event) => {
        const checked = /** @type {HTMLInputElement} */ (event.target).checked;
        if (checked) void addTag(name);
        else removeTag(name);
      },
    });
    const row = el(
      "div",
      { class: `tag-pick-row${direct.has(name) ? " is-on" : ""}` },
      kids.length > 0
        ? el(
            "button",
            {
              type: "button",
              class: "tag-caret",
              "aria-expanded": String(open),
              "aria-label": `${name} ${open ? "접기" : "펴기"}`,
              onClick: () => {
                if (collapsedTags.has(name)) collapsedTags.delete(name);
                else collapsedTags.add(name);
                renderTagTree();
              },
            },
            open ? "▾" : "▸",
          )
        : el("span", { class: "tag-caret" }),
      el("label", { class: "tag-pick-label" }, box, ` #${name}`, el("span", { class: "count" }, known.has(name) ? String(tagTotals.get(name) ?? 0) : "새 태그"), isAuto ? el("span", { class: "tag-auto" }, "자동") : ""),
      el(
        "button",
        {
          type: "button",
          class: "tag-add-child",
          title: `#${name} 아래에 새 태그`,
          onClick: () => {
            addingUnder = addingUnder === name ? null : name;
            collapsedTags.delete(name);
            renderTagTree();
            /** @type {HTMLInputElement | null} */ (tagTreeList.querySelector(".tag-child-input"))?.focus();
          },
        },
        "+ 하위",
      ),
    );
    const children = kids.map(node).filter((child) => child !== null);
    if (addingUnder === name) children.unshift(childInputRow(name));
    return el("li", {}, row, open && children.length > 0 ? el("ul", {}, ...children) : "");
  };
  const roots = [...tagTree.childrenOf(null), ...fresh].map(node).filter((item) => item !== null);
  tagTreeList.replaceChildren(
    ...(roots.length > 0
      ? roots
      : [el("li", { class: "tag-pick-empty muted" }, query ? `"${tagSearch.value.trim()}" 태그가 없어요. Enter로 새로 만들어요` : "아직 태그가 없어요. 위 칸에 이름을 쓰고 Enter")]),
  );
}

/** [+ 하위] 줄: 이름을 쓰고 Enter = 부모 아래 새 태그 (상하관계는 바로 저장, 글에 붙는 건 [저장] 때) @param {string} parent */
function childInputRow(parent) {
  const input = el("input", {
    type: "text",
    class: "tag-child-input",
    placeholder: `#${parent} 아래 새 태그 이름 · Enter`,
    "aria-label": `#${parent} 아래 새 태그`,
    onKeydown: (/** @type {KeyboardEvent} */ event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        addingUnder = null;
        renderTagTree();
      } else if (event.key === "Enter") {
        event.preventDefault();
        const name = normalizeTag(/** @type {HTMLInputElement} */ (event.target).value);
        if (!name) return;
        addingUnder = null;
        void addTag(`${parent}/${name}`);
      }
    },
  });
  return el("li", { class: "tag-child" }, input);
}

/** 태그 빼기 @param {string} tag */
function removeTag(tag) {
  if (!tags.includes(tag)) return;
  tags = tags.filter((t) => t !== tag);
  onEdit("tags");
}

/**
 * 태그의 상위 태그 바꾸기 (블로그 전체, 바로 저장). 실패하면 이유 글자, 성공하면 null
 * @param {string} tag @param {string | null} parent
 */
async function changeParent(tag, parent) {
  try {
    useTagNodes(await setTagParent(tag, parent, sideOfKind(kind)));
    renderTags();
    return null;
  } catch (error) {
    return error instanceof ApiError ? error.message : "상위 태그를 바꾸지 못했어요";
  }
}

// ── 미리보기 (B + D) ─────────────────────────────────

let blockPreview = createBlockPreview(renderPreview);
/** 입력이 이만큼 멈추면 전체를 한 번 렌더링 (블록 방식의 차이를 바로잡음) */
const FULL_RENDER_DELAY = 1500;
let fullRenderTimer = 0;
let previewFrame = 0;

const isPreviewOpen = () => editor.dataset.preview === "open";

const follow = bindPreviewFollow({
  textarea: inputs.body,
  pane: previewPane,
  preview,
  // 곧 다시 그릴 거면 그린 뒤에 따라간다 (지금 화면의 줄 번호는 옛것)
  isReady: () => isPreviewOpen() && previewFrame === 0,
});

/**
 * 입력 중: 화면을 그리기 직전에 한 번만 바뀐 블록을 렌더링하고, 멈추면 전체 렌더링 예약.
 * 미리보기가 닫혀 있으면 렌더링하지 않는다 (열 때 전체 렌더링)
 */
function schedulePreview() {
  follow.start();
  if (!isPreviewOpen()) return;
  if (!previewFrame) {
    previewFrame = requestAnimationFrame(() => {
      previewFrame = 0;
      // 블록마다 첫 줄 번호(div)를 달아서 고친 줄을 찾는다. div는 여백이 없어 보이는 모양은 그대로
      // 내용은 렌더러가 HTML을 막고 안전하게 만든 결과
      const { parts, starts } = blockPreview(inputs.body.value);
      preview.innerHTML = parts.map((html, index) => `<div data-start="${starts[index]}">${html}</div>`).join("");
      follow.update();
    });
  }
  clearTimeout(fullRenderTimer);
  fullRenderTimer = window.setTimeout(renderPreviewNow, FULL_RENDER_DELAY);
}

/** 전체 렌더링 (= 빌드 결과와 같음). 커서 줄을 따라가는 중이면 다시 맞추고, 아니면 스크롤 위치는 그대로 */
function renderPreviewNow() {
  cancelAnimationFrame(previewFrame);
  previewFrame = 0;
  clearTimeout(fullRenderTimer);
  if (!isPreviewOpen()) return;
  preview.innerHTML = renderPreview(inputs.body.value);
  follow.update();
  // 코드 블록이 있으면 색칠기를 (한 번만) 불러와서 다시 그림. 블록 기억도 새로 (기억해 둔 블록은 색이 없으므로)
  const redraw = () => {
    blockPreview = createBlockPreview(renderPreview);
    renderPreviewNow();
  };
  loadHighlighterFor(inputs.body.value, redraw);
  loadMathFor(inputs.body.value, redraw); // 수식도 같은 방식 (설계 13-8)
  loadEmbedsFor(inputs.body.value, redraw); // 임베드 카드 정보 (설계 13-9)
}

// ── 미리보기 사이드바 열고 닫기 ──────────────────────────
// 넓은 화면: 처음엔 열림(나란히), 열고 닫은 상태를 기억. 좁은 화면: 처음엔 닫힘, 열면 쓰기 칸 위를 덮음

const narrowScreen = matchMedia("(max-width: 899px)");
const PREVIEW_PREF_KEY = "admin-preview-wide";

/** 넓은 화면에서 마지막으로 고른 상태 (저장이 막힌 브라우저면 열림) */
function widePreference() {
  try {
    return localStorage.getItem(PREVIEW_PREF_KEY) !== "closed";
  } catch {
    return true;
  }
}

/** @param {boolean} open @param {{ remember?: boolean }} [options] remember: 사용자가 버튼으로 바꾼 것 */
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
  if (open) {
    renderPreviewNow(); // 닫혀 있는 동안 밀린 내용 반영
  }
}

const initialPreviewState = () => (narrowScreen.matches ? false : widePreference());

// ── 오류 ────────────────────────────────────────────

/** 입력 오류는 칸 아래에, 나머지는 위쪽 알림 줄에 @param {unknown} error */
function showError(error) {
  if (!(error instanceof ApiError)) {
    notify("요청을 처리하지 못했어요");
    return;
  }
  const fieldIssues = error.issues.filter((issue) => FIELDS.includes(/** @type {Field} */ (issue.field)));
  for (const issue of fieldIssues) {
    const target = document.querySelector(`[data-error-for="${issue.field}"]`);
    if (target) target.textContent = target.textContent ? `${target.textContent} · ${issue.message}` : issue.message;
  }
  // 대표 이미지·소개글·태그 오류는 팝업 안 칸 아래에 있으니 팝업을 열어 보여 줌
  if (fieldIssues.some((issue) => issue.field === "summary" || issue.field === "thumbnail" || issue.field === "tags") && !metaDialog.open) openMeta({ keepErrors: true });
  // 칸에 붙일 수 없는 오류, 또는 입력 오류가 아닌 것(상태 충돌·연결 실패 등)은 위쪽에
  if (fieldIssues.length === 0) notify(error.message);
  else notify("입력을 확인해 주세요");
}

/** @param {Field} [field] 생략하면 전부 */
function clearErrors(field) {
  const selector = field ? `[data-error-for="${field}"]` : "[data-error-for]";
  for (const target of document.querySelectorAll(selector)) target.textContent = "";
}

// ── 동작 ────────────────────────────────────────────

/**
 * 요청 하나를 잠금 상태로 실행. 성공하면 true
 * @param {() => Promise<void>} task
 */
async function run(task) {
  if (busy) return false;
  busy = true;
  refresh();
  clearErrors();
  try {
    await task();
    return true;
  } catch (error) {
    showError(error);
    return false;
  } finally {
    busy = false;
    refresh();
  }
}

/** @param {unknown} error */
const isStale = (error) => error instanceof ApiError && error.code === "stale";

/**
 * 다른 곳에서 먼저 저장했을 때: 서버의 글을 다시 읽고 칸마다 비교해서 편집기에 합친다. 저장은 하지 않는다.
 * 같은 칸을 둘 다 고쳤으면 묻고, 고르지 않은 쪽은 임시 보관에 남긴다
 * @param {number} id
 * @returns {Promise<{ keep: boolean, asked: boolean, taken: Field[] }>} keep: 지금 글로 이어 가도 되는지, asked: 물어봤는지, taken: 서버에서 가져온 칸
 */
async function catchUp(id) {
  const { post, draft } = await postsApi.get(id);
  const source = draft ?? post;
  const theirs = toValues(source);
  const mine = currentValues();
  const { theirs: taken, both } = compareFields(FIELDS, sameField, { opened: saved, mine, theirs });
  let overwriteInputs = false;
  if (both.length > 0) {
    const choice = await askStale({
      fields: fieldNames(both),
      savedAt: source.updatedAt,
      theirLength: charCount(theirs.body),
      myLength: charCount(mine.body),
      href: `/posts/edit/${id}`,
    });
    if (choice === null) {
      clearNotice(); // 앞서 뜬 "저장했어요"가 남아 있으면 저장된 줄 알 수 있어서
      return { keep: false, asked: true, taken: [] };
    }
    // 고르지 않은 쪽을 남기지 못하면 덮지 않는다 (알림은 stash가)
    if (!unsaved.stash(choice === "mine" ? { values: theirs } : {})) return { keep: false, asked: true, taken: [] };
    overwriteInputs = choice === "theirs";
  }
  kind = asKind(post.kind);
  setFromServer(post, draft, { overwriteInputs, only: taken });
  useTagNodes(allTagNodes);
  renderKind();
  renderTags();
  renderPreviewNow();
  if (!overwriteInputs) return { keep: true, asked: both.length > 0, taken };
  void unsaved.offer();
  notify("저장된 글을 열었어요. 쓰던 글은 위 줄에서 다시 열 수 있어요", "info");
  return { keep: false, asked: true, taken: [] };
}

/** 공개·반영·버리기가 stale이면: 바뀐 내용을 보여 주기만 하고 멈춘다 (못 본 내용을 공개하거나 지우지 않게) @param {number} id @param {() => Promise<void>} task */
async function runFresh(id, task) {
  await run(async () => {
    try {
      await task();
    } catch (error) {
      if (!isStale(error)) throw error;
      const { keep, asked, taken } = await catchUp(id);
      if (keep && asked) notify("쓰던 글을 그대로 뒀어요. 저장한 뒤 다시 눌러 주세요", "info");
      else if (keep) notify(`다른 곳에서 바뀐 ${taken.length > 0 ? `내용을 불러왔어요 (${fieldNames(taken)})` : "상태를 불러왔어요"}. 확인한 뒤 다시 눌러 주세요`, "info");
    }
  });
}

/**
 * 저장. 새 글이면 만들고, 아니면 바뀐 칸만 보낸다. 성공하면(또는 바꿀 게 없으면) true
 * 다른 곳에서 먼저 저장했으면 합친 뒤 한 번 더 보낸다. 이어서 할 동작이 있을 때(quiet) 가져온 칸이 있으면 false로 멈춘다
 * @param {{ quiet?: boolean }} [options] quiet: 이어서 다른 동작을 할 때 "저장했어요" 알림 생략
 */
async function save({ quiet = false } = {}) {
  if (!(await waitForUploads())) return false;
  if (postId !== null && !isDirty()) return true;
  const isNew = postId === null;
  /** 다른 곳에서 가져온 칸 */
  let taken = /** @type {Field[]} */ ([]);
  let stopped = false;

  const ok = await run(async () => {
    if (postId === null) {
      const sent = currentValues();
      /** @type {Partial<import("./api.js").NewPostInput>} */
      const input = { ...sent, kind, summary: sent.summary || null, thumbnail: sent.thumbnail || null };
      const post = await postsApi.create(input);
      postId = post.id;
      // 새로고침해도 이 글이 열리게. 뒤로 가기 기록은 남기지 않는다 (/posts/new로 돌아가 같은 글을 또 만들지 않게)
      history.replaceState(null, "", `/posts/edit/${post.id}`);
      setFromServer(post, null, { overwriteInputs: false, sent });
    } else {
      try {
        await sendChanges(postId);
      } catch (error) {
        if (!isStale(error)) throw error;
        const result = await catchUp(postId);
        stopped = !result.keep;
        if (stopped) return;
        taken = result.taken;
        // 합쳐 보니 서버와 같으면 보낼 것이 없음 (저장은 됐는데 응답만 끊긴 경우 등)
        if (isDirty()) await sendChanges(postId);
        void unsaved.offer();
      }
    }
    if (taken.length > 0) notify(`다른 곳에서 바꾼 ${fieldNames(taken)}도 함께 저장했어요${quiet ? ". 확인한 뒤 다시 눌러 주세요" : ""}`, "info");
    else if (!quiet) notify("저장했어요", "info");
  });
  if (!ok || stopped || (quiet && taken.length > 0)) return false;
  if (!isNew || postId === null) return true;
  // 새 글에서 골라 둔 시리즈. 못 넣었으면 알리고, 이어서 공개하는 것도 멈춤
  const problem = await seriesBox.attach(postId);
  if (problem) notify(`글은 저장했지만 시리즈에 넣지 못했어요. 글 정보에서 다시 골라 주세요: ${problem}`);
  return problem === null;
}

/** 바뀐 칸만 보내기 @param {number} id */
async function sendChanges(id) {
  const sent = currentValues();
  /** @type {PostPatch} */
  const patch = {};
  for (const field of changedFields()) {
    if (field === "tags") patch.tags = sent.tags;
    else if (field === "summary" || field === "thumbnail") patch[field] = sent[field] || null;
    else patch[field] = sent[field];
  }
  const result = await postsApi.save(id, patch, savedAt);
  if (result.savedTo === "post") setFromServer(result.post, null, { overwriteInputs: false, sent });
  else if (publishedPost) setFromServer(publishedPost, result.draft, { overwriteInputs: false, sent });
}

/** 공개하기: 저장 안 한 변경이 있으면 먼저 저장 */
async function publish() {
  if (!(await save({ quiet: true })) || postId === null) return;
  const id = postId;
  await runFresh(id, async () => {
    const post = await postsApi.publish(id, savedAt);
    setFromServer(post, null, { overwriteInputs: false, sent: saved });
    notify("공개했어요. 배포하면 공개 사이트에 나가요", "info");
  });
}

/** 수정본 반영: 저장 안 한 변경이 있으면 먼저 저장(→ 작업본) 후 반영 */
async function applyEdits() {
  if (!(await save({ quiet: true })) || postId === null) return;
  const id = postId;
  await runFresh(id, async () => {
    const post = await postsApi.applyEdits(id, savedAt);
    setFromServer(post, null, { overwriteInputs: false, sent: saved });
    notify("수정본을 반영했어요", "info");
  });
}

async function unpublish() {
  if (postId === null) return;
  const id = postId;
  await run(async () => {
    const post = await postsApi.unpublish(id);
    // 공개본 = 편집 중인 내용이라 저장된 값은 그대로. 저장 안 한 변경도 그대로 둔다 (sent: saved)
    setFromServer(post, null, { overwriteInputs: false, sent: saved });
    notify("비공개(초안)로 바꿨어요", "info");
  });
}

/** 수정본 버리기: 작업본을 지우고 편집기를 공개본 내용으로 되돌린다 (저장 안 한 변경도 버려짐). 확인은 부르는 쪽(팝업)에서 */
async function discardEdits() {
  if (postId === null || !publishedPost) return;
  const id = postId;
  const post = publishedPost;
  await runFresh(id, async () => {
    await postsApi.discardEdits(id, savedAt);
    setFromServer(post, null, { overwriteInputs: true });
    renderPreviewNow();
    notify("수정본을 버렸어요", "info");
  });
}

async function moveToTrash() {
  if (postId === null) return;
  const id = postId;
  const ok = await run(() => postsApi.trash(id).then(() => {}));
  if (!ok) return;
  leaving = true;
  unsaved.forget();
  flash("휴지통으로 옮겼어요");
  location.assign("/");
}

// ── 이벤트 ──────────────────────────────────────────

/** 칸을 고쳤을 때 공통 처리 @param {Field} field */
function onEdit(field) {
  clearErrors(field);
  if (field === "tags") renderTags();
  if (field === "body") schedulePreview();
  refresh();
}

inputs.title.addEventListener("input", () => onEdit("title"));
inputs.body.addEventListener("input", () => onEdit("body"));
inputs.summary.addEventListener("input", () => onEdit("summary"));
inputs.thumbnail.addEventListener("input", () => {
  onEdit("thumbnail");
  renderThumb();
});

/**
 * 태그 하나 완성. `개발/프론트엔드/react`처럼 쓰면 react를 붙이면서 상하관계도 정함 (설계 14, 블로그 전체에 바로 저장)
 * @param {string} text
 */
async function addTag(text) {
  const path = text.split("/").map(normalizeTag).filter(Boolean);
  const tag = path[path.length - 1];
  if (!tag) return;
  // 설계 28: 다른 쪽 태그는 붙일 수 없음 (서버 문구와 같게)
  const side = sideOfKind(kind);
  const foreign = path.find((name) => (tagSides.get(name) ?? side) !== side);
  if (foreign) {
    notify(`‘${foreign}’은(는) ${SIDE_LABELS[tagSides.get(foreign) ?? "tech"]} 태그예요 — ${KIND_LABELS[kind]}에는 ${SIDE_LABELS[side]} 태그만 붙여요`);
    renderTags();
    return;
  }
  for (let i = 1; i < path.length; i++) {
    const problem = await changeParent(/** @type {string} */ (path[i]), /** @type {string} */ (path[i - 1]));
    if (problem) {
      notify(`상하관계를 정하지 못했어요: ${problem}`);
      break;
    }
  }
  if (!tags.includes(tag)) {
    if (limits && tags.length >= limits.tagCount) {
      const target = document.querySelector('[data-error-for="tags"]');
      if (target) target.textContent = `태그는 ${limits.tagCount}개까지예요`;
      renderTags();
      return;
    }
    tags = [...tags, tag];
    onEdit("tags");
  } else {
    renderTags();
  }
}

// 이미지 올리기: 붙여넣기·끌어놓기·[이미지] 버튼 → 본문에 ![…](/images/…) (image-upload.js)
bindIndent(inputs.body); // Tab 들여쓰기 (설계 13-11)
bindShortcuts(inputs.body); // Ctrl+B·I·E·K… (설계 13-12)
bindImageUpload({
  textarea: inputs.body,
  button: /** @type {HTMLButtonElement} */ ($("image-button")),
  fileInput: /** @type {HTMLInputElement} */ ($("image-file")),
});

bindCodeCopy(preview);
previewToggle.addEventListener("click", () => setPreviewOpen(!isPreviewOpen(), { remember: true }));
// 창 크기가 넓은↔좁은 경계를 넘으면 그 크기의 처음 상태로
narrowScreen.addEventListener("change", () => setPreviewOpen(initialPreviewState()));
// 좁은 화면에서 덮고 있는 미리보기는 Esc로 닫기
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && narrowScreen.matches && isPreviewOpen() && !document.querySelector("dialog[open]")) setPreviewOpen(false);
});

buttons.save.addEventListener("click", () => void save());
buttons.publish.addEventListener("click", () => void publish());
buttons.apply.addEventListener("click", () => void applyEdits());
buttons.unpublish.addEventListener("click", () => void unpublish());
// 수정본 버리기는 되돌릴 수 없어서 가운데 팝업으로 확인 (휴지통은 되살릴 수 있어서 두 번 누르기)
buttons.discard.addEventListener("click", async () => {
  const ok = await confirmDialog({
    title: "수정본을 버릴까요?",
    message: "반영하지 않은 수정본이 지워지고, 편집기가 공개된 내용으로 돌아가요. 되돌릴 수 없어요.",
    confirmLabel: "버리기",
  });
  if (ok) await discardEdits();
});
confirmTwice(buttons.trash, "휴지통으로? (한 번 더)", moveToTrash);

// Ctrl+S (맥은 Cmd+S) = 저장. 브라우저의 "페이지 저장"은 막는다
window.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    if (!buttons.save.disabled) void save();
  }
});

// 저장 안 한 변경이 있으면 떠날 때 브라우저가 확인 창을 띄운다
window.addEventListener("beforeunload", (event) => {
  if (leaving || !limits || !isDirty()) return;
  event.preventDefault();
  event.returnValue = ""; // 옛 브라우저용
});

// ── 글 정보 팝업 (설계 16-12) ───────────────────────────

/** 팝업을 열 때의 값 ([취소]·Esc면 이 값으로 되돌림) */
let metaSnapshot = /** @type {{ summary: string, thumbnail: string, tags: string[], kind: Kind, series: number | null } | null} */ (null);
/** 팝업을 연 한 번. 취소한 뒤에 끝난 업로드는 버린다 */
let metaSession = { cancelled: false };

/** @param {{ keepErrors?: boolean }} [options] */
function openMeta(options = {}) {
  if (metaDialog.open) return;
  metaSnapshot = { summary: inputs.summary.value, thumbnail: inputs.thumbnail.value, tags: [...tags], kind, series: seriesBox.getPending() };
  metaSession = { cancelled: false };
  if (!options.keepErrors) {
    for (const field of /** @type {const} */ (["summary", "thumbnail", "tags"])) clearErrors(field);
  }
  tagSearch.value = "";
  addingUnder = null;
  renderThumb();
  renderTags();
  renderKind();
  metaDialog.showModal();
  void seriesBox.open();
  inputs.summary.focus();
}

/** [취소]·Esc·× : 팝업에서 고친 것을 버림 */
function cancelMeta() {
  metaSession.cancelled = true;
  if (metaSnapshot) {
    inputs.summary.value = metaSnapshot.summary;
    inputs.thumbnail.value = metaSnapshot.thumbnail;
    tags = metaSnapshot.tags;
    // 새 글의 종류·시리즈는 화면에만 있어서 같이 되돌림 (있는 글은 고를 때 이미 서버에 저장)
    if (postId === null) {
      kind = metaSnapshot.kind;
      seriesBox.setPending(metaSnapshot.series);
      useTagNodes(allTagNodes);
    }
    metaSnapshot = null;
    renderThumb();
    renderTags();
    refresh();
  }
  metaDialog.close();
}

/** [적용]: 값은 이미 편집 화면에 들어가 있으므로 닫기만 */
function applyMeta() {
  metaSnapshot = null;
  metaDialog.close();
  $("meta-button").focus();
}

/** 대표 이미지 미리보기 칸 */
function renderThumb() {
  const value = inputs.thumbnail.value.trim();
  const box = $("thumb-preview");
  box.replaceChildren(value ? el("img", { src: value, alt: "" }) : el("span", { class: "muted" }, "기본 이미지"));
}

/** 본문에 쓴 /images/… (대표 이미지로 고를 후보) */
function bodyImages() {
  return findImageNames(inputs.body.value).map((name) => `${IMAGE_PATH_PREFIX}${name}`);
}

function toggleThumbChoices() {
  const list = $("thumb-choices");
  const button = $("thumb-pick");
  if (!list.hidden) {
    list.hidden = true;
    button.setAttribute("aria-expanded", "false");
    return;
  }
  const images = bodyImages();
  list.replaceChildren(
    ...(images.length > 0
      ? images.map((src) =>
          el(
            "li",
            {},
            el(
              "button",
              {
                type: "button",
                class: `thumb-choice${src === inputs.thumbnail.value.trim() ? " is-on" : ""}`,
                title: src,
                onClick: () => {
                  inputs.thumbnail.value = src;
                  onEdit("thumbnail");
                  renderThumb();
                  list.hidden = true;
                  button.setAttribute("aria-expanded", "false");
                },
              },
              el("img", { src, alt: "" }),
            ),
          ),
        )
      : [el("li", { class: "muted" }, "본문에 올린 이미지가 없어요")]),
  );
  list.hidden = false;
  button.setAttribute("aria-expanded", "true");
}

$("meta-button").addEventListener("click", () => openMeta());
$("meta-close").addEventListener("click", cancelMeta);
$("meta-cancel").addEventListener("click", cancelMeta);
$("meta-apply").addEventListener("click", applyMeta);
// Esc: 브라우저가 닫기 전에 되돌리기
metaDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  cancelMeta();
});
// 팝업 바깥(어두운 곳)을 누르면 취소
metaDialog.addEventListener("click", (event) => {
  if (event.target === metaDialog) cancelMeta();
});
$("thumb-pick").addEventListener("click", toggleThumbChoices);
$("thumb-clear").addEventListener("click", () => {
  inputs.thumbnail.value = "";
  onEdit("thumbnail");
  renderThumb();
});
const thumbFile = /** @type {HTMLInputElement} */ ($("thumb-file"));
const thumbUpload = /** @type {HTMLButtonElement} */ ($("thumb-upload"));
thumbUpload.addEventListener("click", () => thumbFile.click());
thumbFile.addEventListener("change", async () => {
  const file = thumbFile.files?.[0];
  thumbFile.value = "";
  if (!file) return;
  thumbUpload.disabled = true;
  thumbUpload.textContent = "올리는 중…";
  const session = metaSession;
  try {
    const url = await uploadImageFile(file);
    if (session.cancelled) return;
    inputs.thumbnail.value = url;
    onEdit("thumbnail");
    renderThumb();
  } catch (error) {
    notify(`이미지를 올리지 못했어요${error instanceof Error && error.message ? `: ${error.message}` : ""}`);
  } finally {
    thumbUpload.disabled = false;
    thumbUpload.textContent = "이미지 올리기";
  }
});
// 태그 찾기: 글자마다 트리 거르기, Enter = 있는 태그면 고르기, 없으면 새 태그 (a/b처럼 쓰면 상하관계도)
tagSearch.addEventListener("input", () => renderTagTree());
tagSearch.addEventListener("keydown", (event) => {
  if (event.isComposing || event.key !== "Enter") return;
  event.preventDefault();
  const text = tagSearch.value.trim().replace(/^#/, "");
  if (!text) return;
  tagSearch.value = "";
  void addTag(text);
});

// 종류 고르기 (설계 17)
for (const radio of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('input[name="kind"]'))) {
  radio.addEventListener("change", () => void chooseKind(asKind(radio.value)));
}

// 콜아웃 도움말 (설계 16-18)
bindCalloutHelp("ko");

clearNotice();
void load();
