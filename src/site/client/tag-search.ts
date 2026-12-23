/** 태그 찾기 (설계 26, 시안 G-1): 태그 모음의 검색칸. 스크립트가 없으면 검색칸을 CSS로 숨김 */

const TREES = ".tag-tree-root,.tag-cloud";

/** 찾을 말 다듬기: 앞뒤 빈칸과 맨 앞 # 하나를 떼고 소문자로 */
export function tagQuery(input: string): string {
  return input.trim().toLowerCase().replace(/^#/, "");
}

/** 맞은 글자를 기준으로 이름을 셋으로 (앞, 맞은 것, 뒤). 안 맞거나 찾을 말이 없으면 null */
export function splitMatch(name: string, query: string): [before: string, match: string, after: string] | null {
  const start = query ? name.toLowerCase().indexOf(query) : -1;
  if (start < 0) return null;
  const end = start + query.length;
  return [name.slice(0, start), name.slice(start, end), name.slice(end)];
}

/** 맞은 글자를 칠하고, 맞은 태그와 그 부모만 남김. "/" 초점, Enter 첫 태그로, Esc 지움 */
export function startTagSearch(): void {
  const box = document.querySelector(".tag-search");
  if (!box) return;
  const page = box.parentNode!;
  const input = box.querySelector("input")!;
  const count = box.querySelector(".tag-search-meta")!;
  const trees = [...page.querySelectorAll<HTMLElement>(TREES)];
  /** Tech·Life 열 */
  const sides = [...page.querySelectorAll<HTMLElement>("[data-tag-side]")];
  const empty = page.querySelector<HTMLElement>(".tag-search-empty");
  /** 없음 안내 안의 글 검색 링크 */
  const searchLink = empty?.querySelector("a");
  const searchPath = searchLink?.getAttribute("href") ?? "";
  // 태그 이름을 <span class="tag-name">에 옮겨 담음 (칠하기 쉽게)
  const tags = [...page.querySelectorAll<HTMLElement>(".tag-tree-root a.tag,.tag-cloud a.tag")].map((link) => {
    const text = link.firstChild!;
    const label = document.createElement("span");
    label.className = "tag-name";
    const name = text.nodeValue!.replace(/^#/, "").trim();
    link.setAttribute("data-name", name);
    link.insertBefore(label, text);
    text.nodeValue = " ";
    return { link, label, name };
  });

  const filter = () => {
    const query = tagQuery(input.value);
    let found = 0;
    for (const tree of trees) for (const item of tree.querySelectorAll("li")) item.hidden = !!query;
    for (const { link, label, name } of tags) {
      const parts = splitMatch(name, query);
      if (!parts) {
        label.textContent = `#${name}`;
        continue;
      }
      found++;
      const mark = document.createElement("mark");
      mark.textContent = parts[1];
      label.replaceChildren(`#${parts[0]}`, mark, parts[2]);
      // 맞은 태그의 부모들도 보이게
      for (let parent = link.parentElement; parent && !parent.matches(TREES); parent = parent.parentElement) if (parent.tagName === "LI") parent.hidden = false;
    }
    count.textContent = count.getAttribute(query ? "data-some" : "data-all")!.replace("{n}", String(found)).replace("{t}", String(tags.length));
    const none = !!query && !found;
    for (const tree of trees) tree.hidden = none;
    for (const side of sides) side.hidden = !!query && !side.querySelector("mark");
    if (empty) empty.hidden = !none;
    if (searchLink) searchLink.href = searchPath + (none ? `?q=${encodeURIComponent(input.value.trim())}` : "");
  };

  input.addEventListener("input", filter);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      input.value = "";
      filter();
    } else if (event.key === "Enter") {
      const first = tags.find(({ link }) => link.querySelector("mark"));
      if (first) {
        event.preventDefault();
        first.link.click();
      }
    }
  });
  addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
    // 다른 칸에 쓰는 중이면 그냥 글자
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    event.preventDefault();
    input.focus();
  });
  filter();
}
