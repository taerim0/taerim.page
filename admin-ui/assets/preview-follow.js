// @ts-check
/**
 * 미리보기가 본문의 커서 줄을 따라가게 한다 (글 편집 화면).
 *
 * - 본문과 미리보기의 스크롤은 따로다. 입력하거나 커서를 옮겼을 때만 미리보기가 움직인다
 * - 줄 찾기: 렌더러가 블록마다 남긴 원문 줄 번호(data-line)로 목록 항목·표의 행·코드 줄까지 찾는다
 * - 그 줄이 이미 다 보이면 움직이지 않는다
 * - 미리보기를 다시 그리거나 이미지가 늦게 떠서 밀리면 다시 맞춘다. 미리보기를 직접 움직이면 다음 입력·커서 이동까지 멈춘다
 */

/** 미리보기를 사람이 직접 움직이는 동작들 */
const MANUAL_SCROLL_EVENTS = ["wheel", "touchmove", "pointerdown", "keydown"];

/**
 * @param {{ textarea: HTMLTextAreaElement, pane: HTMLElement, preview: HTMLElement, isReady: () => boolean }} options
 *   isReady: 지금 미리보기가 열려 있고 내용이 본문과 같은지
 */
export function bindPreviewFollow({ textarea, pane, preview, isReady }) {
  let following = false;
  let frame = 0;

  /** 따라가는 중이면 커서 줄을 화면 안으로 */
  function update() {
    if (!following || !isReady()) return;
    const box = lineBox(preview, caretLine(textarea));
    if (!box) return;
    const paneBox = pane.getBoundingClientRect();
    // 위에 붙어 있는 머리 줄에 가려지는 만큼은 안 보이는 것으로 친다
    const top = paneBox.top + (pane.querySelector(".preview-head")?.getBoundingClientRect().height ?? 0);
    const height = paneBox.bottom - top;
    const boxHeight = box.bottom - box.top;
    if (box.top >= top && box.bottom <= paneBox.bottom) return;
    // 화면보다 긴 것(긴 문단·큰 이미지)은 조금이라도 보이면 그대로 (계속 튀지 않게)
    if (boxHeight > height && box.bottom > top && box.top < paneBox.bottom) return;
    pane.scrollTop += box.top - top - Math.max(0, (height - boxHeight) / 2);
  }

  // 커서만 옮겼을 때(클릭·방향키). 글자를 고르는 중에는 따라가지 않는다 (전체 선택에 맨 아래로 튀지 않게)
  document.addEventListener("selectionchange", () => {
    if (document.activeElement !== textarea || textarea.selectionStart !== textarea.selectionEnd) return;
    following = true;
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    }
  });

  // load는 위로 올라오지 않으므로 내려가는 단계(capture)에서 받는다
  preview.addEventListener("load", update, true);

  for (const type of MANUAL_SCROLL_EVENTS) {
    pane.addEventListener(type, () => (following = false), { passive: true });
  }

  return {
    /** 지금부터 커서 줄을 따라간다 (입력했을 때) */
    start() {
      following = true;
    },
    update,
  };
}

/** 커서가 몇 번째 줄인지 (0부터) @param {HTMLTextAreaElement} textarea */
function caretLine(textarea) {
  return textarea.value.slice(0, textarea.selectionEnd).split("\n").length - 1;
}

/**
 * 원문의 줄이 미리보기에서 차지하는 자리. 빈 줄이면 바로 앞 블록
 * @param {HTMLElement} preview
 * @param {number} line
 * @returns {{ top: number, bottom: number } | null}
 */
function lineBox(preview, line) {
  /** @type {HTMLElement | null} */
  let target = null;
  let start = 0;
  // 문서 순서 = 줄 순서이고 안쪽 블록이 뒤에 오므로, 이 줄 이전에 시작한 마지막 블록이 가장 좁은 블록
  for (const element of /** @type {NodeListOf<HTMLElement>} */ (preview.querySelectorAll("[data-line]"))) {
    const elementStart = blockStart(element) + Number(element.dataset.line);
    if (elementStart > line) break;
    target = element;
    start = elementStart;
  }
  if (!target) return null;

  const count = Number(target.dataset.lineEnd) - Number(target.dataset.line);
  const part = linePart(target, line - start, count);
  // 접힌 상자 안이면 자리가 없으므로 접힌 상자(의 제목 줄)로
  const closed = outermostClosed(part instanceof Element ? part : target, preview);
  if (closed) return closed.getBoundingClientRect();
  return part instanceof Element ? part.getBoundingClientRect() : part;
}

/** 입력 중에는 블록마다 따로 그려서 줄 번호가 블록 처음부터다 → 그 블록의 첫 줄 @param {HTMLElement} element */
function blockStart(element) {
  return Number(/** @type {HTMLElement | null} */ (element.closest("[data-start]"))?.dataset.start ?? 0);
}

/**
 * 블록 안에서 offset번째 줄의 자리
 * @param {HTMLElement} target
 * @param {number} offset
 * @param {number} count 블록의 줄 수
 * @returns {Element | { top: number, bottom: number }}
 */
function linePart(target, offset, count) {
  // 코드 블록: 첫 줄은 ``` 이고 그다음부터 코드 줄
  const codeLines = target.matches(".code-block") ? target.querySelectorAll(".line") : [];
  if (codeLines.length > 0) {
    return offset === 0 ? target : /** @type {Element} */ (codeLines[Math.min(offset, codeLines.length) - 1]);
  }
  // 엔터로 줄만 바꾼 문단: 줄바꿈(<br>) 사이가 한 줄. 콜아웃은 첫 줄([!종류])이 빠져 있어서 그만큼 뺀다
  const breaks = target.matches("p") ? target.querySelectorAll("br") : [];
  if (breaks.length === 0) return target;
  const index = Math.max(0, offset - (count - 1 - breaks.length));
  const box = target.getBoundingClientRect();
  return {
    top: index > 0 ? /** @type {Element} */ (breaks[Math.min(index, breaks.length) - 1]).getBoundingClientRect().bottom : box.top,
    bottom: breaks[index]?.getBoundingClientRect().bottom ?? box.bottom,
  };
}

/** 이 요소를 가리고 있는 접힌 상자 중 가장 바깥 것 @param {Element} element @param {Element} root */
function outermostClosed(element, root) {
  let found = null;
  for (let node = element.closest("details:not([open])"); node && root.contains(node); node = node.parentElement?.closest("details:not([open])") ?? null) {
    found = node;
  }
  return found;
}
