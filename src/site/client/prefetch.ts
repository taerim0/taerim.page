/**
 * 다음 페이지 미리 받기 (설계 16-17): 페이드아웃 동안 로딩이 겹치게,
 * 같은 사이트 페이지 링크에 마우스를 0.07초 올리면·터치가 닿으면·키보드 초점이 가면·늦어도 누를 때
 * <link rel="prefetch">를 하나 붙임. 지원 안 하는 브라우저는 그냥 무시
 */
import { targetOf } from "./dom.ts";

const HOVER_MS = 70;

/** 링크에서 보는 것만 (테스트에서 화면 없이 만들 수 있게) */
export type LinkLike = Pick<HTMLAnchorElement, "href" | "target" | "hasAttribute">;

/** 데이터 절약·느린 연결 정보 (일부 브라우저에만 있음) */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
}

/** 이벤트가 난 링크 */
export function linkOf(event: Event): HTMLAnchorElement | null {
  return targetOf(event)?.closest<HTMLAnchorElement>("a[href]") ?? null;
}

/**
 * 움직이며 옮겨 갈 링크면 그 주소, 아니면 null (새 탭·다운로드·다른 사이트·RSS/JSON·같은 페이지 안 #이동 제외).
 * 지금 페이지 자기 자신 링크(예: 글 탭에서 [글])는 # 이 없으면 포함 (2026-11-12 고침)
 * @param here 지금 주소 (location.href)
 */
export function pageUrlOf(link: LinkLike | null, here: string): URL | null {
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const current = new URL(here);
  const url = new URL(link.href, here);
  if (url.origin !== current.origin || /[.](xml|json)$/.test(url.pathname)) return null;
  if (url.pathname === current.pathname && url.search === current.search && url.hash) return null;
  return url;
}

/** 데이터 절약이거나 2G면 미리 받지 않음 */
export function isSlowConnection(connection: Connection | undefined): boolean {
  return Boolean(connection && (connection.saveData || /2g/.test(connection.effectiveType || "")));
}

/** 이미 미리 받은 주소 (# 뺀) */
const requested = new Set<string>();

/** 한 주소는 한 번, 지금 페이지는 안 받음 */
export function prefetchPage(link: HTMLAnchorElement | null): void {
  const url = pageUrlOf(link, location.href);
  if (!url) return;
  url.hash = "";
  const href = url.href;
  if (requested.has(href) || href === location.href.split("#")[0] || isSlowConnection((navigator as Navigator & { connection?: Connection }).connection)) return;
  requested.add(href);
  const hint = document.createElement("link");
  hint.rel = "prefetch";
  hint.href = href;
  document.head.appendChild(hint);
}

export function startPrefetch(): void {
  let hover: ReturnType<typeof setTimeout> | undefined;
  document.addEventListener("mouseover", (event) => {
    const link = linkOf(event);
    clearTimeout(hover);
    if (link) hover = setTimeout(() => prefetchPage(link), HOVER_MS);
  });
  document.addEventListener("mouseout", () => clearTimeout(hover));
  document.addEventListener("touchstart", (event) => prefetchPage(linkOf(event)), { passive: true });
  document.addEventListener("focusin", (event) => prefetchPage(linkOf(event)));
}
