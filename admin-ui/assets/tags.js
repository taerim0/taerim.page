// @ts-check
/**
 * 태그 화면 (/tags)
 * - 태그 칩 모음: #이름 + 글 개수 (휴지통 글은 세지 않음). 누르면 그 태그로 거른 글 목록(/?tag=…)
 * - 정렬(이름순 ↔ 글 많은 순)과 찾기는 화면에서만 한다. 태그 목록은 처음에 한 번만 받아 온다
 * - 정렬·찾기 조건은 주소(?sort=count&q=…)에 담아 새로고침해도 그대로. 칠 때마다 기록이 쌓이지 않게 replaceState
 * - 상하관계 (설계 14): 이름순·찾기 없음이면 트리(깊이만큼 들여쓰기), 개수는 하위 태그 글까지(total).
 *   상하관계 바꾸기는 글 편집 화면의 태그 칩에서
 * - 설계 28 (시안 3-A): Tech | Life 두 열 (좁은 화면은 위아래). 찾기·정렬은 두 열 모두에.
 *   어디에도 안 쓰인 태그도 흐리게 보이고, 그중 부모·자식이 없는 태그(movable)엔 [Life로 →]·[← Tech로] — 확인 없이 바로
 */
import { ApiError, listTags, setTagSide } from "./api.js";
import { normalizeTag } from "./lib.js";
import { el, notify } from "./ui.js";

/** @typedef {import("./api.js").TagNode} TagCount */
/** @typedef {{ sort: "name" | "count", query: string }} TagsState */

const clouds = {
  tech: /** @type {HTMLElement} */ (document.getElementById("tag-cloud-tech")),
  life: /** @type {HTMLElement} */ (document.getElementById("tag-cloud-life")),
};
const summary = /** @type {HTMLElement} */ (document.getElementById("summary"));
const search = /** @type {HTMLInputElement} */ (document.getElementById("tag-search"));

/** 서버에서 받은 태그 (트리 순, 안 쓰인 것도 — 쪽 옮기기 때문에, 설계 28) */
let allTags = /** @type {TagCount[]} */ ([]);

/** 태그 → 부모 (깊이 계산용) */
let parents = /** @type {Map<string, string | null>} */ (new Map());

/** 트리 깊이 (맨 위 = 0) @param {TagCount} tag */
function depthOf(tag) {
  let depth = 0;
  const seen = new Set([tag.name]);
  for (let parent = tag.parent; parent && !seen.has(parent); parent = parents.get(parent) ?? null) {
    seen.add(parent);
    depth++;
  }
  return depth;
}

/** @returns {TagsState} */
function readState() {
  const params = new URLSearchParams(location.search);
  return { sort: params.get("sort") === "count" ? "count" : "name", query: params.get("q") ?? "" };
}

/** @param {TagsState} state */
function writeState(state) {
  const params = new URLSearchParams();
  if (state.sort === "count") params.set("sort", "count");
  if (state.query) params.set("q", state.query);
  const text = params.toString();
  history.replaceState(null, "", text ? `?${text}` : location.pathname);
}

/**
 * 찾기: 태그 정리 규칙(소문자, 띄어쓰기 → -)을 그대로 적용해서 비교 → "Dev Log"로 찾아도 dev-log가 나옴
 * @param {TagCount[]} tags @param {string} query
 */
function filterTags(tags, query) {
  const needle = normalizeTag(query);
  return needle ? tags.filter((tag) => tag.name.includes(needle)) : tags;
}

/**
 * 글 많은 순: 개수가 같으면 이름순 그대로 (sort는 순서를 유지하므로 서버의 이름순이 남는다)
 * @param {TagCount[]} tags @param {TagsState["sort"]} sort
 */
function sortTags(tags, sort) {
  return sort === "count" ? [...tags].sort((a, b) => b.total - a.total) : tags;
}

function render() {
  const state = readState();
  for (const tab of document.querySelectorAll("[data-sort]")) {
    tab.setAttribute("aria-selected", String(/** @type {HTMLElement} */ (tab).dataset.sort === state.sort));
  }

  const shown = sortTags(filterTags(allTags, state.query), state.sort);
  /** 글 목록을 그 태그로 거른 주소 (Life 태그는 Life 탭) @param {TagCount} tag */
  const listHref = (tag) => `/?${tag.side === "life" ? "side=life&" : ""}q=${encodeURIComponent(`#${tag.name}`)}`;
  const chip = (/** @type {TagCount} */ tag) => {
    const link = el(
      "a",
      { class: `tag-chip${tag.total === 0 ? " unused" : ""}`, href: listHref(tag), title: tag.total === 0 ? `#${tag.name} — 글에 안 쓰임` : `#${tag.name} 글 보기 (하위 태그 글 포함)` },
      `#${tag.name}`,
      el("span", { class: "tag-count" }, tag.total),
    );
    if (!tag.movable) return link;
    const to = tag.side === "tech" ? "life" : "tech";
    const move = el(
      "button",
      { type: "button", class: "tag-move", title: "어디에도 안 쓰인 태그라 옮길 수 있어요", onClick: () => void moveTag(tag.name, to) },
      to === "life" ? "Life로 →" : "← Tech로",
    );
    return el("span", { class: "tag-chip-wrap" }, link, move);
  };
  // 이름순이고 찾는 글자가 없으면 트리로 (서버가 트리 순으로 줌 → 깊이만큼 들여쓰기)
  const asTree = state.sort === "name" && !state.query;
  for (const side of /** @type {const} */ (["tech", "life"])) {
    const mine = shown.filter((tag) => tag.side === side);
    const cloud = clouds[side];
    cloud.className = asTree ? "tag-tree" : "tag-cloud";
    cloud.replaceChildren(
      ...(mine.length > 0
        ? mine.map((tag) => (asTree ? el("div", { style: `padding-left:${depthOf(tag) * 1.5}em` }, chip(tag)) : chip(tag)))
        : [el("p", { class: "muted" }, state.query ? "맞는 태그가 없어요" : side === "life" ? "아직 Life 태그가 없어요. 여행 글에 태그를 붙이면 생겨요." : "아직 태그가 없어요")]),
    );
    const count = document.querySelector(`[data-side-count="${side}"]`);
    if (count) count.textContent = String(allTags.filter((tag) => tag.side === side).length);
  }

  summary.textContent =
    allTags.length === 0
      ? "아직 태그가 없어요. 글을 편집할 때 태그를 붙이면 여기에 모여요."
      : shown.length === 0
        ? `‘${state.query}’가 들어간 태그가 없어요.`
        : shown.length === allTags.length
          ? `태그 ${allTags.length}개`
          : `태그 ${allTags.length}개 중 ${shown.length}개`;
}

async function load() {
  try {
    const nodes = await listTags();
    parents = new Map(nodes.map((node) => [node.name, node.parent]));
    allTags = nodes;
  } catch (error) {
    summary.textContent = "";
    notify(error instanceof ApiError ? error.message : "태그를 불러오지 못했어요");
    return;
  }
  render();
}

/** 쪽 옮기기 (설계 28-3): 바로 바꾸고 다시 그림 @param {string} name @param {"tech" | "life"} side */
async function moveTag(name, side) {
  try {
    const nodes = await setTagSide(name, side);
    parents = new Map(nodes.map((node) => [node.name, node.parent]));
    allTags = nodes;
    render();
    notify(`#${name}을(를) ${side === "life" ? "Life" : "Tech"}로 옮겼어요`, "info");
  } catch (error) {
    notify(error instanceof ApiError ? error.message : "태그를 옮기지 못했어요");
  }
}

// ── 이벤트 ──────────────────────────────────────────

for (const tab of document.querySelectorAll("[data-sort]")) {
  tab.addEventListener("click", () => {
    writeState({ ...readState(), sort: /** @type {HTMLElement} */ (tab).dataset.sort === "count" ? "count" : "name" });
    render();
  });
}

search.value = readState().query;
search.addEventListener("input", () => {
  writeState({ ...readState(), query: search.value.trim() });
  render();
});

void load();
