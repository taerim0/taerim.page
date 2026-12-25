/**
 * 공개 사이트(taerim.page) 페이지 틀. 빌드가 이 함수들로 정적 HTML을 만든다.
 *
 * - Hono `html` 태그 템플릿: ${…}로 넣는 값은 자동으로 이스케이프된다 (제목에 <b>가 있어도 글자로)
 * - 본문만 `raw(…)`: 렌더러가 HTML을 막고 안전하게 만든 결과이기 때문
 * - 모든 페이지의 방문자 스크립트는 하나: 언어 기억(설계 12-11)·코드 복사(설계 13-6)·테마·태그 검색·메뉴·접기·움직임 등 — client/main.ts (빌드가 압축해 넘겨줌, 설계 31)
 *   검색·댓글은 그 페이지에만 붙는 다른 스크립트
 * - 요소에 id를 쓰지 않고 class만 쓴다 → 본문 제목 id(#설치-하기 등)와 겹치지 않게
 * - 언어(locale): 화면 글자는 i18n.ts 사전에서, 주소는 localizedPath로. 생략하면 한국어
 * - 꾸미기는 나중(UI/UX 단계). 지금은 구조와 의미만
 */
import type { GiscusConfig } from "./comments.ts";
import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";
import type { TocItem } from "../markdown/index.ts";
import type { SiteSettings } from "../settings/settings.ts";
import { DEFAULT_AVATAR } from "../settings/settings.ts";
import type { TagTree } from "../posts/tag-tree.ts";
import { isLifeKind, kindOf, LIFE_KINDS } from "../posts/types.ts";
import type { LifeKind, Post, TagCount } from "../posts/types.ts";
import type { ArchiveActivity, ArchiveYear } from "./archive.ts";
import type { SiteStats } from "./stats.ts";
import type { Project } from "../projects/projects.ts";
import { formatDate, formatDay, LOCALES, localizedPath, MESSAGES, SOURCE_LOCALE } from "./i18n.ts";
import type { Locale } from "./i18n.ts";
import type { TagScope } from "./paths.ts";
import type { ImageSize } from "./images.ts";
import type { SeriesView } from "./series.ts";
import { activityAnchor, ARCHIVE_PATH, DAILY_PATH, entryPath, NOTES_PATH, scopeOfKind, TRAVEL_PATH, pagePath, projectPath, PROJECTS_PATH, SCOPE_PATHS, scopedTagPath, POSTS_PATH, SEARCH_BODY_PATH, SEARCH_INDEX_PATH, SEARCH_PATH, STATS_PATH, tagPath, TAGS_PATH } from "./paths.ts";

/** 템플릿 결과 (값이 모두 동기라 실제로는 바로 문자열이 나오지만, 타입상 Promise일 수 있음 → 빌드에서 await) */
export type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

/** 사이트 공통 설정 */
export interface SiteConfig {
  /** 사이트 이름 (머리말·제목 뒤에 붙음) */
  name: string;
  /** 사이트 주소 (끝에 / 없이). 절대 주소가 필요한 곳(대표 이미지 공유, canonical)에 쓴다. 예) https://taerim.page */
  url: string;
  /** 짧은 소개 (홈의 description, 한국어) */
  description: string;
  /** 번역 언어별 소개. 없으면 한국어 소개 */
  descriptions?: Partial<Record<Locale, string>>;
  /** 대표 이미지가 없는 글에 쓸 기본 이미지 주소 (예: /assets/default-thumbnail.svg) */
  defaultThumbnail: string;
  /** 관리자 사이트 설정 (설계 15-3): 홈 소개 카드·바닥글. 없으면 바닥글은 RSS와 사이트 이름만 */
  profile?: SiteSettings;
  /** 반응·댓글 (설계 2-1). 없으면 글 페이지에 댓글 칸 없음 */
  giscus?: GiscusConfig;
  /** 방문자 스크립트 (설계 31): buildSite가 siteScript를 넣음. 없으면 스크립트 없는 페이지 */
  script?: string;
}

/**
 * 목록에 쓰는 글 정보 (본문 없음). 번역 언어 목록에서는 제목·요약이 번역본 것이고,
 * 번역이 없으면 한글 그대로 + untranslated
 */
export type PostCardData = Omit<Post, "body"> & { untranslated?: boolean };

/** 목록의 페이지 정보 */
export interface Pagination {
  page: number;
  totalPages: number;
  /** 목록 주소 (한국어 기준: "/posts" 또는 태그 주소). n페이지 주소는 pagePath(listPath, n), 언어는 템플릿이 붙임 */
  listPath: string;
}

// ── 공통 틀 ─────────────────────────────────────────

/** KaTeX CSS (빌드가 node_modules/katex/dist에서 복사, 글꼴은 같은 폴더의 fonts/) */
export const KATEX_CSS = "/assets/katex/katex.min.css";

/** 본문 HTML에 KaTeX 수식이 있는지 */
function hasMath(bodyHtml: string): boolean {
  return bodyHtml.includes('class="katex');
}

interface LayoutProps {
  site: SiteConfig;
  locale?: Locale;
  /** 페이지 제목 (없으면 사이트 이름만) */
  title?: string;
  description?: string;
  /** 이 페이지 주소 (한국어 기준). 언어 주소는 localizedPath로 */
  path: string;
  /** 공유할 때 보일 이미지 (없으면 기본 이미지) */
  image?: string | null;
  /** 공유 미리보기 종류 */
  type?: "website" | "article";
  /** 검색 엔진에 넣지 않을 페이지 (404, 미번역 글 등) */
  noindex?: boolean;
  /** 수식이 있는 페이지면 KaTeX CSS를 넣음 (설계 13-8, 수식 없는 페이지는 무게 그대로) */
  math?: boolean;
  /** 검색 엔진에 "같은 페이지의 다른 언어"로 알릴 언어들 (hreflang). 생략하면 모든 언어. 둘 미만이면 넣지 않음 */
  alternates?: readonly Locale[];
  /** 언어별 주소가 따로 없는 페이지 (404): 기억한 언어로 옮기지 않고, 언어 메뉴는 그 언어 홈으로 */
  singleLanguage?: boolean;
  /** <body> class (홈 page-home, 글 page-post, 목록 page-list, 제목 + 카드 한 장 page-plain (설계 16-15), 없으면 page-basic) */
  bodyClass?: string;
  /** 머리 메뉴에서 지금 표시할 칸 (설계 16-1: 초록 밑줄) */
  section?: TagScope | "archive" | "search" | "stats";
  /** 이 페이지에만 붙일 모듈 스크립트 (검색 페이지의 /assets/search.js) */
  moduleScript?: string;
  body: Html;
}

export function layout(props: LayoutProps): Html {
  const { site } = props;
  const locale = props.locale ?? SOURCE_LOCALE;
  const m = MESSAGES[locale];
  const fullTitle = props.title ? `${props.title} · ${site.name}` : site.name;
  const description = props.description ?? siteDescription(site, locale);
  const image = absoluteUrl(site, props.image || site.defaultThumbnail);
  const here = localizedPath(locale, props.path);
  const alternates = props.noindex ? [] : (props.alternates ?? LOCALES);
  return html`<!doctype html>
<html lang="${locale}"${props.singleLanguage ? "" : LOCALES.map((l) => html` data-path-${l}="${localizedPath(l, props.path)}"`)}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${fullTitle}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${absoluteUrl(site, here)}">
  ${props.noindex ? html`<meta name="robots" content="noindex">` : ""}
  ${alternates.length < 2
    ? ""
    : html`${alternates.map((l) => html`<link rel="alternate" hreflang="${l}" href="${absoluteUrl(site, localizedPath(l, props.path))}">
  `)}<link rel="alternate" hreflang="x-default" href="${absoluteUrl(site, props.path)}">`}
  <meta property="og:site_name" content="${site.name}">
  <meta property="og:title" content="${props.title ?? site.name}">
  <meta property="og:description" content="${description}">
  <meta property="og:type" content="${props.type ?? "website"}">
  <meta property="og:url" content="${absoluteUrl(site, here)}">
  <meta property="og:image" content="${image}">
  <link rel="alternate" type="application/rss+xml" title="${site.name}" href="${localizedPath(locale, "/rss.xml")}">
  <link rel="stylesheet" href="/assets/site.css">
  ${props.math ? html`<link rel="stylesheet" href="${KATEX_CSS}">` : ""}
  ${site.script ? html`<script>${raw(site.script)}</script>` : ""}
  ${props.moduleScript ? html`<script type="module" src="${props.moduleScript}"></script>` : ""}
</head>
<body class="${props.bodyClass ?? "page-basic"}">
  <header class="site-header">
    <div class="site-header-inner">
      <!-- 홈 버튼 (설계 16-16): 직접 그린 집 아이콘 + 굵은 사이트 이름, 희미한 테두리 -->
      <a class="site-name" href="${localizedPath(locale, "/")}"><svg class="home-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7"></path><path d="M5.5 9.5V20h13V9.5"></path><path d="M10 20v-5.5h4V20"></path></svg>${site.name}</a>
      <nav class="site-nav">
        <!-- 상단바 B (설계 30-1): 라벨은 링크가 아니라 아래 떠 있는 상자를 열기만 -->
        ${navGroup("tech", "Tech", props.section, [
          ["posts", localizedPath(locale, POSTS_PATH), m.navPosts],
          ["notes", localizedPath(locale, NOTES_PATH), m.navNotes],
          ["projects", localizedPath(locale, PROJECTS_PATH), m.navProjects],
        ])}
        ${navGroup("life", "Life", props.section, [
          ["travel", localizedPath(locale, TRAVEL_PATH), m.life.travel.nav],
          ["daily", localizedPath(locale, DAILY_PATH), m.life.daily.nav],
        ])}
        ${navLink(localizedPath(locale, ARCHIVE_PATH), m.navArchive, props.section === "archive")}
        ${navLink(localizedPath(locale, SEARCH_PATH), m.navSearch, props.section === "search")}
        ${navLink(localizedPath(locale, STATS_PATH), m.navStats, props.section === "stats")}
        <!-- 언어 (설계 16-16, 시안 G-2): 지구본 + KO/EN 버튼 → 아래 목록. JS 없으면 버튼 없이 글자 링크 -->
        <div class="lang-menu">
          <button class="lang-button" type="button" aria-expanded="false" aria-label="Language" title="Language"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9M12 3C9.4 5.6 8.2 8.6 8.2 12s1.2 6.4 3.8 9"></path></svg><span class="lang-code">${locale.toUpperCase()}</span></button>
          <div class="lang-switch" role="group" aria-label="${m.languageLabel}">
            <p class="lang-list-label" aria-hidden="true">Language</p>
            ${LOCALES.map(
              (l) => html`<a href="${localizedPath(l, props.singleLanguage ? "/" : props.path)}" hreflang="${l}" lang="${l}" data-set-lang="${l}"${l === locale ? html` aria-current="true"` : ""}>${MESSAGES[l].languageName}</a>`,
            )}
          </div>
        </div>
        <button class="theme-toggle" type="button" data-theme-toggle aria-pressed="false" aria-label="${m.themeToggle}" title="${m.themeToggle}"></button>
      </nav>
    </div>
  </header>
  <main class="site-main">
${props.body}
  </main>
  ${footer(site, locale)}
</body>
</html>
`;
}

/**
 * 상단바 B의 한 갈래 (설계 30-1): 라벨 단추 + 아래 떠 있는 둥근 상자.
 * 넓은 화면은 마우스를 올리면 CSS로 열림, 누르거나 Enter면 방문자 스크립트가 .open을 켜고 끔.
 * 지금 칸이 이 갈래에 있으면 라벨에 초록 밑줄(is-current), 상자 안 그 칸은 aria-current
 */
function navGroup(id: string, label: string, section: LayoutProps["section"], items: readonly (readonly [NonNullable<LayoutProps["section"]>, string, string])[]): Html {
  const current = items.some(([key]) => key === section);
  return html`<div class="nav-group" data-nav-group>
          <button class="nav-link nav-group-label${current ? " is-current" : ""}" type="button" aria-expanded="false">${label}<svg class="nav-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"></path></svg></button>
          <div class="nav-pop" data-group="${id}">
            <ul class="nav-pop-list">${items.map(
              ([key, href, text]) => html`<li><a class="nav-pop-link" href="${href}"${key === section ? html` aria-current="page"` : ""}><span>${text}</span></a></li>`,
            )}</ul>
          </div>
        </div>`;
}

/** 머리 메뉴 한 칸. 지금 칸이면 aria-current="page" (CSS가 초록 밑줄) */
function navLink(href: string, label: string, current: boolean): Html {
  return html`<a class="nav-link" href="${href}"${current ? html` aria-current="page"` : ""}>${label}</a>`;
}

/** 바닥글 (설계 15-4): RSS · GitHub · Contact: 이메일 (비운 칸은 안 보임, 이메일은 링크 없이 글로만) + © 빌드한 해 이름 */
function footer(site: SiteConfig, locale: Locale): Html {
  const p = site.profile;
  const links = [
    html`<a href="${localizedPath(locale, "/rss.xml")}">RSS</a>`,
    p?.github ? html`<a href="${p.github}" rel="me noopener">GitHub</a>` : null,
    p?.email ? contact(locale, p.email) : null,
  ].filter((link) => link !== null);
  return html`<footer class="site-footer">
    <div class="site-footer-inner">
      <p class="footer-links">${links.map((link, i) => (i === 0 ? link : html` · ${link}`))}</p>
      <p class="copyright">© ${formatDate(new Date().toISOString()).slice(0, 4)} ${p?.name ?? site.name}</p>
    </div>
  </footer>`;
}

/** 이메일은 링크(mailto) 없이 글로만: "Contact: me@example.com" */
function contact(locale: Locale, email: string): Html {
  return html`<span class="contact">${MESSAGES[locale].contact}: <span class="contact-email">${email}</span></span>`;
}

function siteDescription(site: SiteConfig, locale: Locale): string {
  return site.descriptions?.[locale] ?? site.description;
}

// ── 목록 (홈·태그별) ─────────────────────────────────

/** 태그 페이지의 위아래 길잡이 (설계 14) */
export interface TagNav {
  /** 맨 위부터 바로 위 부모까지 */
  ancestors: string[];
  /** 바로 아래 태그들 (글이 있는 것만) */
  children: TagCount[];
}

interface ListPageProps {
  site: SiteConfig;
  locale?: Locale;
  posts: PostCardData[];
  pagination: Pagination;
  /** 태그별 목록이면 그 태그 */
  tag?: string;
  /** 태그 페이지의 상위 경로·하위 태그 */
  tagNav?: TagNav;
  /** 이미지 주소 → 원래 크기 (대표 이미지에 width·height). 없으면 크기 없이 */
  imageSizes?: ReadonlyMap<string, ImageSize>;
  /** 왼쪽 "태그로 보기"·"해마다" (설계 16-9). 없으면 왼쪽 카드 없이 */
  browse?: ListBrowse;
}

/** 목록 왼쪽 카드에 쓰는 것 (설계 16-9) */
export interface ListBrowse {
  /** 어느 탭의 카드인지 (설계 19): 태그 링크·"전체" 링크가 그 탭 안으로 */
  scope: "posts" | "notes" | LifeKind;
  /** 그 탭 전체 수 ("전체 n") */
  total: number;
  /** 태그별 글 수 (태그 페이지와 같은 셈) */
  tags: TagCount[];
  /** 글이 있는 해 (최신부터) */
  years: number[];
}

/** 태그로 보기에 보일 태그 수 */
export const BROWSE_TAG_COUNT = 10;

export function listPage({ site, locale = SOURCE_LOCALE, posts, pagination, tag, tagNav, imageSizes, browse }: ListPageProps): Html {
  const m = MESSAGES[locale];
  const heading = tag === undefined ? null : `#${tag}`;
  const pageSuffix = pagination.page > 1 ? m.pageSuffix(pagination.page) : "";
  const body = html`
    <div class="list-layout">
      <aside class="list-side">
        ${tagHead(locale, "posts", m.navPosts, tag, tagNav)}
        ${browse ? browseCards(locale, browse, tag) : ""}
      </aside>
      <div class="list-main">
        ${posts.length === 0
          ? html`<p class="empty card">${m.emptyPosts}</p>`
          : html`<div class="card list-card"><ul class="post-rows">${posts.map((post) => postRow(locale, post, imageSizes))}</ul></div>`}
        ${pager(locale, pagination)}
      </div>
    </div>`;
  return layout({
    site,
    locale,
    title: heading === null ? `${m.postListTitle}${pageSuffix}` : `${heading}${pageSuffix}`,
    description: heading === null ? undefined : m.tagDescription(heading),
    path: pagePath(pagination.listPath, pagination.page),
    // 태그 글 목록도 글 목록의 한 갈래 → 메뉴 [글] (설계 16-10, 메뉴에 태그 없음)
    section: "posts",
    bodyClass: "page-list",
    body,
  });
}

/**
 * 목록 왼쪽 위: (상위 경로 ›) 제목 (+ 모두 보기 링크) (+ 하위 태그). 설계 14·19
 * scope가 있으면 태그 링크는 그 탭 안(/posts/tags/…), null이면 모두 보기(/tags/…)
 */
function tagHead(locale: Locale, scope: TagScope | null, title: string, tag: string | undefined, tagNav?: TagNav): Html {
  const m = MESSAGES[locale];
  const href = (name: string) => localizedPath(locale, scope ? scopedTagPath(scope, name) : tagPath(name));
  return html`<div class="list-head">
          ${tagNav && tagNav.ancestors.length > 0
            ? html`<nav class="tag-path" aria-label="${m.tagsHeading}">${tagNav.ancestors.map((name) => html`<a class="tag" href="${href(name)}">#${name}</a> › `)}</nav>`
            : ""}
          <div class="tag-head-row">
            <h1 class="list-heading">${tag === undefined ? title : `#${tag}`}</h1>
            ${tag !== undefined && scope ? html`<a class="tag-all-link" href="${localizedPath(locale, tagPath(tag))}">${m.viewAllKinds}</a>` : ""}
          </div>
          ${tagNav && tagNav.children.length > 0
            ? html`<ul class="tag-children">${tagNav.children.map(
                (child) => html`<li><a class="tag" href="${href(child.name)}">#${child.name} <span class="count">${child.count}</span></a></li>`,
              )}</ul>`
            : ""}
        </div>`;
}

/**
 * 노트 목록 (/notes, 설계 17): 요약·대표 이미지 없이 한 줄씩 (날짜 · 제목 · 태그), 한 페이지에 전부
 * 설계 19: 왼쪽 "태그로 보기" 카드(노트만 셈), 노트 탭 안 태그 페이지(/notes/tags/…)도 이 모양
 */
export function notesPage({
  site,
  locale = SOURCE_LOCALE,
  notes,
  tag,
  tagNav,
  browse,
}: {
  site: SiteConfig;
  locale?: Locale;
  notes: PostCardData[];
  tag?: string;
  tagNav?: TagNav;
  browse?: ListBrowse;
}): Html {
  const m = MESSAGES[locale];
  const body = html`
    <div class="list-layout">
      <aside class="list-side">
        ${tagHead(locale, "notes", m.noteListTitle, tag, tagNav)}
        ${browse ? browseCards(locale, browse, tag) : ""}
      </aside>
      <div class="list-main">
        ${notes.length === 0
          ? html`<p class="empty card">${m.emptyNotes}</p>`
          : html`<div class="card list-card">${noteLines(locale, notes, { tags: true })}</div>`}
      </div>
    </div>`;
  const heading = tag === undefined ? null : `#${tag}`;
  return layout({
    site,
    locale,
    title: heading ?? m.noteListTitle,
    description: heading === null ? undefined : m.tagDescription(heading),
    path: tag === undefined ? NOTES_PATH : scopedTagPath("notes", tag),
    section: "notes",
    bodyClass: "page-list",
    body,
  });
}

/** 이 언어 페이지에서 한글 그대로 보이는 글인지 */
function isUntranslated(locale: Locale, post: PostCardData): boolean {
  return post.untranslated === true && locale !== SOURCE_LOCALE;
}

/** 이 언어 페이지에서 프로젝트가 한글 그대로 보이는지. 프로젝트 번역은 아직 없음 → 번역 언어면 모두 (번역이 생기면 여기만 고침) */
export function isProjectUntranslated(locale: Locale): boolean {
  return locale !== SOURCE_LOCALE;
}

/** 번역 언어 페이지에서 한글로 보이는 제목 뒤 KR 표시. inKorean = lang="ko" 안에 넣을 때 (표시의 언어를 따로 적음) */
function koreanBadge(locale: Locale, { inKorean = false }: { inKorean?: boolean } = {}): Html {
  const m = MESSAGES[locale];
  return html` <span class="lang-badge"${inKorean ? html` lang="${locale}"` : ""} title="${m.koreanOnlyTitle}">${m.koreanOnly}</span>`;
}

/** 노트 한 줄씩 (설계 17): 날짜 · 제목 (· 태그). 노트 목록·태그 페이지·홈이 같이 씀 */
function noteLines(locale: Locale, notes: PostCardData[], { tags }: { tags: boolean }): Html {
  return html`<ul class="note-lines">${notes.map((note) => {
    const korean = isUntranslated(locale, note);
    const date = note.publishedAt ?? note.updatedAt;
    return html`<li><time datetime="${date}">${formatDay(formatDate(date, SOURCE_LOCALE), locale)}</time><span class="note-line-title"><a href="${localizedPath(locale, entryPath(note))}"${korean ? html` lang="ko"` : ""}>${note.title}</a>${korean ? koreanBadge(locale) : ""}</span>${tags && note.tags.length > 0 ? html`<span class="note-line-tags tag-clamp" data-lines="1">${note.tags.map((tag) => html`<a class="tag" href="${localizedPath(locale, scopedTagPath("notes", tag))}">#${tag}</a>`)}</span>` : ""}</li>`;
  })}</ul>`;
}

/**
 * 목록 왼쪽: 태그로 보기(전체 + 글 많은 순 10개, 지금 보는 곳 강조, 넘치면 모든 태그 →) · 해마다(아카이브의 그 해로) (설계 16-9)
 * 지금 태그가 10개 밖이면 목록 끝에 더한다
 */
function browseCards(locale: Locale, browse: ListBrowse, current: string | undefined): Html {
  const m = MESSAGES[locale];
  const sorted = [...browse.tags].sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const shown = sorted.slice(0, BROWSE_TAG_COUNT);
  if (current !== undefined && !shown.some((t) => t.name === current)) {
    const extra = sorted.find((t) => t.name === current);
    if (extra) shown.push(extra);
  }
  const link = (href: string, label: string, count: number, isCurrent: boolean) =>
    html`<li><a class="browse-link${isCurrent ? " is-current" : ""}" href="${href}"${isCurrent ? html` aria-current="page"` : ""}><span>${label}</span><span class="count">${count}</span></a></li>`;
  return html`<section class="card browse-card" aria-labelledby="browse-tags">
          <h2 class="card-heading" id="browse-tags">${m.browseByTag}</h2>
          <ul class="browse-list">
            ${link(localizedPath(locale, SCOPE_PATHS[browse.scope]), m.allShort, browse.total, current === undefined)}
            ${shown.map((t) => link(localizedPath(locale, scopedTagPath(browse.scope, t.name)), `#${t.name}`, t.count, t.name === current))}
          </ul>
          ${sorted.length > shown.length ? html`<p class="browse-more"><a href="${localizedPath(locale, TAGS_PATH)}">${m.allTags}</a></p>` : ""}
        </section>
        ${browse.years.length === 0
          ? ""
          : html`<section class="card browse-card" aria-labelledby="browse-years">
          <h2 class="card-heading" id="browse-years">${m.byYear}</h2>
          <ul class="browse-years">${browse.years.map((year) => html`<li><a href="${localizedPath(locale, ARCHIVE_PATH)}#year-${year}">${year}</a></li>`)}</ul>
        </section>`}`;
}

/** 글·노트·여행·일상의 태그 링크 (그 종류의 탭 안으로, 설계 19·29) */
function tagLinks(locale: Locale, post: PostCardData): Html[] {
  return post.tags.map((tag) => html` <a class="tag" href="${localizedPath(locale, scopedTagPath(scopeOfKind(post.kind), tag))}">#${tag}</a>`);
}

/** 공개 날짜 + 태그 링크 */
/** 날짜 · (글 페이지만) 조회 수 · 태그 */
function postMeta(locale: Locale, post: PostCardData, views?: number, clamp = false): Html {
  return html`<p class="post-meta">
        ${post.publishedAt ? html`<time datetime="${post.publishedAt}">${formatDate(post.publishedAt, locale)}</time>` : ""}
        ${views ? html` <span class="post-views">${MESSAGES[locale].views(views)}</span>` : ""}
        ${clamp && post.tags.length > 0 ? html`<span class="tag-clamp" data-lines="1">${tagLinks(locale, post)}</span>` : tagLinks(locale, post)}
      </p>`;
}

/** 이전·다음 페이지 */
function pager(locale: Locale, { page, totalPages, listPath }: Pagination): Html {
  if (totalPages <= 1) return html``;
  const m = MESSAGES[locale];
  const at = (n: number) => localizedPath(locale, pagePath(listPath, n));
  return html`<nav class="pager" aria-label="${m.pagerLabel}">
      ${page > 1 ? html`<a class="pager-step" rel="prev" href="${at(page - 1)}">${m.prev}</a>` : html`<span class="pager-step is-disabled">${m.prev}</span>`}
      ${pageNumbers(page, totalPages).map((n) =>
        n === null
          ? html`<span class="pager-gap">…</span>`
          : n === page
            ? html`<span class="pager-num is-current" aria-current="page">${n}</span>`
            : html`<a class="pager-num" href="${at(n)}">${n}</a>`,
      )}
      ${page < totalPages ? html`<a class="pager-step" rel="next" href="${at(page + 1)}">${m.next}</a>` : html`<span class="pager-step is-disabled">${m.next}</span>`}
    </nav>`;
}

/** 번호 페이지에 보일 쪽 (설계 16-9): 7쪽까지는 전부, 넘으면 처음·끝·지금 앞뒤 + 사이는 null(…) */
export function pageNumbers(page: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const wanted = new Set([1, total, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => wanted.add(n));
  if (page >= total - 2) [total - 3, total - 2, total - 1].forEach((n) => wanted.add(n));
  const pages = [...wanted].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  pages.forEach((n, i) => {
    if (i > 0 && n - pages[i - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}

// ── 글 ──────────────────────────────────────────────

/** 목차에 보일 제목 단계 (본문 #·##·###까지) */
const TOC_MAX_LEVEL = 3;

interface PostPageProps {
  site: SiteConfig;
  locale?: Locale;
  /** 글 (번역 언어면 제목·요약이 번역본 것) */
  post: Post;
  /** 렌더러가 만든 본문 HTML (안전하게 만들어진 것만) */
  bodyHtml: string;
  toc: TocItem[];
  /** 이 글이 있는 언어들 (hreflang). 생략하면 모든 언어 */
  alternates?: readonly Locale[];
  /** 이전(더 옛날)·다음(더 새) 글 (설계 15-6). 없으면 그쪽 칸은 비움 */
  neighbors?: { prev?: PostCardData; next?: PostCardData };
  /** 들어 있는 시리즈 (설계 32). 없으면 시리즈 표시 없음 */
  series?: SeriesView;
  /** 조회 수 (설계 2-2, 한·영 합계). 0이거나 없으면 안 보임 */
  views?: number;
  /** 이미지 주소 → 원래 크기 (대표 이미지에 width·height → 그림이 떠도 본문이 밀리지 않음) */
  imageSizes?: ReadonlyMap<string, ImageSize>;
}

/**
 * 글 페이지. 목차는 본문 앞에 두고, 넓은 화면에서는 CSS로 옆에 붙인다 (좁으면 제목 아래 그대로).
 * 제목이 하나뿐이거나 없으면 목차를 넣지 않는다.
 */
export function postPage({ site, locale = SOURCE_LOCALE, post, bodyHtml, toc, alternates, neighbors, series, views, imageSizes }: PostPageProps): Html {
  return layout({
    site,
    locale,
    title: post.title,
    description: post.summary ?? undefined,
    path: entryPath(post),
    image: post.thumbnail,
    type: "article",
    alternates,
    math: hasMath(bodyHtml),
    moduleScript: site.giscus ? COMMENTS_SCRIPT : undefined,
    bodyClass: "page-post",
    section: scopeOfKind(post.kind),
    body: postLayout(locale, toc, html`${article(locale, post, bodyHtml, { views, hero: true, imageSizes, series })}${series ? seriesBox(locale, series) : ""}
        ${postNav(locale, neighbors, series ? seriesNavLabels(locale, series) : undefined)}
        ${site.giscus ? comments(locale, site.giscus, post.id) : ""}`),
  });
}

/**
 * 글 페이지 배치 (설계 16-3): 본문 왼쪽 + 목차 오른쪽(스크롤 따라옴).
 * 좁으면 목차가 본문 위로 오고 접힘 (방문자 스크립트). 목차 항목이 둘 미만이면 목차 칸 없이 한 칸
 */
function postLayout(locale: Locale, toc: TocItem[], main: Html): Html {
  const items = toc.filter((item) => item.level <= TOC_MAX_LEVEL);
  if (items.length < 2) return html`<div class="post-layout no-toc"><div class="post-main">${main}</div></div>`;
  const minLevel = Math.min(...items.map((item) => item.level));
  const m = MESSAGES[locale];
  return html`<div class="post-layout">
      <div class="post-main">${main}</div>
      <aside class="post-side">
        <details class="toc" open>
          <summary class="toc-title">${m.toc}</summary>
          <nav aria-label="${m.toc}"><ol>${items.map(
            (item) => html`<li class="toc-level-${item.level - minLevel + 1}"><a href="#${item.id}">${item.text}</a></li>`,
          )}</ol></nav>
        </details>
      </aside>
    </div>`;
}

/** 반응·댓글 스크립트 주소 (빌드가 src/site/comments-client.ts를 묶어 씀) */
export const COMMENTS_SCRIPT = "/assets/comments.js";

/**
 * 반응·댓글 칸 (설계 2-1): 스크립트가 .giscus 안에 giscus iframe을 넣는다.
 * 토론은 글 id로 묶음(post-n) → 한·영 페이지가 같은 토론. JS가 없으면 Discussions 링크
 */
function comments(locale: Locale, giscus: GiscusConfig, postId: number): Html {
  const m = MESSAGES[locale];
  return html`<section class="comments card" aria-labelledby="comments-heading">
      <h2 class="section-heading" id="comments-heading">${m.commentsHeading}</h2>
      <div class="giscus" data-repo="${giscus.repo}" data-repo-id="${giscus.repoId}" data-category="${giscus.category}" data-category-id="${giscus.categoryId}" data-post-id="${postId}" data-lang="${locale}" data-title="${m.commentsHeading}"></div>
      <noscript><p class="empty">${m.commentsNeedJs} <a href="https://github.com/${giscus.repo}/discussions">GitHub Discussions</a></p></noscript>
    </section>`;
}

/**
 * 이전·다음 글 두 칸 (설계 15-6). 다음 글은 항상 오른쪽 칸 (이전이 없으면 왼쪽은 빈 자리).
 * 번역 언어의 미번역 글은 한글 제목(lang="ko") + KR (목록과 같은 표시)
 */
function postNav(locale: Locale, neighbors: PostPageProps["neighbors"], labels?: { prev: string; next: string }): Html | "" {
  if (!neighbors || (!neighbors.prev && !neighbors.next)) return "";
  const m = MESSAGES[locale];
  const link = (post: PostCardData, rel: "prev" | "next", label: string) => {
    const korean = isUntranslated(locale, post);
    return html`<a class="post-nav-${rel}" rel="${rel}" href="${localizedPath(locale, entryPath(post))}">
        <span class="post-nav-label">${label}</span>
        <span class="post-nav-title"${korean ? html` lang="ko"` : ""}>${post.title}${korean ? koreanBadge(locale) : ""}</span>
      </a>`;
  };
  return html`<nav class="post-nav" aria-label="${m.postNavLabel}">
      ${neighbors.prev ? link(neighbors.prev, "prev", labels?.prev ?? m.prevPost) : html`<span class="post-nav-empty"></span>`}
      ${neighbors.next ? link(neighbors.next, "next", labels?.next ?? m.nextPost) : ""}
    </nav>`;
}

/** 시리즈 차례 상자의 id (제목 위 한 줄에서 여기로). 본문 제목의 id는 모두 소문자라, 대문자를 넣어 "Series"라는 제목과 겹치지 않게 */
const SERIES_ANCHOR = "postSeries";

/** 제목 위 한 줄: 시리즈 이름 · 2 / 5 (설계 32-4). 누르면 본문 아래 차례로 */
function seriesLine(series: SeriesView): Html {
  return html`<p class="series-line"><a href="#${SERIES_ANCHOR}"${series.titleLang ? html` lang="${series.titleLang}"` : ""}>${series.title}</a> <span class="series-count">${series.index + 1} / ${series.posts.length}</span></p>`;
}

/** 본문 바로 아래 차례 (설계 32-4): 지금 글은 진하게, 링크 아님. 미번역 글은 목록과 같은 표시 */
function seriesBox(locale: Locale, series: SeriesView): Html {
  return html`
        <nav class="series card" id="${SERIES_ANCHOR}" aria-label="${MESSAGES[locale].seriesLabel}">
          <p class="series-title"${series.titleLang ? html` lang="${series.titleLang}"` : ""}>${series.title}</p>
          <ol>${series.posts.map((post, index) => {
            const korean = isUntranslated(locale, post);
            const title = html`<span${korean ? html` lang="ko"` : ""}>${post.title}</span>${korean ? koreanBadge(locale) : ""}`;
            return index === series.index
              ? html`<li aria-current="page">${title}</li>`
              : html`<li><a href="${localizedPath(locale, entryPath(post))}">${title}</a></li>`;
          })}</ol>
        </nav>`;
}

/** 이전·다음 이름표: 시리즈 안의 글이면 "시리즈 이전 글", 밖으로 나가는 쪽은 평소대로 */
function seriesNavLabels(locale: Locale, series: SeriesView): { prev: string; next: string } {
  const m = MESSAGES[locale];
  return { prev: series.index > 0 ? m.prevInSeries : m.prevPost, next: series.index < series.posts.length - 1 ? m.nextInSeries : m.nextPost };
}

/**
 * 글 박스 (글 페이지와 미번역 페이지가 같이 씀, 설계 16-3):
 * 대표 이미지(있을 때만, 맨 위) → 제목 → 요약 → 날짜·조회 수·태그 → 구분선 → 본문
 */
function article(locale: Locale, post: Post, bodyHtml: string, { views, hero = false, imageSizes, series }: { views?: number; hero?: boolean; imageSizes?: ReadonlyMap<string, ImageSize>; series?: SeriesView } = {}): Html {
  const size = post.thumbnail ? imageSizes?.get(post.thumbnail) : undefined;
  return html`
    <article class="post card">
      ${hero && post.thumbnail ? html`<img class="post-hero" src="${post.thumbnail}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""}>` : ""}
      <div class="post-inner">
        <header class="post-header">
          ${series ? html`${seriesLine(series)}
          ` : ""}<h1 class="post-title">${post.title}</h1>
          ${post.summary ? html`<p class="post-summary">${post.summary}</p>` : ""}
          ${postMeta(locale, post, views)}
        </header>
        <div class="post-body">
${raw(bodyHtml)}
        </div>
      </div>
    </article>`;
}

interface UntranslatedPageProps {
  site: SiteConfig;
  /** 번역 언어 */
  locale: Locale;
  /** 한글 글 */
  post: Post;
  /** 한글 본문 HTML */
  bodyHtml: string;
}

/**
 * 번역 안 된 글의 번역 언어 페이지 (/en/posts/7, 설계 12-11).
 * 한글 글을 흐리게 깔고(inert·aria-hidden: 포커스·클릭·화면 읽기 제외) 그 위에 안내 카드. CSS만, 검색 엔진 제외.
 * [한국어로 읽기]는 ?lang=ko → 언어 기억을 바꾸지 않고 이번만 한국어로
 */
export function untranslatedPostPage({ site, locale, post, bodyHtml }: UntranslatedPageProps): Html {
  const m = MESSAGES[locale];
  const body = html`
    <div class="untranslated">
      <div class="untranslated-content" lang="ko" inert aria-hidden="true">${isLifeKind(post.kind) ? lifeArticle(SOURCE_LOCALE, post, bodyHtml) : article(SOURCE_LOCALE, post, bodyHtml)}
      </div>
      <div class="untranslated-backdrop">
        <section class="untranslated-dialog" role="dialog" aria-label="${m.untranslatedTitle}">
          <p class="untranslated-title">${m.untranslatedTitle}</p>
          <p class="untranslated-actions">
            <a class="untranslated-button primary" href="${entryPath(post)}?lang=${SOURCE_LOCALE}" hreflang="ko">${m.readInKorean}</a>
            <a class="untranslated-button" href="${localizedPath(locale, "/")}">${m.backToPosts}</a>
          </p>
        </section>
      </div>
    </div>`;
  return layout({ site, locale, title: post.title, path: entryPath(post), image: post.thumbnail, noindex: true, math: hasMath(bodyHtml), bodyClass: "page-post", section: scopeOfKind(post.kind), body });
}

// ── Life: 여행·일상 (설계 29) ─────────────────────────

/**
 * /travel·/daily 목록과 그 태그 페이지 (설계 29-3, 시안 T-3): 한 줄에 큰 가로 카드 하나.
 * 왼쪽은 그 종류의 태그 카드만 (해마다 카드 없음), 10개씩 넘김
 */
export function lifeListPage({
  site,
  locale = SOURCE_LOCALE,
  kind,
  posts,
  pagination,
  tag,
  tagNav,
  imageSizes,
  browse,
}: {
  site: SiteConfig;
  locale?: Locale;
  kind: LifeKind;
  posts: PostCardData[];
  pagination: Pagination;
  tag?: string;
  tagNav?: TagNav;
  imageSizes?: ReadonlyMap<string, ImageSize>;
  browse?: ListBrowse;
}): Html {
  const m = MESSAGES[locale];
  const title = m.life[kind].nav;
  const heading = tag === undefined ? null : `#${tag}`;
  const pageSuffix = pagination.page > 1 ? m.pageSuffix(pagination.page) : "";
  const body = html`
    <div class="list-layout">
      <aside class="list-side">
        ${tagHead(locale, kind, title, tag, tagNav)}
        ${browse ? browseCards(locale, browse, tag) : ""}
      </aside>
      <div class="list-main">
        ${posts.length === 0
          ? html`<p class="empty card">${m.life[kind].empty}</p>`
          : html`<div class="life-cards">${posts.map((post) => lifeCard(locale, post, imageSizes))}</div>`}
        ${pager(locale, pagination)}
      </div>
    </div>`;
  return layout({
    site,
    locale,
    title: heading === null ? `${title}${pageSuffix}` : `${heading}${pageSuffix}`,
    description: heading === null ? undefined : m.tagDescription(heading),
    path: pagePath(pagination.listPath, pagination.page),
    section: kind,
    bodyClass: "page-list",
    body,
  });
}

/** Life 목록 카드 (시안 T-3): 넓으면 사진 왼쪽·글 오른쪽, 좁으면 사진 위. 대표 이미지가 없으면 글자만 폭 전체 */
function lifeCard(locale: Locale, post: PostCardData, imageSizes?: ReadonlyMap<string, ImageSize>, showKind = false): Html {
  const m = MESSAGES[locale];
  const size = post.thumbnail ? imageSizes?.get(post.thumbnail) : undefined;
  const korean = isUntranslated(locale, post);
  const href = localizedPath(locale, entryPath(post));
  return html`<article class="card featured life-card${post.thumbnail ? "" : " no-image"}">
          ${post.thumbnail ? html`<a class="featured-image" href="${href}" tabindex="-1" aria-hidden="true"><img src="${post.thumbnail}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""} loading="lazy"></a>` : ""}
          <div class="featured-text">
            <h2 class="featured-title"${korean ? html` lang="ko"` : ""}><a href="${href}">${post.title}</a>${korean ? koreanBadge(locale) : ""}${showKind && isLifeKind(post.kind) ? html` <span class="life-kind">${m.life[post.kind].nav}</span>` : ""}</h2>
            ${post.summary ? html`<p class="summary"${korean ? html` lang="ko"` : ""}>${post.summary}</p>` : ""}
            ${postMeta(locale, post, undefined, true)}
          </div>
        </article>`;
}

/**
 * 여행·일상 글 페이지 (설계 29-4, 시안 V-2): 표지 위에 제목, 본문은 가운데 좁게, 목차 없음.
 * 사진만 있는 문단은 본문보다 넓게 (CSS). 이전·다음은 같은 종류끼리 (빌드가 고름)
 */
export function lifePostPage({ site, locale = SOURCE_LOCALE, post, bodyHtml, alternates, neighbors, views }: Omit<PostPageProps, "toc">): Html {
  const kind = isLifeKind(post.kind) ? post.kind : "travel";
  const m = MESSAGES[locale];
  return layout({
    site,
    locale,
    title: post.title,
    description: post.summary ?? undefined,
    path: entryPath(post),
    image: post.thumbnail,
    type: "article",
    alternates,
    math: hasMath(bodyHtml),
    moduleScript: site.giscus ? COMMENTS_SCRIPT : undefined,
    bodyClass: "page-post",
    section: kind,
    body: html`<div class="life-layout">
      ${lifeArticle(locale, post, bodyHtml, views)}
      ${postNav(locale, neighbors, { prev: m.life[kind].prev, next: m.life[kind].next })}
      ${site.giscus ? comments(locale, site.giscus, post.id) : ""}
    </div>`,
  });
}

/** 여행·일상 글 박스: 표지(있으면 사진 + 그라데이션 위 흰 글자, 없으면 연한 초록 띠) → 본문 */
function lifeArticle(locale: Locale, post: Post, bodyHtml: string, views?: number): Html {
  return html`
    <article class="post card life-post">
      <header class="life-hero${post.thumbnail ? " has-image" : ""}">
        ${post.thumbnail ? html`<img class="life-hero-image" src="${post.thumbnail}" alt="">` : ""}
        <div class="life-hero-text">
          <h1 class="post-title">${post.title}</h1>
          ${post.summary ? html`<p class="post-summary">${post.summary}</p>` : ""}
          ${postMeta(locale, post, views)}
        </div>
      </header>
      <div class="post-body life-body">
${raw(bodyHtml)}
      </div>
    </article>`;
}

// ── 태그 모음 ────────────────────────────────────────

/**
 * 태그 모음. 상하관계가 있으면 트리(들여쓴 목록)로 (설계 14). 개수는 그 태그 + 하위 태그 글 (중복 없이)
 * 위에 검색칸 (설계 26, 시안 G-1): 거르기는 방문자 스크립트(client/tag-search.ts), 스크립트가 없으면 검색칸을 CSS로 숨김
 */
export function tagsPage({ site, locale = SOURCE_LOCALE, tags, lifeTags = [], tree }: { site: SiteConfig; locale?: Locale; tags: TagCount[]; lifeTags?: TagCount[]; tree?: TagTree }): Html {
  const m = MESSAGES[locale];
  // 설계 30-4 (시안 G-A): Life 태그가 있으면 Tech | Life 두 열, 찾기는 두 열 모두 거름
  const side = (label: string, list: TagCount[]) =>
    html`<section class="tag-side" data-tag-side><h2 class="card-heading">${label} <span class="count">${list.length}</span></h2>${tagList(locale, list, tree)}</section>`;
  // 제목은 카드 밖, 같은 크기 (설계 16-15)
  const body = html`
    <h1 class="list-heading">${m.tagsHeading}</h1>
    ${tags.length === 0 && lifeTags.length === 0
      ? html`<div class="card page-card"><p class="empty">${m.emptyTags}</p></div>`
      : html`<div class="card page-card tags-card">
      <div class="tag-search">
        <input class="search-input tag-search-input" type="search" placeholder="${m.tagSearchPlaceholder}" aria-label="${m.tagSearchPlaceholder}" autocomplete="off">
        <p class="tag-search-meta" aria-live="polite" data-all="${m.tagSearchAll}" data-some="${m.tagSearchSome}"></p>
      </div>
      ${lifeTags.length === 0 ? tagList(locale, tags, tree) : html`<div class="tag-sides">${side("Tech", tags)}${side("Life", lifeTags)}</div>`}
      <p class="tag-search-empty" hidden>${m.tagSearchEmpty} <a href="${localizedPath(locale, SEARCH_PATH)}">${m.tagSearchPosts}</a></p>
    </div>`}`;
  return layout({ site, locale, title: m.tagsHeading, path: TAGS_PATH, bodyClass: "page-plain", body });
}

/** 태그 목록: 트리가 있으면 들여쓴 트리, 없으면 나열. 태그 모음·홈이 같이 씀 */
function tagList(locale: Locale, tags: TagCount[], tree?: TagTree): Html {
  const counts = new Map(tags.map((tag) => [tag.name, tag.count]));
  const link = (name: string) => html`<a class="tag" href="${localizedPath(locale, tagPath(name))}">#${name} <span class="count">${counts.get(name) ?? 0}</span></a>`;
  if (!tree) return html`<ul class="tag-cloud">${tags.map((tag) => html`<li>${link(tag.name)}</li>`)}</ul>`;
  const item = (name: string): Html => html`<li>${link(name)}${branch(name)}</li>`;
  /** 글이 있는 하위 태그들 */
  const branch = (name: string): Html | "" => {
    const kids = tree.childrenOf(name).filter((child) => counts.has(child));
    return kids.length === 0 ? "" : html`<ul class="tag-tree">${kids.map(item)}</ul>`;
  };
  // 맨 위: 트리에서 부모가 없거나(또는 부모에 글이 없어) 위에서 안 보이는 태그들
  const roots = tags.map((tag) => tag.name).filter((name) => tree.parentOf(name) === null || !counts.has(tree.parentOf(name)!));
  return html`<ul class="tag-tree tag-tree-root">${roots.map(item)}</ul>`;
}

// ── 홈 (설계 15-4) ───────────────────────────────────

/** 홈에 보일 최신 글 수 */
export const HOME_POST_COUNT = 5;

interface HomePageProps {
  site: SiteConfig;
  locale?: Locale;
  profile: SiteSettings;
  /** 최신 글 (HOME_POST_COUNT개까지) */
  posts: PostCardData[];
  /** 태그별 글 수 (없으면 태그 트리를 안 보임) */
  tags: TagCount[];
  tree?: TagTree;
  imageSizes?: ReadonlyMap<string, ImageSize>;
  /** 최근 노트 (설계 17, HOME_NOTE_COUNT개까지): 활동 아래 제목만. 없으면 안 보임 */
  notes?: PostCardData[];
  /** 최근 활동 (설계 15-5, HOME_ACTIVITY_COUNT개까지). 없으면 그 부분을 안 보임 */
  activities?: ArchiveActivity[];
  /** 최근 프로젝트 (설계 19, HOME_PROJECT_COUNT개까지): 노트 아래 큰 블록에 카드로. 없으면 안 보임 */
  projects?: readonly Project[];
  /** 아래 Life 구역 (설계 30-2): 최근 여행·일상(HOME_LIFE_COUNT개까지)과 Life 태그. 글이 없으면 구역째 안 보임 */
  life?: { posts: PostCardData[]; tags: TagCount[] };
}

/** 홈 Life 구역에 보일 최근 글 수 (설계 30-2) */
export const HOME_LIFE_COUNT = 3;

/** 홈 태그 카드에 보일 태그 수 (설계 25). 넘치면 "태그 n개 모두 보기 →" */
export const HOME_TAG_COUNT = 8;

/**
 * 홈 태그 카드 (설계 25, 시안 T-1): 많이 쓴 태그 HOME_TAG_COUNT개, 많이 쓴 순.
 * 수가 같으면 얕은 것(부모) 먼저 → 이름순. 고른 것끼리 tagList가 트리로 보여줌
 */
export function homeTopTags(tags: readonly TagCount[], tree?: TagTree): TagCount[] {
  const depth = (name: string) => tree?.depthOf(name) ?? 0;
  return [...tags]
    .sort((a, b) => b.count - a.count || depth(a.name) - depth(b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, HOME_TAG_COUNT);
}

/** 홈에 보일 최근 프로젝트 수 (설계 19) */
export const HOME_PROJECT_COUNT = 2;

/** 홈에 보일 최근 노트 수 (설계 17) */
export const HOME_NOTE_COUNT = 5;

/** 홈에 보일 최근 활동 수 */
export const HOME_ACTIVITY_COUNT = 10;

/**
 * 홈: 넓으면 왼쪽(소개 카드 + 태그 트리) · 오른쪽(최신 글 + 전체 글 보기), 좁으면 세로로 (CSS).
 * 태그 트리는 <details open> 하나 → 좁은 화면에서는 방문자 스크립트가 처음에 접음
 */
export function homePage({ site, locale = SOURCE_LOCALE, profile, posts, tags, tree, imageSizes, activities = [], notes = [], projects = [], life }: HomePageProps): Html {
  const m = MESSAGES[locale];
  const [first, ...rest] = posts;
  const hasLife = life !== undefined && life.posts.length > 0;
  const body = html`
    ${hasLife ? homeSectionHead("tech", "Tech") : ""}
    <div class="home">
      <aside class="home-side">
        ${profileCard(locale, profile)}
        ${tags.length === 0
          ? ""
          : html`<details class="home-tags card" open>
          <summary class="card-heading">${m.tagsHeading}</summary>
          ${tagList(locale, homeTopTags(tags, tree), tree)}
          ${tags.length > HOME_TAG_COUNT ? html`<p class="home-tags-more"><a href="${localizedPath(locale, TAGS_PATH)}">${m.homeAllTags(tags.length)}</a></p>` : ""}
        </details>`}
      </aside>
      <section class="home-main" aria-labelledby="home-latest">
        <h2 class="visually-hidden" id="home-latest">${m.latestPosts}</h2>
        ${first === undefined
          ? html`<p class="empty card">${m.emptyPosts}</p>`
          : html`${featuredCard(site, locale, first, imageSizes)}
        <div class="card list-card">
          ${rest.length === 0 ? "" : html`<ul class="post-rows">${rest.map((post) => postRow(locale, post, imageSizes))}</ul>`}
          <p class="card-more"><a href="${localizedPath(locale, POSTS_PATH)}">${m.allPosts}</a></p>
        </div>`}
        ${activities.length === 0
          ? ""
          : html`<section class="card list-card home-activities" aria-labelledby="home-activities">
          <h2 class="card-heading" id="home-activities">${m.recentActivities}</h2>
          <ul class="activity-lines">${activities.map(
            (activity) =>
              html`<li><time datetime="${activity.date}">${formatDay(activity.date, locale)}</time> ${activityBadge(locale, activity)} <a href="${localizedPath(locale, ARCHIVE_PATH)}#${activityAnchor(activity.id)}"${activity.titleLang ? html` lang="${activity.titleLang}"` : ""}>${activity.title}</a>${activityKr(locale, activity)}</li>`,
          )}</ul>
          <p class="card-more"><a href="${localizedPath(locale, ARCHIVE_PATH)}">${m.viewArchive}</a></p>
        </section>`}
        ${notes.length === 0
          ? ""
          : html`<section class="card list-card home-notes" aria-labelledby="home-notes">
          <h2 class="card-heading" id="home-notes">${m.recentNotes}</h2>
          ${noteLines(locale, notes, { tags: false })}
          <p class="card-more"><a href="${localizedPath(locale, NOTES_PATH)}">${m.allNotes}</a></p>
        </section>`}
        ${projects.length === 0
          ? ""
          : html`<section class="card list-card home-projects" aria-labelledby="home-projects">
          <div class="card-heading-row">
            <h2 class="card-heading" id="home-projects">${m.recentProjects}</h2>
            <a class="card-heading-more" href="${localizedPath(locale, PROJECTS_PATH)}">${m.allProjects}</a>
          </div>
          <div class="home-project-grid">${projects.map((project) => projectCard(site, locale, project, imageSizes, { small: true }))}</div>
        </section>`}
      </section>
    </div>`;
  return layout({ site, locale, path: "/", bodyClass: "page-home", body: html`${body}${hasLife ? homeLife(locale, life, tree, imageSizes) : ""}` });
}

/** 홈 구역 제목 (설계 30-2): 이름 + 오른쪽으로 이어지는 얇은 선 */
function homeSectionHead(id: string, label: string): Html {
  return html`<h2 class="home-section-head" data-section="${id}"><span>${label}</span></h2>`;
}

/** 홈 아래 Life 구역 (설계 30-2, 시안 H-1): 왼쪽 Life 태그 카드, 오른쪽 최근 여행·일상 큰 가로 카드 + 모든 여행·일상 링크 */
function homeLife(locale: Locale, life: { posts: PostCardData[]; tags: TagCount[] }, tree: TagTree | undefined, imageSizes?: ReadonlyMap<string, ImageSize>): Html {
  const m = MESSAGES[locale];
  return html`
    <section class="home-life" aria-label="Life">
      ${homeSectionHead("life", "Life")}
      <div class="home">
        <aside class="home-side">
          ${life.tags.length === 0
            ? ""
            : html`<details class="home-tags card" open>
            <summary class="card-heading">${m.tagsHeading}</summary>
            ${tagList(locale, homeTopTags(life.tags, tree), tree)}
          </details>`}
        </aside>
        <div class="home-main">
          <h3 class="visually-hidden">${m.homeLifeHeading}</h3>
          <div class="life-cards">${life.posts.map((post) => lifeCard(locale, post, imageSizes, true))}</div>
          <p class="home-life-more"><a href="${localizedPath(locale, TRAVEL_PATH)}">${m.homeLifeMore.travel}</a><a href="${localizedPath(locale, DAILY_PATH)}">${m.homeLifeMore.daily}</a></p>
        </div>
      </div>
    </section>`;
}

/** 홈 맨 위 큰 카드 (설계 16-1): 넓으면 그림 왼쪽·글 오른쪽, 좁으면 그림 위. 대표 이미지가 없으면 기본 그림 */
function featuredCard(site: SiteConfig, locale: Locale, post: PostCardData, imageSizes?: ReadonlyMap<string, ImageSize>): Html {
  const src = post.thumbnail || site.defaultThumbnail;
  const size = imageSizes?.get(src);
  const korean = isUntranslated(locale, post);
  return html`<article class="card featured">
          <a class="featured-image" href="${localizedPath(locale, entryPath(post))}" tabindex="-1" aria-hidden="true"><img src="${src}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""}></a>
          <div class="featured-text">
            <h3 class="featured-title"${korean ? html` lang="ko"` : ""}><a href="${localizedPath(locale, entryPath(post))}">${post.title}</a>${korean ? koreanBadge(locale) : ""}</h3>
            ${post.summary ? html`<p class="summary"${korean ? html` lang="ko"` : ""}>${post.summary}</p>` : ""}
            ${postMeta(locale, post, undefined, true)}
          </div>
        </article>`;
}

/** 홈 목록 카드의 한 줄 (설계 16-1): 제목 → 요약 → 날짜·태그, 대표 이미지가 있을 때만 오른쪽에 작은 그림 */
function postRow(locale: Locale, post: PostCardData, imageSizes?: ReadonlyMap<string, ImageSize>): Html {
  const size = post.thumbnail ? imageSizes?.get(post.thumbnail) : undefined;
  const korean = isUntranslated(locale, post);
  return html`<li class="post-row${post.thumbnail ? " has-thumb" : ""}">
            <div class="post-row-text">
              <h3 class="post-row-title"${korean ? html` lang="ko"` : ""}><a href="${localizedPath(locale, entryPath(post))}">${post.title}</a>${korean ? koreanBadge(locale) : ""}</h3>
              ${post.summary ? html`<p class="summary"${korean ? html` lang="ko"` : ""}>${post.summary}</p>` : ""}
              ${postMeta(locale, post, undefined, true)}
            </div>
            ${post.thumbnail ? html`<img class="post-row-thumb" src="${post.thumbnail}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""} loading="lazy">` : ""}
          </li>`;
}

/** 소개 카드: 사진(없으면 기본 그림) · 이름 · 한 줄 소개 · 링크(비운 칸은 안 보임) · Contact: 이메일(글로만) */
function profileCard(locale: Locale, p: SiteSettings): Html {
  const m = MESSAGES[locale];
  const tagline = locale === SOURCE_LOCALE ? p.tagline : (p.taglineEn ?? p.tagline);
  const taglineLang = locale !== SOURCE_LOCALE && !p.taglineEn ? SOURCE_LOCALE : null;
  const links = [
    p.github ? html`<li><a href="${p.github}" rel="me noopener">GitHub</a></li>` : null,
    p.linkedin ? html`<li><a href="${p.linkedin}" rel="me noopener">LinkedIn</a></li>` : null,
    p.solvedac ? html`<li><a href="${p.solvedac}" rel="me noopener">solved.ac</a></li>` : null,
  ].filter((link) => link !== null);
  return html`<section class="profile-card card" aria-label="${m.profileLabel}">
          <img class="avatar" src="${p.photo ?? DEFAULT_AVATAR}" alt="" width="96" height="96">
          <p class="profile-name">${p.name}</p>
          ${tagline ? html`<p class="profile-tagline"${taglineLang ? html` lang="${taglineLang}"` : ""}>${tagline}</p>` : ""}
          ${links.length > 0 ? html`<ul class="profile-links">${links}</ul>` : ""}
          ${p.email ? html`<p class="profile-contact">${contact(locale, p.email)}</p>` : ""}
        </section>`;
}

// ── 아카이브 (설계 15-5) ─────────────────────────────

/**
 * 아카이브: 글과 활동을 연 → 월로 (최신부터), 맨 위에 연도 바로 가기.
 * 글은 날짜 + 제목 링크 한 줄, 활동은 꼬리표 + 제목 (설계 15-8).
 * 내용이 있는 활동은 <details>로 접어 둠 (모두 닫힌 채로 시작, 주소 조각 #activity-n으로 오면 방문자 스크립트가 그것만 펼침).
 * 내용이 없으면 접기 없이 한 줄
 */
export function archivePage({ site, locale = SOURCE_LOCALE, years }: { site: SiteConfig; locale?: Locale; years: ArchiveYear[] }): Html {
  const m = MESSAGES[locale];
  // 설계 16-6 (시안 A-4): 위에 제목과 연도 바로 가기, 해마다 큰 카드
  // 설계 16-21 (시안 R-3): 카드 안은 달 칸 없이 한 목록, 날짜는 월.일 (마우스를 올리면 줄이 떠오름 = CSS)
  const body = html`
    <div class="archive">
      <div class="archive-top">
        <h1 class="list-heading">${m.archiveHeading}</h1>
        ${years.length === 0
          ? ""
          : html`<!-- 설계 30-8 (시안 C): [Tech] │ 종류 알약 … 종류 알약 │ [Life] 한 줄, 아래 연도. 처음엔 Tech만 켜짐 -->
        <div class="archive-graph" data-archive-graph role="group" aria-label="${m.archiveFilterLabel}">
          <div class="ag-row">
            <div class="ag-group">
              <button class="ag-side" type="button" data-archive-side="tech" aria-pressed="true">Tech</button>
              <span class="ag-div" aria-hidden="true"></span>
              ${(
                [
                  ["post", m.postBadge],
                  ["note", m.noteBadge],
                  ["project", m.projectBadge],
                  ["activity", m.activityBadge],
                ] as const
              ).map(([kind, label]) => html`<button class="ag-kind" type="button" data-archive-kind="${kind}" aria-pressed="true">${label}</button>`)}
            </div>
            <div class="ag-group is-life">
              ${LIFE_KINDS.map(
                (kind) => html`<button class="ag-kind" type="button" data-archive-kind="${kind}" aria-pressed="true">${m.life[kind].nav}</button>`,
              )}
              <span class="ag-div" aria-hidden="true"></span>
              <button class="ag-side" type="button" data-archive-side="life" aria-pressed="true">Life</button>
            </div>
          </div>
          <nav class="archive-years" aria-label="${m.archiveYears}">${years.map(
            (y, i) => html`<a href="#year-${y.year}"${i === 0 ? html` class="is-latest"` : ""}>${y.year}</a>`,
          )}</nav>
        </div>`}
      </div>
      <p class="empty card archive-filter-empty" hidden>${m.archiveFilterEmpty}</p>
      ${years.length === 0
        ? html`<p class="empty card">${m.emptyPosts}</p>`
        : years.map(
            (y) => html`<section class="archive-year card" aria-labelledby="year-${y.year}">
        <h2 class="archive-year-head" id="year-${y.year}">${y.year}</h2>
        <ul class="archive-list">${y.months.flatMap((month) => month.entries).map((entry) =>
          entry.kind === "post"
            ? archivePostLine(locale, entry.date, entry.post)
            : entry.kind === "project"
              ? archiveProjectLine(locale, entry.project)
              : archiveActivityLine(locale, entry.activity),
        )}</ul>
      </section>`,
          )}
    </div>`;
  const math = years.some((y) => y.months.some((mo) => mo.entries.some((e) => e.kind === "activity" && hasMath(e.activity.bodyHtml))));
  return layout({ site, locale, title: m.archiveHeading, path: ARCHIVE_PATH, math, section: "archive", bodyClass: "page-archive", body });
}

/** 번역 언어 페이지에서 한국어로 보이는 활동(영어 제목이나 내용이 없음)이면 KR 표시 (설계 16-7, 글과 같은 표시) */
function activityKr(locale: Locale, activity: Pick<ArchiveActivity, "titleLang" | "bodyLang">): Html | "" {
  if (locale === SOURCE_LOCALE || (!activity.titleLang && !activity.bodyLang)) return "";
  return koreanBadge(locale);
}

/** 활동 꼬리표 (비었으면 기본 "활동"/"Activity") */
function activityBadge(locale: Locale, activity: Pick<ArchiveActivity, "label" | "labelLang">): Html {
  return html`<span class="activity-badge"${activity.labelLang ? html` lang="${activity.labelLang}"` : ""}>${activity.label ?? MESSAGES[locale].activityBadge}</span>`;
}

/** 아카이브의 활동 한 줄: 내용이 있으면 <details>(닫힘) 안에, 없으면 한 줄 (설계 15-8) */
function archiveActivityLine(locale: Locale, activity: ArchiveActivity): Html {
  const head = html`<time datetime="${activity.date}">${archiveDate(activity.date)}</time> ${activityBadge(locale, activity)} <span class="archive-activity-title"><span${activity.titleLang ? html` lang="${activity.titleLang}"` : ""}>${activity.title}</span>${activityKr(locale, activity)}</span>`;
  const id = activityAnchor(activity.id);
  if (!activity.bodyHtml) return html`<li class="archive-activity" id="${id}" data-kind="activity"><p class="archive-activity-head">${head}</p></li>`;
  return html`<li class="archive-activity has-body" id="${id}" data-kind="activity"><details class="archive-activity-toggle">
            <summary class="archive-activity-head">${head}</summary>
            <div class="post-body archive-activity-body"${activity.bodyLang ? html` lang="${activity.bodyLang}"` : ""}>${activity.bodyLang && locale !== SOURCE_LOCALE ? html`<p class="activity-untranslated" lang="${locale}">${MESSAGES[locale].activityUntranslated}</p>` : ""}${raw(activity.bodyHtml)}</div>
          </details></li>`;
}

/** 아카이브의 날짜: 연도 카드 안이라 월.일 ("11.08", 한·영 같음, 설계 16-21) */
function archiveDate(date: string): string {
  return `${date.slice(5, 7)}.${date.slice(8, 10)}`;
}

/** 아카이브 프로젝트 줄 (설계 20-5): 시작한 달 · 꼬리표 · 이름(카드와 같은 링크) · 상태 */
function archiveProjectLine(locale: Locale, project: Project): Html {
  const m = MESSAGES[locale];
  const korean = isProjectUntranslated(locale);
  const detail = hasProjectDetail(project) ? localizedPath(locale, projectPath(project.id)) : null;
  const href = detail ?? project.siteUrl ?? project.repoUrl;
  return html`<li class="archive-post is-project" data-kind="project"><time datetime="${project.startedOn}">${m.monthShort(Number(project.startedOn.slice(5, 7)))}</time> <span class="kind-badge kind-project">${raw(PROJECT_ICON)}${m.projectBadge}</span> <span class="archive-post-title">${href ? html`<a href="${href}"${detail ? "" : html` target="_blank" rel="noopener"`}${korean ? html` lang="ko"` : ""}>${project.title}</a>` : project.title}${korean ? koreanBadge(locale) : ""}</span><span class="project-status is-${project.status}">${m.projectStatus[project.status]}</span></li>`;
}

/** 아카이브 꼬리표 아이콘 (설계 16-20, 직접 그림): 글 = 모서리 접힌 종이 + 글줄, 노트 = 왼쪽 스프링 공책 */
const PROJECT_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 4.5h4.5l1.5 1.5h7v7.5h-13z" fill="none" stroke="currentColor" stroke-linejoin="round"></path></svg>';
const POST_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6.3 8.2h4.4M6.3 11h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const TRAVEL_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.5s4.5-4.3 4.5-8a4.5 4.5 0 0 0-9 0c0 3.7 4.5 8 4.5 8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="8" cy="6.5" r="1.7" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
const DAILY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const NOTE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="1.5" width="9.5" height="13" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2.5 4.5h3M2.5 8h3M2.5 11.5h3M8 5.5h3.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

/**
 * 아카이브의 글·노트 한 줄: 일 + 꼬리표(아이콘 + 글/노트) + 제목 (설계 16-20, 시안 A-3)
 * 글은 칠한 꼬리표 + 굵은 제목 → 테두리 꼬리표인 활동보다 눈에 띔. 노트는 옅은 꼬리표.
 * (번역 언어의 미번역 글은 한글 제목 + KR)
 */
function archivePostLine(locale: Locale, date: string, post: PostCardData): Html {
  const m = MESSAGES[locale];
  const korean = isUntranslated(locale, post);
  const kind = kindOf(post);
  // 노트·여행·일상은 옅은 꼬리표 (설계 16-20, 30-3)
  const note = kind !== "post";
  const label = kind === "note" ? m.noteBadge : isLifeKind(kind) ? m.life[kind].nav : m.postBadge;
  const icon = kind === "note" ? NOTE_ICON : kind === "travel" ? TRAVEL_ICON : kind === "daily" ? DAILY_ICON : POST_ICON;
  const badge = html`<span class="kind-badge ${note ? "kind-note" : "kind-post"}">${raw(icon)}${label}</span>`;
  return html`<li class="archive-post${note ? " is-note" : ""}" data-kind="${kind}"><time datetime="${date}">${archiveDate(date)}</time> ${badge} <span class="archive-post-title"><a href="${localizedPath(locale, entryPath(post))}"${korean ? html` lang="ko"` : ""}>${post.title}</a>${korean ? koreanBadge(locale) : ""}</span>${post.tags.length > 0 ? html`<span class="archive-tags">${post.tags.slice(0, 2).map((tag) => `#${tag}`).join(" ")}</span>` : ""}</li>`;
}

// ── 검색 (설계 15-7) ─────────────────────────────────

/** 검색 스크립트 주소 (빌드가 src/site/search-client.ts를 묶어 씀) */
export const SEARCH_SCRIPT = "/assets/search.js";

/**
 * 검색 페이지: 입력 칸 + 결과 자리. 찾기는 검색 스크립트가 (검색 파일 둘을 받아서).
 * 화면 글자·파일 주소는 data-* 로 넘김 (스크립트는 언어를 모름). JS가 없으면 안내 + 아카이브 링크
 */
export function searchPage({ site, locale = SOURCE_LOCALE }: { site: SiteConfig; locale?: Locale }): Html {
  const m = MESSAGES[locale];
  const body = html`
    <h1 class="list-heading">${m.searchHeading}</h1>
    <div class="card page-card search-card">
    <form class="search-form" role="search" action="${localizedPath(locale, SEARCH_PATH)}" method="get"
      data-index="${localizedPath(locale, SEARCH_INDEX_PATH)}" data-body="${localizedPath(locale, SEARCH_BODY_PATH)}"
      data-msg-count="${m.searchCount}" data-msg-more="${m.searchMore}" data-msg-none="${m.searchNone}"
      data-msg-loading="${m.searchLoadingBody}" data-msg-failed="${m.searchFailed}"
      data-badge-activity="${m.activityBadge}" data-badge-note="${m.noteBadge}" data-badge-kr="${m.koreanOnly}" data-badge-kr-title="${m.koreanOnlyTitle}"
      data-group-post="${m.navPosts}" data-group-note="${m.navNotes}" data-group-project="${m.navProjects}" data-group-activity="${m.searchGroupActivities}">
      <label class="visually-hidden" for="search-q">${m.searchLabel}</label>
      <input class="search-input" id="search-q" name="q" type="search" placeholder="${m.searchPlaceholder}" autocomplete="off" autofocus>
    </form>
    <p class="search-status" aria-live="polite"></p>
    <div class="search-results"></div>
    <noscript><p class="empty">${m.searchNeedsJs} <a href="${localizedPath(locale, ARCHIVE_PATH)}">${m.archiveHeading}</a></p></noscript>
    </div>`;
  return layout({ site, locale, title: m.searchHeading, path: SEARCH_PATH, moduleScript: SEARCH_SCRIPT, section: "search", bodyClass: "page-plain", body });
}

// ── 통계 (설계 15-9) ─────────────────────────────────

/**
 * 통계: 왼쪽 숫자 카드·태그 순위, 오른쪽 잔디·달마다 막대·코드 언어 띠 (시안 S-2).
 * 그래프는 모두 HTML·CSS (방문자 JS 없음). 잔디는 좁은 화면에서 가로로 밀어 보는 상자, 처음엔 최근(오른쪽 끝)
 */
export function statsPage({ site, locale = SOURCE_LOCALE, stats }: { site: SiteConfig; locale?: Locale; stats: SiteStats }): Html {
  const m = MESSAGES[locale];
  const n = (value: number) => value.toLocaleString(locale === SOURCE_LOCALE ? "ko-KR" : "en-US");
  const row = (label: string, value: string, unit: string, sub?: string) =>
    html`<div class="stat-row"><dt>${label}</dt><dd><span class="stat-value">${value}</span>${unit ? html`<span class="stat-unit">${unit}</span>` : ""}${sub ? html`<span class="stat-sub">${sub}</span>` : ""}</dd></div>`;
  const monthTotal = (bar: SiteStats["months"][number]) => bar.posts + bar.notes + bar.activities;
  const maxMonth = Math.max(1, ...stats.months.map(monthTotal));
  const pct = (value: number) => `${Math.round((value / maxMonth) * 1000) / 10}%`;
  const body = html`
    <h1 class="list-heading">${m.statsHeading}</h1>
    <div class="stats">
      <aside class="stats-side">
        <section class="card stats-numbers" aria-label="${m.statsHeading}">
          <dl class="stat-list">
            ${row(m.statPosts, n(stats.posts), m.unitCount)}
            ${row(m.statNotes, n(stats.notes), m.unitCount)}
            ${row(m.statActivities, n(stats.activities), m.unitCount)}
            ${row(m.statProjects, n(stats.projects), m.unitCount)}
            ${row(m.statTags, n(stats.tags), m.unitCount)}
            ${row(m.statTranslated, n(stats.translated), `/ ${n(stats.posts + stats.notes)}`)}
            ${stats.days === null ? "" : row(m.statStarted, m.statsDays(stats.days), "", m.statsFirst(formatDay(stats.firstDate!, locale)))}
            ${row(m.statChars, n(stats.chars.total), m.unitChars, m.statCharsSplit(n(stats.chars.posts), n(stats.chars.notes), n(stats.chars.projects)))}
          </dl>
        </section>
        ${stats.topTags.length === 0
          ? ""
          : html`<section class="card stats-tags" aria-labelledby="stats-tags">
          <h2 class="card-heading" id="stats-tags">${m.topTags}</h2>
          <ol class="stats-tag-list">${stats.topTags.map(
            (tag) => html`<li><a class="tag" href="${localizedPath(locale, tagPath(tag.name))}">#${tag.name}</a><span class="count">${n(tag.count)}</span></li>`,
          )}</ol>
        </section>`}
      </aside>

      <div class="stats-main">
        <section class="card stats-grass" aria-labelledby="stats-grass">
          <div class="stats-card-head">
            <h2 class="card-heading" id="stats-grass">${m.grassHeading}</h2>
            <p class="stats-card-sub">${m.grassSummary(stats.grass.blogDays, stats.grass.githubTotal)}</p>
          </div>
          <div class="grass-scroll">
            <div class="grass" role="img" aria-label="${m.grassLabel}">
              <div class="grass-months" aria-hidden="true">${stats.grass.monthStarts.map((month) => html`<span>${month === null ? "" : m.monthShort(month)}</span>`)}</div>
              <div class="grass-weeks">${stats.grass.weeks.map(
                (week) => html`<div class="grass-week">${week.map((day) =>
                  day === null
                    ? html`<span class="grass-day is-future"></span>`
                    : html`<span class="grass-day lv-${day.level}" title="${m.grassTitle(formatDay(day.date, locale), day.posts, day.notes, day.activities, day.github)}"></span>`,
                )}</div>`,
              )}</div>
            </div>
          </div>
          <div class="grass-legend">
            <span><span class="grass-day lv-blog-2"></span> ${m.grassLegendBlog}</span>
            ${stats.grass.githubTotal === null ? "" : html`<span><span class="grass-day lv-gh-2"></span> ${m.grassLegendGithub}</span>`}
            <span class="grass-scale">${m.less} <span class="grass-day lv-none"></span><span class="grass-day lv-blog-1"></span><span class="grass-day lv-blog-2"></span> ${m.more}</span>
          </div>
        </section>

        <section class="card stats-months" aria-labelledby="stats-months">
          <div class="stats-card-head">
            <h2 class="card-heading" id="stats-months">${m.monthlyHeading}</h2>
            <p class="stats-card-sub"><span class="key key-post"></span>${m.statPosts} <span class="key key-note"></span>${m.statNotes} <span class="key key-activity"></span>${m.statActivities} <span class="key-project" aria-hidden="true">◆</span>${m.projectStart}</p>
          </div>
          <ol class="month-bars">${stats.months.map(
            (bar) => html`<li class="month-bar">
              <span class="month-total">${monthTotal(bar) || ""}</span>
              <span class="month-stack" title="${bar.year}-${String(bar.month).padStart(2, "0")} · ${m.statPosts} ${bar.posts} · ${m.statNotes} ${bar.notes} · ${m.statActivities} ${bar.activities}">
                <span class="month-activity" style="height: ${pct(bar.activities)}"></span>
                <span class="month-note" style="height: ${pct(bar.notes)}"></span>
                <span class="month-post" style="height: ${pct(bar.posts)}"></span>
              </span>
              <span class="month-project">${bar.projectStarts.length === 0 ? "" : html`<span title="${m.projectStartTitle(bar.projectStarts)}">◆${bar.projectStarts.length > 1 ? bar.projectStarts.length : ""}</span>`}</span>
              <span class="month-label">${m.monthShort(bar.month)}</span>
            </li>`,
          )}</ol>
        </section>

        <section class="card stats-langs" aria-labelledby="stats-langs">
          <h2 class="card-heading" id="stats-langs">${m.languagesHeading}</h2>
          ${stats.languages.length === 0
            ? html`<p class="empty">${m.languagesEmpty}</p>`
            : html`<div class="lang-bar" aria-hidden="true">${stats.languages.map(
                (lang, i) => html`<span class="lang-${lang.name === null ? "other" : i + 1}" style="width: ${lang.percent}%"></span>`,
              )}</div>
          <ul class="lang-list">${stats.languages.map(
            (lang, i) => html`<li><span class="lang-dot lang-${lang.name === null ? "other" : i + 1}"></span>${lang.name ?? m.languagesOther} <span class="count">${lang.percent}%</span></li>`,
          )}</ul>`}
        </section>
      </div>
    </div>`;
  return layout({ site, locale, title: m.statsHeading, path: STATS_PATH, section: "stats", bodyClass: "page-stats", body });
}

// ── 없는 주소 ────────────────────────────────────────

/** 404 하나를 모든 언어가 같이 쓴다 (정적 파일 규칙상 하나뿐) → 두 언어 문구를 함께 */
export function notFoundPage({ site }: { site: SiteConfig }): Html {
  const body = html`
    <h1 class="list-heading">페이지를 찾을 수 없어요</h1>
    <div class="card page-card">
    <p>주소가 바뀌었거나 지워진 글일 수 있어요. <a href="/">글 목록으로</a></p>
    <p lang="en">Page not found. The address may have changed or the post was removed. <a href="${localizedPath("en", "/")}">Back to posts</a></p>
    </div>`;
  return layout({ site, title: "페이지를 찾을 수 없어요", path: "/404", noindex: true, singleLanguage: true, bodyClass: "page-plain", body });
}

// ── 도우미 ──────────────────────────────────────────

/** "/posts/1" → "https://taerim.page/posts/1". 이미 절대 주소면 그대로 */
export function absoluteUrl(site: SiteConfig, path: string): string {
  return /^https?:\/\//.test(path) ? path : `${site.url}${path}`;
}

// ── 프로젝트 (설계 18, 시안 P-1) ──────────────────────

const GITHUB_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"></path></svg>';
const SITE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"></path></svg>';

/** 공개 사이트 프로젝트 목록: 카드 2열(좁으면 1열), 카드 = 그림(3:1) → 이름 → 소개 → 상태·기간·링크 → 태그 */
export function projectsPage({
  site,
  locale = SOURCE_LOCALE,
  projects,
  imageSizes,
  tag,
  tagNav,
}: {
  site: SiteConfig;
  locale?: Locale;
  /** 보일 것만, 보일 순서대로 */
  projects: readonly Project[];
  imageSizes?: ReadonlyMap<string, ImageSize>;
  /** 프로젝트 탭 안 태그 페이지 (설계 19, /projects/tags/…) */
  tag?: string;
  tagNav?: TagNav;
}): Html {
  const m = MESSAGES[locale];
  const body = html`
    ${tag === undefined ? html`<h1 class="list-heading">${m.projectsHeading}</h1>` : tagHead(locale, "projects", m.projectsHeading, tag, tagNav)}
    ${projects.length === 0
      ? html`<div class="card page-card"><p class="empty">${m.emptyProjects}</p></div>`
      : html`<div class="project-grid">${projects.map((project) => projectCard(site, locale, project, imageSizes))}</div>`}`;
  const heading = tag === undefined ? null : `#${tag}`;
  return layout({
    site,
    locale,
    title: heading ?? m.projectsHeading,
    description: heading === null ? undefined : m.tagDescription(heading),
    path: tag === undefined ? PROJECTS_PATH : scopedTagPath("projects", tag),
    section: "projects",
    bodyClass: "page-projects",
    body,
  });
}

/** 프로젝트 카드 (설계 18). small = 홈 최근 프로젝트 블록 안 (제목 h3) */
function projectCard(site: SiteConfig, locale: Locale, project: Project, imageSizes?: ReadonlyMap<string, ImageSize>, { small = false }: { small?: boolean } = {}): Html {
  const m = MESSAGES[locale];
  const src = project.thumbnail || site.defaultThumbnail;
  const size = imageSizes?.get(src);
  // 번역은 아직 없음 → 영어 페이지는 한글 그대로 + KR
  const korean = isProjectUntranslated(locale);
  const lang = korean ? html` lang="ko"` : "";
  // 본문이 있으면 상세 페이지 (설계 18-7), 없으면 이름 링크 = 사이트, 없으면 GitHub
  const detail = hasProjectDetail(project) ? localizedPath(locale, projectPath(project.id)) : null;
  const main = project.siteUrl ?? project.repoUrl;
  const external = (href: string, label: string, icon: string) =>
    html`<a class="project-link" href="${href}" target="_blank" rel="noopener" aria-label="${project.title} ${label}" title="${label}">${raw(icon)}</a>`;
  const name = html`${detail ? html`<a href="${detail}">${project.title}</a>` : main ? html`<a href="${main}" target="_blank" rel="noopener">${project.title}</a>` : project.title}${korean ? koreanBadge(locale) : ""}`;
  const image = html`<img src="${src}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""} loading="lazy">`;
  return html`<article class="card project-card${small ? " is-small" : ""}">
        ${detail ? html`<a class="project-image" href="${detail}" tabindex="-1" aria-hidden="true">${image}</a>` : html`<div class="project-image">${image}</div>`}
        <div class="project-text">
          ${small ? html`<h3 class="project-title"${lang}>${name}</h3>` : html`<h2 class="project-title"${lang}>${name}</h2>`}
          ${project.summary ? html`<p class="project-summary"${lang}>${project.summary}</p>` : ""}
          <div class="project-meta">
            <span class="project-status is-${project.status}">${m.projectStatus[project.status]}</span>
            <span class="project-period">${m.projectPeriod(project.startedOn, project.endedOn)}</span>
            <span class="project-links">${project.repoUrl ? external(project.repoUrl, "GitHub", GITHUB_ICON) : ""}${project.siteUrl ? external(project.siteUrl, m.projectSite, SITE_ICON) : ""}</span>
          </div>
          ${project.tags.length > 0
            ? html`<p class="project-tags tag-clamp" data-lines="2">${project.tags.map((tag) => html`<a class="tag" href="${localizedPath(locale, scopedTagPath("projects", tag))}">#${tag}</a>`)}</p>`
            : ""}
        </div>
      </article>`;
}

// ── 태그 모두 보기 (설계 19, 시안 T-1) ──────────────────

/** 모두 보기에 보일 글 수 (넘치면 글 탭 태그 페이지로) */
export const TAG_ALL_POST_COUNT = 10;

/**
 * /tags/{태그}: 글 → 노트 → 프로젝트 (있는 것만). 홈 태그 카드·태그 모음에서 옴.
 * 태그 링크는 모두 보기끼리 (상위·하위), 각 항목의 태그는 그 항목의 탭 안으로
 */
export function tagAllPage({
  site,
  locale = SOURCE_LOCALE,
  tag,
  tagNav,
  posts,
  postTotal,
  notes,
  projects,
  life,
  imageSizes,
}: {
  site: SiteConfig;
  locale?: Locale;
  tag: string;
  tagNav?: TagNav;
  /** 글 최신 TAG_ALL_POST_COUNT개까지 */
  posts: PostCardData[];
  /** 그 태그 글 전체 수 */
  postTotal: number;
  notes: PostCardData[];
  projects: readonly Project[];
  /** Life 태그면 여행·일상 (설계 30-4): 최신 TAG_ALL_POST_COUNT개까지 + 전체 수 */
  life?: Partial<Record<LifeKind, { posts: PostCardData[]; total: number }>>;
  imageSizes?: ReadonlyMap<string, ImageSize>;
}): Html {
  const m = MESSAGES[locale];
  const heading = `#${tag}`;
  const lifeSection = (kind: LifeKind) => {
    const part = life?.[kind];
    if (!part || part.posts.length === 0) return "";
    return html`<section class="card list-card tag-all-section" aria-labelledby="tag-all-${kind}">
      <h2 class="card-heading" id="tag-all-${kind}">${m.life[kind].nav}${count(part.total)}</h2>
      <ul class="post-rows">${part.posts.map((post) => postRow(locale, post, imageSizes))}</ul>
      ${part.total > part.posts.length ? html`<p class="card-more"><a href="${localizedPath(locale, scopedTagPath(kind, tag))}">${m.moreInLifeTab(m.life[kind].nav, tag)}</a></p>` : ""}
    </section>`;
  };
  const count = (n: number) => html` <span class="count">${n}</span>`;
  const body = html`
    ${tagHead(locale, null, heading, tag, tagNav)}
    ${posts.length === 0
      ? ""
      : html`<section class="card list-card tag-all-section" aria-labelledby="tag-all-posts">
      <h2 class="card-heading" id="tag-all-posts">${m.navPosts}${count(postTotal)}</h2>
      <ul class="post-rows">${posts.map((post) => postRow(locale, post, imageSizes))}</ul>
      ${postTotal > posts.length ? html`<p class="card-more"><a href="${localizedPath(locale, scopedTagPath("posts", tag))}">${m.morePostsInTab(tag)}</a></p>` : ""}
    </section>`}
    ${notes.length === 0
      ? ""
      : html`<section class="card list-card tag-all-section" aria-labelledby="tag-all-notes">
      <h2 class="card-heading" id="tag-all-notes">${m.navNotes}${count(notes.length)}</h2>
      ${noteLines(locale, notes, { tags: false })}
    </section>`}
    ${projects.length === 0
      ? ""
      : html`<section class="card list-card tag-all-section" aria-labelledby="tag-all-projects">
      <h2 class="card-heading" id="tag-all-projects">${m.navProjects}${count(projects.length)}</h2>
      <ul class="tag-project-lines">${projects.map((project) => tagProjectLine(site, locale, project, imageSizes))}</ul>
    </section>`}
    ${lifeSection("travel")}
    ${lifeSection("daily")}`;
  return layout({ site, locale, title: heading, description: m.tagDescription(heading), path: tagPath(tag), bodyClass: "page-plain", body });
}

/** 모두 보기의 프로젝트 한 줄: 작은 3:1 그림 · 이름 · 상태 · 기간 */
function tagProjectLine(site: SiteConfig, locale: Locale, project: Project, imageSizes?: ReadonlyMap<string, ImageSize>): Html {
  const m = MESSAGES[locale];
  const src = project.thumbnail || site.defaultThumbnail;
  const size = imageSizes?.get(src);
  const korean = isProjectUntranslated(locale);
  const main = hasProjectDetail(project) ? localizedPath(locale, projectPath(project.id)) : (project.siteUrl ?? project.repoUrl);
  const external = !hasProjectDetail(project);
  return html`<li>
        <span class="tag-project-thumb"><img src="${src}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""} loading="lazy"></span>
        <span class="tag-project-name"${korean ? html` lang="ko"` : ""}>${main ? html`<a href="${main}"${external ? html` target="_blank" rel="noopener"` : ""}>${project.title}</a>` : project.title}${korean ? koreanBadge(locale) : ""}</span>
        <span class="project-status is-${project.status}">${m.projectStatus[project.status]}</span>
        <span class="project-period">${m.projectPeriod(project.startedOn, project.endedOn)}</span>
      </li>`;
}

// ── 프로젝트 상세 (설계 18-7) ─────────────────────────

/** 본문이 있으면 상세 페이지가 있음 */
export function hasProjectDetail(project: Project): boolean {
  return project.body.trim() !== "";
}

/**
 * /projects/{id}: 위 정보(3:1 그림 · 이름 · 소개 · 상태·기간·링크 · 태그) + 본문(목차) + 같은 태그 글·노트.
 * 번역은 아직 없음 → 영어 페이지는 한글 그대로(lang="ko") + KR, 검색 엔진 제외(noindex 메타는 여기서, sitemap에서 빼는 건 빌드가)
 */
export function projectPage({
  site,
  locale = SOURCE_LOCALE,
  project,
  bodyHtml,
  toc,
  related,
  imageSizes,
}: {
  site: SiteConfig;
  locale?: Locale;
  project: Project;
  bodyHtml: string;
  toc: TocItem[];
  /** 같은 태그의 공개 글·노트 (최신부터) */
  related: PostCardData[];
  imageSizes?: ReadonlyMap<string, ImageSize>;
}): Html {
  const m = MESSAGES[locale];
  const korean = isProjectUntranslated(locale);
  const src = project.thumbnail || site.defaultThumbnail;
  const size = imageSizes?.get(src);
  const link = (href: string, label: string, icon: string) =>
    html`<a class="project-link has-label" href="${href}" target="_blank" rel="noopener">${raw(icon)}<span>${label}</span></a>`;
  const main = html`<article class="post card project-detail"${korean ? html` lang="ko"` : ""}>
        <div class="project-image"><img src="${src}" alt=""${size ? html` width="${size.width}" height="${size.height}"` : ""}></div>
        <div class="post-inner">
          <header class="post-header">
            <h1 class="post-title">${project.title}${korean ? koreanBadge(locale, { inKorean: true }) : ""}</h1>
            ${project.summary ? html`<p class="post-summary">${project.summary}</p>` : ""}
            <div class="project-meta">
              <span class="project-status is-${project.status}"${korean ? html` lang="${locale}"` : ""}>${m.projectStatus[project.status]}</span>
              <span class="project-period"${korean ? html` lang="${locale}"` : ""}>${m.projectPeriod(project.startedOn, project.endedOn)}</span>
              <span class="project-links">${project.repoUrl ? link(project.repoUrl, "GitHub", GITHUB_ICON) : ""}${project.siteUrl ? link(project.siteUrl, m.projectSite, SITE_ICON) : ""}</span>
            </div>
            ${project.tags.length > 0 ? html`<p class="project-tags">${project.tags.map((tag) => html`<a class="tag" href="${localizedPath(locale, scopedTagPath("projects", tag))}">#${tag}</a>`)}</p>` : ""}
          </header>
          <div class="post-body">
${raw(bodyHtml)}
          </div>
        </div>
      </article>
      ${related.length === 0
        ? ""
        : html`<section class="card list-card project-related" aria-labelledby="project-related">
        <h2 class="card-heading" id="project-related">${m.relatedEntries}</h2>
        ${noteLines(locale, related, { tags: false })}
      </section>`}`;
  return layout({
    site,
    locale,
    title: project.title,
    description: project.summary ?? undefined,
    path: projectPath(project.id),
    image: project.thumbnail,
    type: "article",
    math: hasMath(bodyHtml),
    // 번역이 없어 영어 페이지는 한글 그대로 → 검색 엔진 제외 (미번역 글과 같음)
    noindex: korean,
    // 한국어 페이지도 영어본이 없다고 알림 (hreflang 안 넣음)
    alternates: [SOURCE_LOCALE],
    bodyClass: "page-post",
    section: "projects",
    body: postLayout(locale, toc, main),
  });
}
