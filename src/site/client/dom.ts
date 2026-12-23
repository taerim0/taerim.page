/** 방문자 스크립트가 같이 쓰는 작은 도우미 */

/** 문서를 다 읽으면. 부른 순서대로 실행된다 */
export function onReady(run: () => void): void {
  document.addEventListener("DOMContentLoaded", run);
}

/** 이벤트가 난 요소. 문서·창처럼 closest가 없는 것이면 null */
export function targetOf(event: Event): Element | null {
  const { target } = event;
  return target && "closest" in target ? (target as Element) : null;
}
