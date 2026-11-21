// @ts-check
/**
 * 공개 /projects 카드 미리보기 (설계 22, 23) — 프로젝트 목록 상세 카드와 프로젝트 편집 미리보기가 같이 씀
 * - 모양은 공개 site.css .project-card를 옮겨 적은 admin.css .pj-card (공개 쪽 바뀌면 같이)
 * - 태그 줄은 공개 사이트처럼 두 줄까지, 넘치면 "… +n" (이름은 title)
 */
import { el } from "./ui.js";

/** @typedef {import("./api.js").ProjectInput} ProjectInput */
/** @typedef {ProjectInput["status"]} Status */

export const STATUS_NAMES = /** @type {Record<Status, string>} */ ({ active: "진행 중", done: "끝남", paused: "쉬는 중" });
/** 공개 사이트 기본 그림과 같은 그림 (site-static/assets/default-thumbnail.svg 복사본) */
export const DEFAULT_THUMBNAIL = "/assets/default-thumbnail.svg";
const SVG = "http://www.w3.org/2000/svg";
/** 공개 카드 링크 아이콘 (src/site/templates.ts GITHUB_ICON·SITE_ICON과 같은 선) */
const ICON_PATHS = {
  github: "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
  site: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
};

/** 공개 사이트와 같은 기간 글자 (src/site/i18n.ts projectPeriod) @param {string} start @param {string | null} end */
export function period(start, end) {
  const dot = (/** @type {string} */ month) => month.replace("-", ".");
  if (!start) return "";
  if (!end) return `${dot(start)} ~`;
  return start.slice(0, 4) === end.slice(0, 4) ? `${dot(start)} ~ ${end.slice(5)}` : `${dot(start)} ~ ${dot(end)}`;
}

/** 공개 사이트에서 쓸 수 있는 그림 주소인지 @param {string | null | undefined} value */
export const isImageUrl = (value) => Boolean(value && (value.startsWith("/images/") || value.startsWith("https://")));

/**
 * 카드를 누르면 갈 곳 (공개 카드와 같은 규칙: 본문 있으면 상세 → 사이트 → GitHub)
 * @param {{ id?: number | null, body: string, siteUrl: string | null, repoUrl: string | null }} project
 */
export function cardTarget(project) {
  if (project.body.trim() !== "") return project.id ? `상세 페이지 /projects/${project.id}` : "상세 페이지 (저장하면 주소가 생겨요)";
  if (project.siteUrl) return `사이트 ${project.siteUrl}`;
  if (project.repoUrl) return `GitHub ${project.repoUrl}`;
  return "링크 없음 — 이름만 보여요";
}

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

/**
 * 카드 요소 만들기 (화면에 붙인 뒤 clampCardTags로 태그 줄을 줄임)
 * @param {Pick<ProjectInput, "title" | "summary" | "thumbnail" | "startedOn" | "endedOn" | "status" | "repoUrl" | "siteUrl" | "tags" | "visible">} project
 */
export function projectCard(project) {
  const src = isImageUrl(project.thumbnail) ? /** @type {string} */ (project.thumbnail) : DEFAULT_THUMBNAIL;
  return el(
    "article",
    { class: `pj-card${project.visible ? "" : " is-hidden"}` },
    el("div", { class: "pj-card-image" }, el("img", { src, alt: "" })),
    el(
      "div",
      { class: "pj-card-text" },
      el("h3", { class: "pj-card-title" }, project.title.trim() || "(이름)"),
      project.summary ? el("p", { class: "pj-card-summary" }, project.summary) : "",
      el(
        "div",
        { class: "pj-card-meta" },
        el("span", { class: `pj-card-status is-${project.status}` }, STATUS_NAMES[project.status]),
        el("span", {}, period(project.startedOn, project.endedOn)),
        el("span", { class: "pj-card-links" }, project.repoUrl ? linkIcon("github", "GitHub") : "", project.siteUrl ? linkIcon("site", "사이트") : ""),
      ),
      project.tags.length > 0 ? el("p", { class: "pj-card-tags" }, ...project.tags.map((tag) => el("span", { class: "pj-card-tag" }, `#${tag}`))) : "",
    ),
  );
}

/** 화면에 붙은 카드의 태그 줄을 두 줄로 줄임 @param {HTMLElement} card */
export function clampCardTags(card) {
  const line = /** @type {HTMLElement | null} */ (card.querySelector(".pj-card-tags"));
  if (line) clampTags(line, 2);
}

/**
 * 공개 사이트 태그 줄 줄이기와 같게: lines줄을 넘는 태그는 숨기고 끝에 "… +n" (이름은 title)
 * @param {HTMLElement} line @param {number} lines
 */
export function clampTags(line, lines) {
  line.querySelector(".is-more")?.remove();
  const items = /** @type {HTMLElement[]} */ ([...line.children]);
  for (const item of items) item.hidden = false;
  if (items.length === 0 || line.offsetParent === null) return;
  const tops = [...new Set(items.map((item) => item.offsetTop))];
  const limit = tops[Math.min(lines, tops.length) - 1] ?? 0;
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
    /** @type {HTMLElement} */ (shown.pop()).hidden = true;
  }
}
