/**
 * 공개 사이트의 방문자 스크립트 (설계 31). 빌드가 esbuild로 묶고 압축해 모든 페이지의 <head> 끝에 통째로 넣는다
 * (scripts/site-script.ts). 화면을 그리기 전에 실행되어 깜빡임이 없다.
 * 검색(search-client.ts)·댓글(comments-client.ts)은 그 페이지에만 붙는 다른 파일.
 *
 * 여기는 실행 순서만 정한다. 기능은 옆 파일들에 있고, 불러오는 것만으로는 아무 일도 하지 않는다.
 */
import { startArchiveGraph } from "./archive-graph.ts";
import { handleCodeCopyClick } from "./code-copy.ts";
import { onReady, targetOf } from "./dom.ts";
import { foldHomeTags, foldToc, openHashDetails } from "./folds.ts";
import { closeLanguageMenu, closeLanguageMenuOnEscape, goToRememberedLanguage, handleLanguageClick } from "./language.ts";
import { startNavGroups } from "./nav-groups.ts";
import { holdEntrance, leaveOnLinkClick, playEntrance, resetPageMotion } from "./page-motion.ts";
import { startPrefetch } from "./prefetch.ts";
import { clampTags, watchTagClamp } from "./tag-clamp.ts";
import { startTagSearch } from "./tag-search.ts";
import { restoreTheme, syncThemeButton, toggleTheme } from "./theme.ts";

function start(): void {
  // 1. 그리기 전: js 표시(CSS가 복사 버튼 등을 보여 줌) → 가운데 숨김 → 기억한 테마
  document.documentElement.classList.add("js");
  /** 기기 설정 "동작 줄이기" */
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion) holdEntrance();
  restoreTheme();

  closeLanguageMenuOnEscape();
  addEventListener("hashchange", openHashDetails);
  onReady(() => {
    syncThemeButton();
    openHashDetails();
    foldHomeTags();
    foldToc();
  });

  // 2. 그리기 전: 기억한 언어가 다르면 이동하고 여기서 끝냄 → 이동 직전에 다른 언어 화면이 비치지 않음
  if (goToRememberedLanguage()) return;

  // 3. 누를 때: 언어 기억·테마·복사가 먼저, 나가는 움직임(맨 아래)이 나중 → 언어를 기억한 뒤에 페이지를 떠남
  document.addEventListener("click", (event) => {
    const target = targetOf(event);
    if (!target || handleLanguageClick(target)) return;
    if (target.closest("[data-theme-toggle]")) toggleTheme(reducedMotion);
    else handleCodeCopyClick(target);
  });
  startPrefetch();
  watchTagClamp();

  // 4. 문서를 다 읽으면: 자리가 다 정해진 뒤 마지막에 들어오는 움직임
  onReady(() => {
    clampTags();
    startArchiveGraph(reducedMotion);
    startTagSearch();
    startNavGroups();
  });
  if (!reducedMotion) {
    onReady(playEntrance);
    leaveOnLinkClick();
  }

  // 뒤로 가기로 돌아오면(bfcache) 나가던 모습을 풀고 언어 메뉴를 닫고, 다른 페이지에서 바꾼 테마를 따라감
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    resetPageMotion();
    closeLanguageMenu();
    restoreTheme();
    syncThemeButton();
  });
}

start();
