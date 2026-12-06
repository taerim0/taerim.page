/**
 * 공개 사이트 언어 (설계 12-11).
 * 한국어가 원문, 번역 언어(TRANSLATION_LANGS)는 주소 앞에 /{언어}를 붙인 같은 페이지들로 만든다.
 * 화면 글자는 모두 이 사전에서 꺼낸다 (템플릿에 글자를 직접 쓰지 않음).
 */
import { TRANSLATION_LANGS } from "../translations/types.ts";
import type { TranslationLang } from "../translations/types.ts";

/** 사이트 언어. 코드는 <html lang>·hreflang 값과 같다 */
export type Locale = "ko" | TranslationLang;

/** 원문 언어 */
export const SOURCE_LOCALE = "ko" satisfies Locale;

/** 모든 언어 (원문 먼저) — 언어 선택 순서 */
export const LOCALES: readonly Locale[] = [SOURCE_LOCALE, ...TRANSLATION_LANGS];

/**
 * 같은 페이지의 그 언어 주소. 한국어는 그대로, 번역 언어는 앞에 /{언어}
 * 예) ("en", "/") → "/en", ("en", "/posts/7") → "/en/posts/7", ("ko", "/tags") → "/tags"
 */
export function localizedPath(locale: Locale, path: string): string {
  if (locale === SOURCE_LOCALE) return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/** 화면 글자 */
export interface Messages {
  /** 언어 선택에 보일 이름 (그 언어로) */
  languageName: string;
  languageLabel: string;
  navPosts: string;
  postListTitle: string;
  emptyPosts: string;
  emptyTags: string;
  /** 태그 탭 검색 (설계 26). {n} = 남은 수, {t} = 전체 수 (스크립트가 바꿈) */
  tagSearchPlaceholder: string;
  tagSearchAll: string;
  tagSearchSome: string;
  tagSearchEmpty: string;
  tagSearchPosts: string;
  tagsHeading: string;
  pageSuffix: (page: number) => string;
  tagDescription: (heading: string) => string;
  prev: string;
  next: string;
  pagerLabel: string;
  /** 글 목록 왼쪽 카드 (설계 16-9) */
  browseByTag: string;
  byYear: string;
  allShort: string;
  allTags: string;
  /** 홈 태그 카드 아래 (설계 25) */
  homeAllTags: (count: number) => string;
  toc: string;
  /** 번역 언어 목록에서 아직 번역 안 된 글 표시 */
  koreanOnly: string;
  koreanOnlyTitle: string;
  /** 아카이브에서 펼친 활동 내용이 한국어일 때 맨 위 한 줄 (설계 16-7, 번역 언어에만) */
  activityUntranslated: string;
  /** 라이트/다크 바꾸기 버튼 (설계 13-7) */
  themeToggle: string;
  /** 번역 안 된 글 팝업 (번역 언어에만 쓰임) */
  untranslatedTitle: string;
  readInKorean: string;
  backToPosts: string;
  /** 홈 (설계 15-4) */
  latestPosts: string;
  allPosts: string;
  profileLabel: string;
  /** 이메일 앞 글자 "Contact" (링크 없이 글로만, 2026-11-11) */
  contact: string;
  /** 아카이브·활동 (설계 15-5, 15-8) */
  navArchive: string;
  archiveHeading: string;
  archiveYears: string;
  monthName: (month: number) => string;
  /** 아카이브 줄의 날짜 (달은 따로 보이므로 일만, 설계 16-6) */
  dayOfMonth: (day: number) => string;
  /** 통계 탭 (설계 15-9) */
  navStats: string;
  /** 노트 (설계 17) */
  navNotes: string;
  /** 프로젝트 (설계 18) */
  navProjects: string;
  /** Life 종류 (설계 29): 상단바·목록 제목·빈 목록·이전 다음 */
  life: Record<"travel" | "daily", { nav: string; empty: string; prev: string; next: string }>;
  /** 상단바 B (설계 30-1): 상자 안 짧은 설명 */
  navPostsDesc: string;
  /** 홈 Life 구역 (설계 30-2) */
  homeLifeHeading: string;
  homeLifeMore: Record<"travel" | "daily", string>;
  navNotesDesc: string;
  projectsHeading: string;
  emptyProjects: string;
  projectStatus: Record<"active" | "done" | "paused", string>;
  projectSite: string;
  /** 기간 "2026.11 ~" / "Nov 2026 ~" (끝이 없으면 진행 중) */
  projectPeriod: (start: string, end: string | null) => string;
  /** 홈 최근 프로젝트 (설계 19) */
  recentProjects: string;
  allProjects: string;
  /** 탭 안 태그 페이지 → 모두 보기 (설계 19) */
  viewAllKinds: string;
  /** 아카이브 프로젝트 줄 꼬리표 (설계 20-5, 날짜 칸은 monthShort) */
  projectBadge: string;
  /** 아카이브 보일 것 고르기 (설계 20-6) */
  archiveFilterLabel: string;
  archiveFilterEmpty: string;
  /** 검색 블록 제목 (설계 20-4) */
  searchGroupActivities: string;
  /** 프로젝트 상세 페이지 아래 같은 태그 글·노트 (설계 18-7) */
  relatedEntries: string;
  /** 모두 보기 페이지: 글이 넘칠 때 글 탭으로 */
  morePostsInTab: (tag: string) => string;
  /** 모아 보기의 여행·일상 칸 (설계 30-4) */
  moreInLifeTab: (kind: string, tag: string) => string;
  noteListTitle: string;
  recentNotes: string;
  allNotes: string;
  noteBadge: string;
  /** 아카이브 글 꼬리표 (설계 16-20) */
  postBadge: string;
  emptyNotes: string;
  statsHeading: string;
  statPosts: string;
  statNotes: string;
  statActivities: string;
  statProjects: string;
  statTags: string;
  statTranslated: string;
  statStarted: string;
  statChars: string;
  /** 쓴 글자 아래 나눔 (설계 24) */
  statCharsSplit: (posts: string, notes: string, projects: string) => string;
  /** 숫자 뒤 단위 ("개" / "") */
  unitCount: string;
  unitChars: string;
  statsDays: (days: number) => string;
  statsFirst: (date: string) => string;
  topTags: string;
  grassHeading: string;
  grassLabel: string;
  grassLegendBlog: string;
  grassLegendGithub: string;
  grassSummary: (blogDays: number, github: number | null) => string;
  /** 잔디 칸 설명 (마우스를 올리면) */
  grassTitle: (date: string, posts: number, notes: number, activities: number, github: number | null) => string;
  less: string;
  more: string;
  monthlyHeading: string;
  monthShort: (month: number) => string;
  /** 달마다 범례 ◆ (설계 24) */
  projectStart: string;
  /** ◆에 마우스를 올리면 */
  projectStartTitle: (names: readonly string[]) => string;
  languagesHeading: string;
  languagesOther: string;
  languagesEmpty: string;
  activityBadge: string;
  recentActivities: string;
  viewArchive: string;
  /** 이전·다음 글 (설계 15-6) */
  postNavLabel: string;
  /** 조회 수 (설계 2-2) */
  views: (n: number) => string;
  /** 반응·댓글 (설계 2-1) */
  commentsHeading: string;
  commentsNeedJs: string;
  prevPost: string;
  nextPost: string;
  /** 검색 (설계 15-7) */
  navSearch: string;
  searchHeading: string;
  searchLabel: string;
  searchPlaceholder: string;
  /** 검색 스크립트가 쓰는 글자 ({n} = 개수) */
  searchCount: string;
  searchMore: string;
  searchNone: string;
  searchLoadingBody: string;
  searchFailed: string;
  searchNeedsJs: string;
}

export const MESSAGES: Record<Locale, Messages> = {
  ko: {
    languageName: "한국어",
    languageLabel: "언어",
    navPosts: "글",
    postListTitle: "글 목록",
    emptyPosts: "아직 글이 없어요.",
    emptyTags: "아직 태그가 없어요.",
    tagSearchPlaceholder: "태그 찾기",
    tagSearchAll: "전체 {t}개",
    tagSearchSome: "{n}개 / 전체 {t}개",
    tagSearchEmpty: "맞는 태그가 없어요.",
    tagSearchPosts: "글 검색에서 찾아보기 →",
    tagsHeading: "태그",
    pageSuffix: (page) => ` (${page}쪽)`,
    tagDescription: (heading) => `${heading} 태그가 붙은 글`,
    prev: "‹ 이전",
    next: "다음 ›",
    pagerLabel: "페이지",
    browseByTag: "태그",
    byYear: "연도",
    allShort: "전체",
    allTags: "모든 태그 →",
    homeAllTags: (count) => `태그 ${count.toLocaleString("ko-KR")}개 모두 보기 →`,
    toc: "목차",
    koreanOnly: "KR",
    koreanOnlyTitle: "아직 번역되지 않은 글 (한국어)",
    activityUntranslated: "아직 번역되지 않았어요 — 한국어로 보여요.",
    themeToggle: "다크 모드",
    untranslatedTitle: "아직 번역되지 않은 글입니다.",
    readInKorean: "한국어로 읽기",
    backToPosts: "홈으로",
    latestPosts: "최신 글",
    allPosts: "전체 글 보기 →",
    profileLabel: "소개",
    contact: "Contact",
    navArchive: "아카이브",
    archiveHeading: "아카이브",
    archiveYears: "연도",
    monthName: (month) => `${month}월`,
    dayOfMonth: (day) => `${day}일`,
    navStats: "통계",
    navNotes: "노트",
    navProjects: "프로젝트",
    life: {
      travel: { nav: "여행", empty: "아직 여행 글이 없어요.", prev: "← 이전 여행", next: "다음 여행 →" },
      daily: { nav: "일상", empty: "아직 일상 글이 없어요.", prev: "← 이전 일상", next: "다음 일상 →" },
    },
    navPostsDesc: "다른 사람이 읽는 글",
    homeLifeHeading: "최근 Life 글",
    homeLifeMore: { travel: "모든 여행 →", daily: "모든 일상 →" },
    navNotesDesc: "공부 정리",
    projectsHeading: "프로젝트",
    emptyProjects: "아직 프로젝트가 없어요.",
    projectStatus: { active: "진행 중", done: "끝남", paused: "쉬는 중" },
    projectSite: "사이트",
    recentProjects: "최근 프로젝트",
    allProjects: "프로젝트 전체 보기 →",
    viewAllKinds: "전체 보기 →",
    relatedEntries: "관련 글·노트",
    projectBadge: "프로젝트",
    archiveFilterLabel: "보일 것",
    archiveFilterEmpty: "고른 종류가 없어요.",
    searchGroupActivities: "활동",
    morePostsInTab: (tag) => `글 탭에서 #${tag} 더 보기 →`,
    moreInLifeTab: (kind, tag) => `${kind} 탭에서 #${tag} 더 보기 →`,
    projectPeriod: (start, end) => {
      const dot = (month: string) => month.replace("-", ".");
      if (!end) return `${dot(start)} ~`;
      return start.slice(0, 4) === end.slice(0, 4) ? `${dot(start)} ~ ${end.slice(5)}` : `${dot(start)} ~ ${dot(end)}`;
    },
    noteListTitle: "노트",
    recentNotes: "최근 노트",
    allNotes: "노트 전체 보기 →",
    noteBadge: "노트",
    postBadge: "글",
    emptyNotes: "아직 노트가 없어요.",
    statsHeading: "통계",
    statPosts: "글",
    statNotes: "노트",
    statActivities: "활동",
    statProjects: "프로젝트",
    statTags: "태그",
    statTranslated: "번역",
    statStarted: "블로그 시작",
    statChars: "쓴 글자",
    statCharsSplit: (posts, notes, projects) => `글 ${posts} · 노트 ${notes} · 프로젝트 ${projects}`,
    unitCount: "개",
    unitChars: "자",
    statsDays: (days) => `${days.toLocaleString("ko-KR")}일째`,
    statsFirst: (date) => `첫 글 ${date}`,
    topTags: "태그 순위",
    grassHeading: "잔디 · 최근 1년",
    grassLabel: "최근 1년 동안 날마다 쓴 글·노트·활동과 GitHub 기여",
    grassLegendBlog: "글·노트·활동 쓴 날",
    grassLegendGithub: "GitHub 기여",
    grassSummary: (days, github) => `글·노트·활동 쓴 날 ${days}일${github === null ? "" : ` · GitHub 기여 ${github.toLocaleString("ko-KR")}`}`,
    grassTitle: (date, posts, notes, activities, github) => `${date} · 글 ${posts} · 노트 ${notes} · 활동 ${activities}${github === null ? "" : ` · GitHub ${github}`}`,
    less: "적음",
    more: "많음",
    monthlyHeading: "달마다 · 최근 12달",
    monthShort: (month) => `${month}월`,
    projectStart: "프로젝트 시작",
    projectStartTitle: (names) => `프로젝트 시작: ${names.join(", ")}`,
    languagesHeading: "코드 블록 언어",
    languagesOther: "그 밖",
    languagesEmpty: "아직 언어가 적힌 코드 블록이 없어요.",
    activityBadge: "활동",
    recentActivities: "최근 활동",
    viewArchive: "아카이브 전체 보기 →",
    postNavLabel: "이전·다음 글",
    commentsHeading: "반응·댓글",
    views: (n) => `조회 ${n.toLocaleString("ko-KR")}`,
    commentsNeedJs: "반응·댓글은 JavaScript가 필요해요. 토론은 여기서 볼 수 있어요:",
    prevPost: "← 이전 글",
    nextPost: "다음 글 →",
    navSearch: "검색",
    searchHeading: "검색",
    searchLabel: "찾을 말",
    searchPlaceholder: "제목·태그·내용으로 찾기",
    searchCount: "{n}개 찾았어요",
    searchMore: "{n}개 찾았어요 (앞의 50개만 보여요. 낱말을 더 넣어 보세요)",
    searchNone: "찾은 글이 없어요.",
    searchLoadingBody: "본문 불러오는 중… (지금은 제목·태그·요약에서만 찾았어요)",
    searchFailed: "검색 파일을 불러오지 못했어요. 새로고침해 보세요.",
    searchNeedsJs: "검색은 JavaScript가 필요해요.",
  },
  en: {
    languageName: "English",
    languageLabel: "Language",
    navPosts: "Posts",
    postListTitle: "Posts",
    emptyPosts: "No posts yet.",
    emptyTags: "No tags yet.",
    tagSearchPlaceholder: "Find a tag",
    tagSearchAll: "{t} tags",
    tagSearchSome: "{n} of {t}",
    tagSearchEmpty: "No matching tags.",
    tagSearchPosts: "Search posts →",
    tagsHeading: "Tags",
    pageSuffix: (page) => ` (page ${page})`,
    tagDescription: (heading) => `Posts tagged ${heading}`,
    prev: "‹ Prev",
    next: "Next ›",
    pagerLabel: "Pages",
    browseByTag: "Tags",
    byYear: "Years",
    allShort: "All",
    allTags: "All tags →",
    homeAllTags: (count) => `All ${count.toLocaleString("en-US")} tags →`,
    toc: "Contents",
    koreanOnly: "KR",
    koreanOnlyTitle: "Not translated yet (Korean only)",
    activityUntranslated: "Not translated yet — shown in Korean.",
    themeToggle: "Dark mode",
    untranslatedTitle: "This post hasn't been translated yet.",
    readInKorean: "Read in Korean",
    backToPosts: "Go to homepage",
    latestPosts: "Latest posts",
    allPosts: "All posts →",
    profileLabel: "About",
    contact: "Contact",
    navArchive: "Archive",
    archiveHeading: "Archive",
    archiveYears: "Years",
    monthName: (month) => new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1, 1))),
    dayOfMonth: (day) => String(day),
    navStats: "Stats",
    navNotes: "Notes",
    navProjects: "Projects",
    life: {
      travel: { nav: "Travel", empty: "No travel posts yet.", prev: "← Previous", next: "Next →" },
      daily: { nav: "Daily", empty: "No daily posts yet.", prev: "← Previous", next: "Next →" },
    },
    navPostsDesc: "Write-ups",
    homeLifeHeading: "Recent Life posts",
    homeLifeMore: { travel: "All travel →", daily: "All daily →" },
    navNotesDesc: "Study notes",
    projectsHeading: "Projects",
    emptyProjects: "No projects yet.",
    projectStatus: { active: "Active", done: "Done", paused: "Paused" },
    projectSite: "Site",
    recentProjects: "Recent projects",
    allProjects: "All projects →",
    viewAllKinds: "View all →",
    relatedEntries: "Related posts and notes",
    projectBadge: "Project",
    archiveFilterLabel: "Show",
    archiveFilterEmpty: "Nothing selected.",
    searchGroupActivities: "Activities",
    morePostsInTab: (tag) => `More #${tag} posts →`,
    moreInLifeTab: (kind, tag) => `More #${tag} in ${kind} →`,
    projectPeriod: (start, end) => {
      const name = (month: string) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2000, Number(month.slice(5)) - 1, 1)));
      if (!end) return `${name(start)} ${start.slice(0, 4)} ~`;
      return start.slice(0, 4) === end.slice(0, 4) ? `${name(start)} ~ ${name(end)} ${end.slice(0, 4)}` : `${name(start)} ${start.slice(0, 4)} ~ ${name(end)} ${end.slice(0, 4)}`;
    },
    noteListTitle: "Notes",
    recentNotes: "Recent notes",
    allNotes: "All notes →",
    noteBadge: "Note",
    postBadge: "Post",
    emptyNotes: "No notes yet.",
    statsHeading: "Stats",
    statPosts: "Posts",
    statNotes: "Notes",
    statActivities: "Activities",
    statProjects: "Projects",
    statTags: "Tags",
    statTranslated: "Translated",
    statStarted: "Blogging for",
    statChars: "Characters written",
    statCharsSplit: (posts, notes, projects) => `Posts ${posts} · Notes ${notes} · Projects ${projects}`,
    unitCount: "",
    unitChars: "",
    statsDays: (days) => `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`,
    statsFirst: (date) => `First post ${date}`,
    topTags: "Top tags",
    grassHeading: "Activity · last year",
    grassLabel: "Posts, notes, activities and GitHub contributions per day over the last year",
    grassLegendBlog: "Days with posts, notes or activities",
    grassLegendGithub: "GitHub contributions",
    grassSummary: (days, github) => `${days} ${days === 1 ? "day" : "days"} with posts, notes or activities${github === null ? "" : ` · ${github.toLocaleString("en-US")} GitHub contributions`}`,
    grassTitle: (date, posts, notes, activities, github) => `${date} · ${posts} posts · ${notes} notes · ${activities} activities${github === null ? "" : ` · ${github} on GitHub`}`,
    less: "Less",
    more: "More",
    monthlyHeading: "By month · last 12 months",
    monthShort: (month) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1, 1))),
    projectStart: "Project started",
    projectStartTitle: (names) => `Project started: ${names.join(", ")}`,
    languagesHeading: "Code block languages",
    languagesOther: "Other",
    languagesEmpty: "No code blocks with a language yet.",
    activityBadge: "Activity",
    recentActivities: "Recent activity",
    viewArchive: "View full archive →",
    postNavLabel: "Previous and next posts",
    commentsHeading: "Reactions & comments",
    views: (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "view" : "views"}`,
    commentsNeedJs: "Reactions and comments need JavaScript. You can read the discussions here:",
    prevPost: "← Previous",
    nextPost: "Next →",
    navSearch: "Search",
    searchHeading: "Search",
    searchLabel: "Search for",
    searchPlaceholder: "Search titles, tags and content",
    searchCount: "{n} found",
    searchMore: "{n} found (showing the first 50 — try adding more words)",
    searchNone: "Nothing found.",
    searchLoadingBody: "Loading post bodies… (searched titles, tags and summaries only so far)",
    searchFailed: "Couldn't load the search data. Try reloading.",
    searchNeedsJs: "Search needs JavaScript.",
  },
};

/** 날짜 형식 (서울 시간 기준, 빌드하는 컴퓨터의 시간대와 상관없이) */
const DATE_FORMATS: Record<Locale, Intl.DateTimeFormat> = {
  // sv-SE = 2026-11-08 모양
  ko: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }),
  en: new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", year: "numeric", month: "short", day: "numeric" }),
};

/** 한국 날짜(YYYY-MM-DD) → 그 언어 날짜 글자 ("2026-11-08" / "Nov 8, 2026") */
export function formatDay(day: string, locale: Locale = SOURCE_LOCALE): string {
  return formatDate(`${day}T12:00:00+09:00`, locale);
}

/** ISO 시각 → "2026-11-08" / "Nov 8, 2026" */
export function formatDate(iso: string, locale: Locale = SOURCE_LOCALE): string {
  return DATE_FORMATS[locale].format(new Date(iso));
}

/**
 * 공개 사이트의 유일한 스크립트 (<head> 끝에 그대로, 화면을 그리기 전에 실행되어 깜빡임 없음)
 *
 * 언어 기억·자동 이동 (설계 12-11)
 * - 머리글 언어 선택(data-set-lang)을 누르면 그 언어를 기억
 * - 기억한 언어가 이 페이지 언어와 다르면 같은 페이지의 그 언어 주소(<html data-path-{언어}>)로 바로 이동
 * - 주소에 ?lang= 이 있으면 이동하지 않음 (미번역 팝업의 [한국어로 읽기] 등 한 번만 다른 언어로 볼 때)
 * - 저장이 막힌 브라우저는 아무것도 안 함. 봇은 이동을 따라가지 않음
 *
 * 코드 복사 (설계 13-6)
 * - <html>에 js 표시 → CSS가 복사 버튼을 보여 줌 (JS가 꺼지면 버튼이 안 보임)
 * - 복사 버튼을 누르면 코드 블록의 줄마다 .code-text, 지운 줄(.line-del)은 빼고 클립보드에 → 잠깐 data-copied
 *   (관리자 미리보기 admin-ui/assets/code-blocks.js와 같은 규칙)
 *
 * 라이트/다크 (설계 13-7)
 * - 기본은 기기 설정 (CSS의 prefers-color-scheme). 머리글 버튼(data-theme-toggle)을 누르면 반대 모드로 바꾸고 기억
 * - 기억한 모드는 그리기 전에 <html data-theme="light|dark">로 → 깜빡임 없음. CSS가 data-theme을 기기 설정보다 먼저 봄
 * - 버튼의 aria-pressed = 지금 다크인지
 * - 버튼으로 바꿀 때 물결 (설계 16-19): View Transitions로 화면을 찍어 두고 바꾼 뒤, 다크 쪽 화면을 물결 모양 clip-path로 자름
 *   라이트→다크 = 새 화면(다크)이 아래에서 차오름, 다크→라이트 = 옛 화면(다크)이 위에서부터 빠짐. 0.7초, 물결 12px(가운데서 가장 크고 끝에서 0)
 *   좌표는 %(+ 물결 px): 화면 배율이 100%가 아니면 전환 화면 크기가 소수라, innerHeight(정수)로 그리면 맨 아래가 덜 덮여 흰 줄이 보였음 (2026-11-20)
 *   물결 모양 43장을 미리 계산해 Web Animations로 재생 (끝 모양 유지 fill: forwards → 전환이 끝나면 cancel, 안 지우면 다음 전환 화면에 남음). 전환 중 다시 누르면 무시. 지원 안 하는 브라우저·동작 줄이기면 바로 바뀜. 기기 설정이 바뀔 때는 움직임 없음
 *
 * 홈 태그 트리 (설계 15-4)
 * - 홈 태그 카드(<details class="home-tags" open>, 설계 16-7)는 좁은 화면(799px 이하)이면 처음에 접음. JS가 꺼지면 펼친 채. 넓은 화면은 CSS가 접기 단추를 숨김
 * - 글 페이지 목차(<details class="toc" open>, 설계 16-3)는 목차가 글 위로 오는 폭(899px 이하)이면 처음에 접음 (CSS가 스르륵 펼침).
 *   옆 칸에 있는 넓은 화면은 접기 없음 (제목을 눌러도·Enter도 안 접힘) → 좁았다가 넓어지면 다시 펼침 (2026-11-12)
 *
 * 페이지 바뀔 때 움직임 (설계 16-15) — 상단바·하단바는 그대로, 가운데(.site-main)의 덩어리만
 * - 덩어리 = 카드·페이지 제목·아카이브 머리·이전/다음·목차·페이지 번호 (다른 덩어리 안에 든 것은 빼고). 없으면 main의 자식들
 * - 들어올 때: 그리기 전에 <html class="enter-pending">(가운데 숨김) → 문서를 다 읽으면 덩어리마다 --i(0~6)를 달고
 *   entering → CSS가 페이드인 + 아래에서 위로 (0.06초씩 늦게). 혹시 멈춰도 1.5초 뒤 숨김을 풂
 * - 나갈 때: 같은 사이트 페이지 링크(새 탭·수정 키·다운로드·같은 페이지 안 #이동·RSS/JSON 제외)를 누르면
 *   (지금 페이지 자기 자신 링크 — 예: 글 탭에서 [글] — 도 같은 움직임 뒤 다시 열기. 2026-11-12 고침: 예전엔 # 없이도 빠졌음)
 *   leaving → 페이드아웃 + 아래로 → 끝나면 그 주소로. 뒤로 가기로 돌아오면(bfcache) leaving을 풂
 * - 기기 설정 "동작 줄이기"면 아무것도 안 함. JS가 꺼지면 숨김 자체가 없음
 *
 * 다음 페이지 미리 받기 (설계 16-17) — 페이드아웃 동안 로딩이 겹치게
 * - 같은 사이트 페이지 링크(나갈 때 움직임과 같은 조건, U)에 마우스를 0.07초 올리면·터치가 닿으면·키보드 초점이 가면·늦어도 누를 때
 *   <link rel="prefetch">를 하나 붙임. 한 주소(# 뺀) 한 번, 지금 페이지는 안 받음. 데이터 절약·2G면 안 함. 지원 안 하는 브라우저는 그냥 무시
 *
 * 태그 줄 줄이기 (설계 20-3)
 * - .tag-clamp[data-lines=n] 안의 태그가 n줄을 넘으면 넘친 것을 숨기고 끝에 "… +k" (title = 숨은 태그). 창 크기가 바뀌면 다시
 * 아카이브 보일 것 고르기 (설계 20-6)
 * - 아카이브 그래프 (설계 30-3): Tech·Life(data-archive-side)와 종류(data-archive-kind)를 켜고 끔 → 직선 간선이 줄어들거나 뻗고, 줄은 0.2초 접힘, 빈 해 카드·연도 링크 숨김. localStorage "archive-graph" {off}에 기억, 처음엔 Life 꺼짐
 *
 * 언어 메뉴 (설계 16-16, 시안 G-2)
 * - 지구본 + KO/EN 버튼(.lang-button)을 누르면 .lang-menu에 open을 붙였다 뗌 (aria-expanded 같이). CSS가 목록을 버튼 아래 오른쪽 맞춤으로
 * - 목록 바깥을 누르면·Esc면 닫음 (Esc는 버튼으로 초점). 뒤로 가기로 돌아오면 닫힌 채. JS가 꺼지면 버튼이 안 보이고 목록이 글자 링크로
 *
 * 아카이브 활동 접기 (설계 15-8)
 * - 주소 조각(#activity-n)이 가리키는 곳 안의 <details>를 펼침 (열 때 + 조각이 바뀔 때). 나머지는 닫힌 채
 */
export const SITE_SCRIPT = `(function(){var K="lang",T="theme",d=document.documentElement;d.classList.add("js");var R=matchMedia("(prefers-reduced-motion: reduce)").matches;if(!R){d.classList.add("enter-pending");setTimeout(function(){d.classList.remove("enter-pending")},1500)}try{var m=localStorage.getItem(T);if(m==="dark"||m==="light")d.setAttribute("data-theme",m)}catch(e){}function dark(){var v=d.getAttribute("data-theme");return v==="dark"||(v!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)}function sync(){var g=document.querySelector("[data-theme-toggle]");if(g)g.setAttribute("aria-pressed",String(dark()))}function M(n){d.setAttribute("data-theme",n);try{localStorage.setItem(T,n)}catch(x){}sync()}var B=0;function V(n){if(B)return;if(R||!document.startViewTransition||!d.animate){M(n);return}B=1;var up=n==="dark",k=[],N=42;for(var j=0;j<=N;j++){var s=j/N,e=s<.5?2*s*s:1-Math.pow(-2*s+2,2)/2,y=100*(1-(up?e:1-e)),a=12*Math.sin(Math.PI*s),ph=s*4,p=[];for(var i=0;i<=24;i++){var q=i/24;p.push((q*100).toFixed(2)+"% calc("+y.toFixed(3)+"% + "+(a*Math.sin(q*Math.PI*3+ph)+a*.5*Math.sin(q*Math.PI*7-ph*1.3)).toFixed(1)+"px)")}p.push("100% 100%","0% 100%");k.push({clipPath:"polygon("+p.join(",")+")"})}d.classList.add(up?"wave-up":"wave-down");var v=document.startViewTransition(function(){M(n)});var an;v.ready.then(function(){an=d.animate(k,{duration:700,easing:"linear",fill:"forwards",pseudoElement:up?"::view-transition-new(root)":"::view-transition-old(root)"})});v.finished.then(function(){if(an)an.cancel();d.classList.remove("wave-up","wave-down");B=0},function(){if(an)an.cancel();d.classList.remove("wave-up","wave-down");B=0})}function L(o,f){var w=document.querySelector(".lang-menu");if(!w)return;w.classList.toggle("open",o);var b=w.querySelector(".lang-button");if(b){b.setAttribute("aria-expanded",String(o));if(f)b.focus()}}addEventListener("keydown",function(e){var w=document.querySelector(".lang-menu.open");if(w&&e.key==="Escape")L(false,true)});function hash(){var i=location.hash.slice(1),e=i&&document.getElementById(i),t=e&&e.querySelector("details");if(t)t.open=true}addEventListener("hashchange",hash);document.addEventListener("DOMContentLoaded",function(){sync();hash();if(matchMedia("(max-width: 799px)").matches)[].forEach.call(document.querySelectorAll(".home-tags"),function(x){x.removeAttribute("open")});var W=matchMedia("(min-width: 900px)"),O=document.querySelector(".post-side .toc");if(O){if(!W.matches)O.removeAttribute("open");O.querySelector("summary").addEventListener("click",function(e){if(W.matches)e.preventDefault()});W.addEventListener("change",function(e){if(e.matches)O.setAttribute("open","")})}});try{var s=localStorage.getItem(K);if(s&&s!==d.lang&&!/[?&]lang=/.test(location.search)){var p=d.getAttribute("data-path-"+s);if(p){location.replace(p+location.hash);return}}}catch(e){}document.addEventListener("click",function(e){var t=e.target&&e.target.closest?e.target:null;if(!t)return;if(t.closest(".lang-button")){L(!document.querySelector(".lang-menu.open"));return}if(!t.closest(".lang-switch"))L(false);var a=t.closest("a[data-set-lang]");if(a)try{localStorage.setItem(K,a.getAttribute("data-set-lang"))}catch(x){}if(t.closest("[data-theme-toggle]")){V(dark()?"light":"dark");return}var b=t.closest(".code-copy"),c=b&&b.closest(".code-block");if(!c||!navigator.clipboard)return;var l=[].slice.call(c.querySelectorAll(".line")).filter(function(n){return!n.classList.contains("line-del")}).map(function(n){var x=n.querySelector(".code-text");return x?x.textContent:""});navigator.clipboard.writeText(l.join("\\n")).then(function(){b.setAttribute("data-copied","true");setTimeout(function(){b.removeAttribute("data-copied")},1500)})});var P={},H;function A(e){return e.target&&e.target.closest?e.target.closest("a[href]"):null}function U(a){if(!a||(a.target&&a.target!=="_self")||a.hasAttribute("download"))return null;var u=new URL(a.href,location.href);if(u.origin!==location.origin||/[.](xml|json)$/.test(u.pathname))return null;if(u.pathname===location.pathname&&u.search===location.search&&u.hash)return null;return u}function F(a){var u=U(a);if(!u)return;u.hash="";var h=u.href,c=navigator.connection;if(P[h]||h===location.href.split("#")[0]||(c&&(c.saveData||/2g/.test(c.effectiveType||""))))return;P[h]=1;var l=document.createElement("link");l.rel="prefetch";l.href=h;document.head.appendChild(l)}document.addEventListener("mouseover",function(e){var a=A(e);clearTimeout(H);if(a)H=setTimeout(function(){F(a)},70)});document.addEventListener("mouseout",function(){clearTimeout(H)});document.addEventListener("touchstart",function(e){F(A(e))},{passive:true});document.addEventListener("focusin",function(e){F(A(e))});function C(){[].forEach.call(document.querySelectorAll(".tag-clamp"),function(b){var o=b.querySelector(".tag-more");if(o)b.removeChild(o);var t=[].slice.call(b.children);t.forEach(function(x){x.hidden=false});var n=Number(b.getAttribute("data-lines"))||1,rows=[];t.forEach(function(x){var y=x.offsetTop;if(!rows.some(function(r){return Math.abs(r-y)<4}))rows.push(y)});rows.sort(function(a,c){return a-c});if(rows.length<=n)return;var lim=rows[n]-3,h=t.filter(function(x){return x.offsetTop>=lim}),m=document.createElement("span");m.className="tag tag-more";b.appendChild(m);function f(){t.forEach(function(x){x.hidden=h.indexOf(x)>=0});m.textContent="… +"+h.length;m.title=h.map(function(x){return x.textContent}).join(" ")}f();while(m.offsetTop>=lim&&h.length<t.length){h.unshift(t[t.length-h.length-1]);f()}})}var CT=0;addEventListener("resize",function(){clearTimeout(CT);CT=setTimeout(C,150)});addEventListener("load",C);function AK(){var g=document.querySelector("[data-archive-graph]");if(!g)return;var AG=0;var S={tech:["post","note","project","activity"],life:["travel","daily"]},st={off:["life"]};try{var sv=JSON.parse(localStorage.getItem("archive-graph")||"null");if(sv&&sv.off instanceof Array)st=sv}catch(e){}function on(k){return st.off.indexOf(k)<0}function so(k){return S.life.indexOf(k)>=0?"life":"tech"}function vis(k){return on(k)&&on(so(k))}var svg=g.querySelector(".ag-edges"),E={};[].forEach.call(g.querySelectorAll("[data-archive-kind]"),function(b){var k=b.getAttribute("data-archive-kind"),l=document.createElementNS("http://www.w3.org/2000/svg","line");svg.appendChild(l);E[k]={b:b,l:l,v:vis(k),d:"sk"}});function pt(el){var r=el.getBoundingClientRect(),q=g.getBoundingClientRect();return{x:r.left+r.width/2-q.left,y:r.top+r.height/2-q.top}}function draw(k,dir,shown,anim){var e=E[k],l=e.l,s=pt(g.querySelector("[data-archive-side='"+so(k)+"']")),t=pt(e.b),a=dir==="sk"?s:t,c=dir==="sk"?t:s,L=Math.hypot(c.x-a.x,c.y-a.y);e.d=dir;clearTimeout(e.t);l.style.transition="none";l.setAttribute("x1",a.x);l.setAttribute("y1",a.y);l.setAttribute("x2",c.x);l.setAttribute("y2",c.y);l.style.strokeDasharray=L+" "+(L+40);if(!anim){l.style.strokeDashoffset=shown?"0":String(L);l.style.visibility=shown?"visible":"hidden";return}l.style.visibility="visible";l.style.strokeDashoffset=shown?String(L):"0";l.getBoundingClientRect();l.style.transition="stroke-dashoffset .22s ease-out";l.style.strokeDashoffset=shown?"0":String(L);if(!shown)e.t=setTimeout(function(){l.style.visibility="hidden"},240)}function redraw(){for(var k in E)draw(k,E[k].d,E[k].v,false)}function fade(el,show,anim){if(el._a){if(el._s===show)return;el._a.cancel();el._a=null}else if(show===!el.hidden)return;el._s=show;if(!anim){el.hidden=!show;return}el.hidden=false;var an=el._a=el.animate([{opacity:show?0:1},{opacity:show?1:0}],{duration:160,easing:"ease-out",fill:"forwards"});an.onfinish=function(){if(!show)el.hidden=true;an.cancel();if(el._a===an)el._a=null}}function fold(el,show,anim,done){if(el._a){if(el._s===show){if(done)done();return}el._a.cancel();el._a=null}else if(show===!el.hidden){if(done)done();return}el._s=show;if(!anim){el.hidden=!show;if(done)done();return}el.hidden=false;var cs=getComputedStyle(el),pg=el.parentNode?parseFloat(getComputedStyle(el.parentNode).rowGap)||0:0,F={height:el.offsetHeight+"px",minHeight:cs.minHeight,paddingTop:cs.paddingTop,paddingBottom:cs.paddingBottom,borderTopWidth:cs.borderTopWidth,borderBottomWidth:cs.borderBottomWidth,marginTop:cs.marginTop,opacity:1},pv=el.previousElementSibling;while(pv&&pv.hidden)pv=pv.previousElementSibling;var Z={height:"0px",minHeight:"0px",paddingTop:"0px",paddingBottom:"0px",borderTopWidth:"0px",borderBottomWidth:"0px",marginTop:(pv?-pg:0)+"px",opacity:0},H={};for(var x in F)H[x]=F[x];H.opacity=0;H.offset=.5;el.style.overflow="hidden";var an=el._a=el.animate(show?[Z,H,F]:[F,H,Z],{duration:320,easing:"ease-out",fill:"forwards"});an.onfinish=function(){if(!show)el.hidden=true;el.style.overflow="";an.cancel();if(el._a===an)el._a=null;if(done)done()}}function ap(anim){[].forEach.call(g.querySelectorAll("[data-archive-side]"),function(b){b.setAttribute("aria-pressed",String(on(b.getAttribute("data-archive-side"))))});for(var k in E){E[k].b.setAttribute("aria-pressed",String(on(k)));E[k].b.classList.toggle("is-muted",!on(so(k)))}var any=false,gen=++AG,pend=1,em=document.querySelector(".archive-filter-empty");function tick(){if(--pend===0&&gen===AG&&!any&&em)fade(em,true,anim)}function out(){pend++;return tick}[].forEach.call(document.querySelectorAll(".archive-year"),function(y){var ls=[].slice.call(y.querySelectorAll(".archive-list > li[data-kind]")),ws=ls.map(function(li){return vis(li.getAttribute("data-kind"))}),v=ws.filter(Boolean).length,a=document.querySelector(".archive-years a[href='#"+y.querySelector("h2").id+"']"),set=function(){ls.forEach(function(li,i){fold(li,ws[i],false)})};if(v)any=true;if(!v){if(a)fade(a,false,anim);var t=out();fold(y,false,anim,function(){set();t()})}else if(y.hidden||y._a){set();if(a)fade(a,true,anim);fold(y,true,anim)}else{if(a)fade(a,true,anim);ls.forEach(function(li,i){fold(li,ws[i],anim,ws[i]?null:out())})}});if(any&&em){if(em._a){em._a.cancel();em._a=null}em.hidden=true}tick()}function save(){try{localStorage.setItem("archive-graph",JSON.stringify(st))}catch(x){}}function flip(k){var i=st.off.indexOf(k);if(i<0)st.off.push(k);else st.off.splice(i,1);save()}g.addEventListener("click",function(ev){var t=ev.target.closest?ev.target.closest("[data-archive-side],[data-archive-kind]"):null;if(!t)return;var A=!R,sd=t.getAttribute("data-archive-side");if(sd){flip(sd);S[sd].forEach(function(k){var nv=vis(k);if(nv!==E[k].v){E[k].v=nv;draw(k,on(sd)?"sk":"ks",nv,A)}})}else{var k=t.getAttribute("data-archive-kind");flip(k);var nv=vis(k);if(nv!==E[k].v){E[k].v=nv;draw(k,on(k)?"ks":"sk",nv,A)}}ap(A)});ap(false);redraw();var RT=0;addEventListener("resize",function(){clearTimeout(RT);RT=setTimeout(redraw,100)});addEventListener("load",redraw)}function TS(){var w=document.querySelector(".tag-search");if(!w)return;var i=w.querySelector("input"),m=w.querySelector(".tag-search-meta"),c=w.parentNode,RS=".tag-tree-root,.tag-cloud",rs=[].slice.call(c.querySelectorAll(RS)),sd=[].slice.call(c.querySelectorAll("[data-tag-side]")),em=c.querySelector(".tag-search-empty"),ea=em&&em.querySelector("a"),sp=ea?ea.getAttribute("href"):"",ls=[].slice.call(c.querySelectorAll(".tag-tree-root a.tag,.tag-cloud a.tag"));ls.forEach(function(a){var t=a.firstChild,s=document.createElement("span");s.className="tag-name";a.setAttribute("data-name",t.nodeValue.replace(/^#/,"").trim());a.insertBefore(s,t);t.nodeValue=" "});function run(){var q=i.value.trim().toLowerCase().replace(/^#/,""),n=0;rs.forEach(function(r){[].forEach.call(r.querySelectorAll("li"),function(li){li.hidden=!!q})});ls.forEach(function(a){var nm=a.getAttribute("data-name"),k=q?nm.toLowerCase().indexOf(q):-1,s=a.querySelector(".tag-name");s.textContent="";if(k<0){s.textContent="#"+nm;return}n++;s.appendChild(document.createTextNode("#"+nm.slice(0,k)));var mk=document.createElement("mark");mk.textContent=nm.slice(k,k+q.length);s.appendChild(mk);s.appendChild(document.createTextNode(nm.slice(k+q.length)));for(var p=a.parentNode;p&&!p.matches(RS);p=p.parentNode)if(p.tagName==="LI")p.hidden=false});m.textContent=m.getAttribute(q?"data-some":"data-all").replace("{n}",n).replace("{t}",ls.length);var no=!!q&&!n;rs.forEach(function(r){r.hidden=no});sd.forEach(function(x){x.hidden=!!q&&!x.querySelector("mark")});if(em){em.hidden=!no;if(ea)ea.href=sp+(no?"?q="+encodeURIComponent(i.value.trim()):"")}}i.addEventListener("input",run);i.addEventListener("keydown",function(e){if(e.key==="Escape"){i.value="";run()}else if(e.key==="Enter"){var f=ls.filter(function(a){return a.querySelector("mark")})[0];if(f){e.preventDefault();f.click()}}});addEventListener("keydown",function(e){var t=e.target;if(e.key!=="/"||e.ctrlKey||e.metaKey||e.altKey||(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))))return;e.preventDefault();i.focus()});run()}function NB(){var gs=[].slice.call(document.querySelectorAll("[data-nav-group]"));if(!gs.length)return;function sh(g,o){g.classList.toggle("open",o);g.querySelector("button").setAttribute("aria-expanded",String(o))}function cl(x){gs.forEach(function(g){if(g!==x)sh(g,false)})}gs.forEach(function(g){var b=g.querySelector("button");b.addEventListener("click",function(){var o=!g.classList.contains("open");cl(g);sh(g,o)});g.addEventListener("focusout",function(e){if(!g.contains(e.relatedTarget))sh(g,false)});g.addEventListener("pointerleave",function(e){if(e.pointerType==="mouse")sh(g,false)})});document.addEventListener("click",function(e){var t=e.target;if(!t||!t.closest||!t.closest("[data-nav-group]"))cl(null)});addEventListener("keydown",function(e){if(e.key!=="Escape")return;var o=document.querySelector("[data-nav-group].open");if(o){cl(null);o.querySelector("button").focus()}})}document.addEventListener("DOMContentLoaded",function(){C();AK();TS();NB()});function Q(){var w=document.querySelector(".site-main");if(!w)return[];var S=".card,.list-heading,.list-head,.archive-top,.post-nav,.toc,.pager,.empty,.tag-path";var r=[].slice.call(w.querySelectorAll(S)).filter(function(el){for(var q=el.parentElement;q&&q!==w;q=q.parentElement)if(q.matches(S))return false;return true});return r.length?r:[].slice.call(w.children)}document.addEventListener("DOMContentLoaded",function(){if(R)return;Q().forEach(function(el,i){el.style.setProperty("--i",String(Math.min(i,6)));el.classList.add("enter-block")});d.classList.add("entering");d.classList.remove("enter-pending");setTimeout(function(){d.classList.remove("entering")},1200)});document.addEventListener("click",function(e){if(R||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;var t=A(e),u=U(t);if(!u)return;F(t);var k=Q();if(!k.length)return;e.preventDefault();k.forEach(function(el,i){el.style.setProperty("--i",String(Math.min(i,6)))});d.classList.remove("entering");d.classList.add("leaving");setTimeout(function(){location.href=u.href},200+Math.min(k.length-1,6)*30)});window.addEventListener("pageshow",function(e){if(e.persisted){d.classList.remove("leaving","enter-pending");L(false)}})})();`;
