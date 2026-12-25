// @ts-check
/**
 * 다른 창·기기에서 먼저 저장했을 때 (설계 33-2): 칸마다 비교하고, 같은 칸을 둘 다 고쳤으면 묻는다
 */
import { choiceDialog, el, formatDateTime } from "./ui.js";

/**
 * 칸마다 세 값을 비교한다
 * @template {string} F
 * @template V
 * @param {readonly F[]} fields
 * @param {(a: V, b: V, field: F) => boolean} same
 * @param {{ opened: V, mine: V, theirs: V }} values 처음 연 값 · 지금 내 값 · 서버의 값
 * @returns {{ theirs: F[], both: F[] }} theirs: 다른 곳에서만 바꾼 칸, both: 둘 다 다르게 바꾼 칸
 */
export function compareFields(fields, same, { opened, mine, theirs }) {
  const changed = fields.filter((field) => !same(theirs, opened, field) && !same(theirs, mine, field));
  return {
    theirs: changed.filter((field) => same(mine, opened, field)),
    both: changed.filter((field) => !same(mine, opened, field)),
  };
}

/**
 * 같은 칸을 둘 다 고쳤을 때
 * @param {{ fields: string, savedAt: string, theirLength: number, myLength: number, href: string }} options fields: 겹친 칸 이름들
 * @returns {Promise<"theirs" | "mine" | null>} 취소하면 null
 */
export function askStale({ fields, savedAt, theirLength, myLength, href }) {
  const size = (/** @type {number} */ length) => `본문 ${length.toLocaleString("ko-KR")}자`;
  return choiceDialog({
    title: "다른 곳에서 먼저 저장했어요",
    content: [
      el(
        "dl",
        { class: "stale-facts" },
        el("dt", {}, "겹친 칸"),
        el("dd", {}, fields),
        el("dt", {}, "저장된 글"),
        el("dd", {}, `${formatDateTime(savedAt)} · ${size(theirLength)} `, el("a", { href, target: "_blank" }, "새 탭에서 보기")),
        el("dt", {}, "지금 글"),
        el("dd", {}, size(myLength)),
      ),
    ],
    choices: [
      { value: /** @type {const} */ ("theirs"), label: "저장된 글 열기" },
      { value: /** @type {const} */ ("mine"), label: "지금 글로 저장", className: "primary" },
    ],
  });
}
