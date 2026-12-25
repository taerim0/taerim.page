/**
 * 아카이브 보일 것 고르기 (설계 20-6·30-3·30-8):
 * Tech·Life(data-archive-side)와 종류(data-archive-kind)를 켜고 끔 → 안 보일 줄은 접히고, 빈 해 카드·연도 링크도 숨김.
 * localStorage "archive-graph" {off}에 기억, 처음엔 Life 꺼짐
 */
import { LIFE_KINDS, type Side } from "../../posts/types.ts";

const STORAGE_KEY = "archive-graph";

/** 꺼 둔 쪽·종류의 이름들 */
export interface ArchiveChoice {
  off: string[];
}

/** 기억한 글자 → 고른 것. 없거나 깨졌으면 처음 상태 (Life 꺼짐) */
export function readChoice(saved: string | null): ArchiveChoice {
  try {
    const choice = JSON.parse(saved || "null");
    if (choice && choice.off instanceof Array) return choice;
  } catch {
    // 깨진 값: 처음 상태로
  }
  return { off: ["life"] };
}

/** 켜져 있는지 (쪽 또는 종류) */
export function isOn(choice: ArchiveChoice, name: string): boolean {
  return !choice.off.includes(name);
}

/** 아카이브 줄의 종류가 속한 쪽. 글 종류 말고 프로젝트·활동도 있어서, Life가 아니면 Tech */
export function sideOf(kind: string): Side {
  return (LIFE_KINDS as readonly string[]).includes(kind) ? "life" : "tech";
}

/** 줄이 보이는지 = 종류 켜짐 && 쪽 켜짐 */
export function isShown(choice: ArchiveChoice, kind: string): boolean {
  return isOn(choice, kind) && isOn(choice, sideOf(kind));
}

/** 켜져 있으면 끄고, 꺼져 있으면 켬 */
export function flip(choice: ArchiveChoice, name: string): void {
  const index = choice.off.indexOf(name);
  if (index < 0) choice.off.push(name);
  else choice.off.splice(index, 1);
}

/**
 * 이 종류의 줄이 하나도 안 보이면 그 종류와 쪽을 켠 것, 하나라도 보이면 그대로. 받은 것은 바꾸지 않음
 * @param kinds 주소의 #이 가리키는 줄의 종류 (연도면 그 해 줄들의 종류)
 */
export function reveal(choice: ArchiveChoice, kinds: readonly string[]): ArchiveChoice {
  if (kinds.some((kind) => isShown(choice, kind))) return { off: [...choice.off] };
  return { off: choice.off.filter((name) => !kinds.some((kind) => name === kind || name === sideOf(kind))) };
}

// ── 접히고 흐려지는 움직임 ────────────────────────────

/** 움직이는 중인 칸 → 그 애니메이션과 가는 쪽 (보임/숨김) */
const moving = new WeakMap<HTMLElement, { animation: Animation; show: boolean }>();

/** 이미 그 모습이거나 그쪽으로 가는 중이면 true (그대로 둠). 반대로 가는 중이면 멈추고 false */
function isSettled(element: HTMLElement, show: boolean): boolean {
  const current = moving.get(element);
  if (!current) return show === !element.hidden;
  if (current.show === show) return true;
  current.animation.cancel();
  element.style.overflow = ""; // 멈춘 접기가 걸어 둔 것 (움직임 없이 바로 맞출 때는 다시 풀 곳이 없음)
  moving.delete(element);
  return false;
}

function play(element: HTMLElement, show: boolean, frames: Keyframe[], timing: KeyframeAnimationOptions, onEnd?: () => void): void {
  const animation = element.animate(frames, { ...timing, fill: "forwards" });
  moving.set(element, { animation, show });
  animation.onfinish = () => {
    if (!show) element.hidden = true;
    element.style.overflow = "";
    animation.cancel();
    if (moving.get(element)?.animation === animation) moving.delete(element);
    onEnd?.();
  };
}

/** 연도 링크: 0.16초 흐려짐 */
function fade(element: HTMLElement, show: boolean, animate: boolean): void {
  if (isSettled(element, show)) return;
  if (!animate) {
    element.hidden = !show;
    return;
  }
  element.hidden = false;
  play(element, show, [{ opacity: show ? 0 : 1 }, { opacity: show ? 1 : 0 }], { duration: 160, easing: "ease-out" });
}

/**
 * 줄·해 카드: 흐려진 뒤 높이가 줄어듦 (0.36초, 펼칠 때는 거꾸로).
 * 테두리는 음수 여백으로 상쇄 (끝나기 직전 끊김 고침, 2026-12-06)
 */
function fold(element: HTMLElement, show: boolean, animate: boolean, onEnd?: () => void): void {
  if (isSettled(element, show)) {
    onEnd?.();
    return;
  }
  if (!animate) {
    element.hidden = !show;
    onEnd?.();
    return;
  }
  // 크기를 재려면 먼저 보여야 함
  element.hidden = false;
  const style = getComputedStyle(element);
  const borders = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  const open: Keyframe = {
    height: `${element.offsetHeight}px`,
    minHeight: style.minHeight,
    paddingTop: style.paddingTop,
    paddingBottom: style.paddingBottom,
    marginBottom: style.marginBottom,
    opacity: 1,
  };
  /** 가운데: 자리는 그대로인데 안 보임 */
  const faded: Keyframe = { ...open, opacity: 0, offset: 0.5 };
  const closed: Keyframe = { height: "0px", minHeight: "0px", paddingTop: "0px", paddingBottom: "0px", marginBottom: `${-borders}px`, opacity: 0 };
  // easing은 그 장에서 다음 장까지에 걸린다
  if (show) {
    closed.easing = "ease-in-out";
    faded.easing = "ease-out";
  } else {
    open.easing = "ease-out";
    faded.easing = "ease-in-out";
  }
  element.style.overflow = "hidden";
  play(element, show, show ? [closed, faded, open] : [open, faded, closed], { duration: 360 }, onEnd);
}

// ── 화면 ─────────────────────────────────────────────

/** 주소의 #이 가리키는 줄의 종류. #year-…면 그 해 줄들의 종류, 가리키는 것이 없으면 빈 배열 */
function kindsAtHash(): string[] {
  const id = location.hash.slice(1);
  const target = id ? document.getElementById(id) : null;
  const row = target?.closest("[data-kind]");
  const rows = row ? [row] : [...(target?.closest(".archive-year")?.querySelectorAll(".archive-list > li[data-kind]") ?? [])];
  return rows.map((element) => element.getAttribute("data-kind")!);
}

export function startArchiveGraph(reducedMotion: boolean): void {
  const graph = document.querySelector("[data-archive-graph]");
  if (!graph) return;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    // 저장이 막힌 브라우저: 처음 상태로
  }
  /** 기억하는 것 (방문자가 누른 것만) */
  const choice = readChoice(saved);
  /** 이번 화면에 보이는 것: 주소의 #이 가리키는 줄은 꺼 두었어도 켬 */
  const view = reveal(choice, kindsAtHash());
  /** 몇 번째 고르기인지 (앞서 누른 것의 끝맺음이 나중 것을 건드리지 않게) */
  let turn = 0;

  /** 지금 켜진 것대로 화면을 맞춤 */
  const update = (animate: boolean) => {
    for (const button of graph.querySelectorAll("[data-archive-side]")) button.setAttribute("aria-pressed", String(isOn(view, button.getAttribute("data-archive-side")!)));
    for (const button of graph.querySelectorAll("[data-archive-kind]")) {
      const kind = button.getAttribute("data-archive-kind")!;
      button.setAttribute("aria-pressed", String(isOn(view, kind)));
      // 쪽이 꺼지면 그 종류 단추는 흐리게 (켬/끔은 따로 기억)
      button.classList.toggle("is-muted", !isOn(view, sideOf(kind)));
    }

    const empty = document.querySelector<HTMLElement>(".archive-filter-empty");
    const thisTurn = ++turn;
    let anyShown = false;
    // 접히는 것이 다 끝난 뒤에 빈 안내를 폄. 1은 아래에서 다 걸 때까지의 몫
    let waiting = 1;
    const closed = () => {
      if (--waiting === 0 && thisTurn === turn && !anyShown && empty) fold(empty, true, animate);
    };

    for (const year of document.querySelectorAll<HTMLElement>(".archive-year")) {
      const rows = [...year.querySelectorAll<HTMLElement>(".archive-list > li[data-kind]")].map((row) => ({ row, show: isShown(view, row.getAttribute("data-kind")!) }));
      const yearLink = document.querySelector<HTMLElement>(`.archive-years a[href='#${year.querySelector("h2")!.id}']`);
      const setRows = () => {
        for (const { row, show } of rows) fold(row, show, false);
      };
      const shown = rows.some(({ show }) => show);
      if (yearLink) fade(yearLink, shown, animate);
      if (!shown) {
        // 그 해에 보일 줄이 없으면 해 카드째 접음
        waiting++;
        fold(year, false, animate, () => {
          setRows();
          closed();
        });
        continue;
      }
      anyShown = true;
      if (year.hidden || moving.has(year)) {
        setRows();
        fold(year, true, animate);
        continue;
      }
      for (const { row, show } of rows) {
        if (!show) waiting++;
        fold(row, show, animate, show ? undefined : closed);
      }
    }
    if (anyShown && empty) fold(empty, false, animate);
    closed();
  };

  graph.addEventListener("click", (event) => {
    const button = (event.target as Element).closest("[data-archive-side],[data-archive-kind]");
    if (!button) return;
    const name = (button.getAttribute("data-archive-side") || button.getAttribute("data-archive-kind"))!;
    flip(view, name);
    // 누른 것만 기억에도 맞춤 (#으로 켠 것은 기억에 넣지 않음)
    if (isOn(choice, name) !== isOn(view, name)) flip(choice, name);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
      // 저장이 막힌 브라우저: 이 페이지에서만
    }
    update(!reducedMotion);
  });
  // 열어 둔 채 #만 바뀜 (주소를 고침·뒤로 가기): 접혀 있던 줄이면 펴고 그리로. 브라우저는 숨은 줄로는 스크롤하지 않음
  addEventListener("hashchange", () => {
    const next = reveal(view, kindsAtHash());
    if (next.off.length === view.off.length) return;
    view.off = next.off;
    update(false);
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  });
  update(false);
}
