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
  /** 홈 Life 구역 (설계 30-2) */
  homeLifeHeading: string;
  homeLifeMore: Record<"travel" | "daily", string>;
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
  /** 시리즈 (설계 32): 차례 상자 이름, 시리즈 안의 이전·다음 */
  seriesLabel: string;
  prevInSeries: string;
  nextInSeries: string;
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
    homeLifeHeading: "최근 Life 글",
    homeLifeMore: { travel: "모든 여행 →", daily: "모든 일상 →" },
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
    seriesLabel: "시리즈",
    prevInSeries: "← 시리즈 이전 글",
    nextInSeries: "시리즈 다음 글 →",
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
    homeLifeHeading: "Recent Life posts",
    homeLifeMore: { travel: "All travel →", daily: "All daily →" },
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
    seriesLabel: "Series",
    prevInSeries: "← Previous in series",
    nextInSeries: "Next in series →",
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
