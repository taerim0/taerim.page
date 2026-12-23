/**
 * 페이지 바뀔 때 움직임 (설계 16-15): 상단바·하단바는 그대로, 가운데(.site-main)의 덩어리만.
 * 기기 설정 "동작 줄이기"면 main.ts가 부르지 않음. JS가 꺼지면 숨김 자체가 없음
 */
import { linkOf, pageUrlOf, prefetchPage } from "./prefetch.ts";

/** 덩어리: 카드·페이지 제목·아카이브 머리·이전/다음·목차·페이지 번호 */
const BLOCKS = ".card,.list-heading,.list-head,.archive-top,.post-nav,.toc,.pager,.empty,.tag-path";
/** 늦게 움직이는 차례의 끝 (그 뒤 덩어리는 같이) */
const LAST_ORDER = 6;

/** 움직일 덩어리들 (다른 덩어리 안에 든 것은 빼고). 없으면 main의 자식들 */
function motionBlocks(): HTMLElement[] {
  const main = document.querySelector(".site-main");
  if (!main) return [];
  const outermost = [...main.querySelectorAll<HTMLElement>(BLOCKS)].filter((block) => {
    for (let parent = block.parentElement; parent && parent !== main; parent = parent.parentElement) if (parent.matches(BLOCKS)) return false;
    return true;
  });
  return outermost.length ? outermost : ([...main.children] as HTMLElement[]);
}

/** CSS가 늦출 차례 --i (0~6) */
function setOrder(block: HTMLElement, index: number): void {
  block.style.setProperty("--i", String(Math.min(index, LAST_ORDER)));
}

/** 그리기 전: 가운데를 숨겨 둠. 혹시 멈춰도 1.5초 뒤 숨김을 풂 */
export function holdEntrance(): void {
  const root = document.documentElement;
  root.classList.add("enter-pending");
  setTimeout(() => root.classList.remove("enter-pending"), 1500);
}

/** 들어올 때: 덩어리마다 차례를 달고 entering → CSS가 페이드인 + 아래에서 위로 (0.06초씩 늦게) */
export function playEntrance(): void {
  const root = document.documentElement;
  motionBlocks().forEach((block, index) => {
    setOrder(block, index);
    block.classList.add("enter-block");
  });
  root.classList.add("entering");
  root.classList.remove("enter-pending");
  setTimeout(() => root.classList.remove("entering"), 1200);
}

/** 나갈 때: 옮겨 갈 링크를 누르면 leaving → 페이드아웃 + 아래로 → 끝나면 그 주소로 */
export function leaveOnLinkClick(): void {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = linkOf(event);
    const url = pageUrlOf(link, location.href);
    if (!url) return;
    prefetchPage(link);
    const blocks = motionBlocks();
    if (!blocks.length) return;
    event.preventDefault();
    blocks.forEach(setOrder);
    const root = document.documentElement;
    root.classList.remove("entering");
    root.classList.add("leaving");
    setTimeout(() => {
      location.href = url.href;
    }, 200 + Math.min(blocks.length - 1, LAST_ORDER) * 30);
  });
}

/** 뒤로 가기로 돌아왔을 때(bfcache) 나가던 모습을 풂 */
export function resetPageMotion(): void {
  document.documentElement.classList.remove("leaving", "enter-pending");
}
