/** 상단바 Tech ▾ / Life ▾ (설계 30-1). 넓은 화면에서 올리면 열리는 것은 CSS */
import { targetOf } from "./dom.ts";

const GROUP = "[data-nav-group]";

function setGroup(group: Element, open: boolean): void {
  group.classList.toggle("open", open);
  group.querySelector("button")!.setAttribute("aria-expanded", String(open));
}

/** 누르면 열고 닫음 (하나만). 바깥 누르기·Esc·초점이나 마우스가 벗어나면 닫음 */
export function startNavGroups(): void {
  const groups = [...document.querySelectorAll<HTMLElement>(GROUP)];
  if (!groups.length) return;
  const closeOthers = (keep: Element | null) => {
    for (const group of groups) if (group !== keep) setGroup(group, false);
  };
  for (const group of groups) {
    group.querySelector("button")!.addEventListener("click", () => {
      const open = !group.classList.contains("open");
      closeOthers(group);
      setGroup(group, open);
    });
    group.addEventListener("focusout", (event) => {
      if (!group.contains(event.relatedTarget as Node | null)) setGroup(group, false);
    });
    group.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") setGroup(group, false);
    });
  }
  document.addEventListener("click", (event) => {
    if (!targetOf(event)?.closest(GROUP)) closeOthers(null);
  });
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = document.querySelector(`${GROUP}.open`);
    if (!open) return;
    closeOthers(null);
    open.querySelector("button")!.focus();
  });
}
