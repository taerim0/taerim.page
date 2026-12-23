/** 처음에 접거나 펼쳐 두는 <details>들. JS가 꺼지면 HTML대로 (홈 태그·목차는 펼친 채) */

/** 아카이브 활동 (설계 15-8): 주소 조각(#activity-n)이 가리키는 곳 안의 <details>를 펼침. 나머지는 닫힌 채 */
export function openHashDetails(): void {
  const id = location.hash.slice(1);
  const details = id ? document.getElementById(id)?.querySelector("details") : null;
  if (details) details.open = true;
}

/** 홈 태그 카드 (설계 15-4·16-7)는 좁은 화면(799px 이하)이면 처음에 접음 */
export function foldHomeTags(): void {
  if (!matchMedia("(max-width: 799px)").matches) return;
  for (const card of document.querySelectorAll(".home-tags")) card.removeAttribute("open");
}

/**
 * 글 목차 (설계 16-3)는 글 위로 오는 폭(899px 이하)이면 처음에 접음.
 * 옆 칸에 있는 넓은 화면은 접기 없음 (제목을 눌러도·Enter도) → 좁았다가 넓어지면 다시 펼침 (2026-11-12)
 */
export function foldToc(): void {
  const toc = document.querySelector(".post-side .toc");
  if (!toc) return;
  const beside = matchMedia("(min-width: 900px)");
  if (!beside.matches) toc.removeAttribute("open");
  toc.querySelector("summary")!.addEventListener("click", (event) => {
    if (beside.matches) event.preventDefault();
  });
  beside.addEventListener("change", (event) => {
    if (event.matches) toc.setAttribute("open", "");
  });
}
