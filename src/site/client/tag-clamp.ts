/** 태그 줄 줄이기 (설계 20-3) */

/** 태그 위치들 → 줄마다의 위치, 위에서부터 (4px 안쪽 차이는 같은 줄) */
export function rowTops(tops: readonly number[]): number[] {
  const rows: number[] = [];
  for (const top of tops) if (!rows.some((row) => Math.abs(row - top) < 4)) rows.push(top);
  return rows.sort((a, b) => a - b);
}

/** .tag-clamp[data-lines=n] 안의 태그가 n줄을 넘으면 넘친 것을 숨기고 끝에 "… +k" (title = 숨은 태그) */
export function clampTags(): void {
  for (const box of document.querySelectorAll<HTMLElement>(".tag-clamp")) {
    box.querySelector(".tag-more")?.remove();
    const tags = [...box.children] as HTMLElement[];
    for (const tag of tags) tag.hidden = false;
    const lines = Number(box.getAttribute("data-lines")) || 1;
    const rows = rowTops(tags.map((tag) => tag.offsetTop));
    if (rows.length <= lines) continue;
    /** 이 높이부터는 넘친 줄 */
    const limit = rows[lines]! - 3;
    const hidden = tags.filter((tag) => tag.offsetTop >= limit);
    const more = document.createElement("span");
    more.className = "tag tag-more";
    box.appendChild(more);
    const update = () => {
      for (const tag of tags) tag.hidden = hidden.includes(tag);
      more.textContent = `… +${hidden.length}`;
      more.title = hidden.map((tag) => tag.textContent).join(" ");
    };
    update();
    // "… +k"가 다음 줄로 밀리면 하나씩 더 숨김
    while (more.offsetTop >= limit && hidden.length < tags.length) {
      hidden.unshift(tags[tags.length - hidden.length - 1]!);
      update();
    }
  }
}

/** 창 크기가 바뀌면(멈춘 뒤 0.15초)·글꼴까지 다 읽으면 다시 */
export function watchTagClamp(): void {
  let wait: ReturnType<typeof setTimeout> | undefined;
  addEventListener("resize", () => {
    clearTimeout(wait);
    wait = setTimeout(clampTags, 150);
  });
  addEventListener("load", clampTags);
}
