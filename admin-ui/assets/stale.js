// @ts-check
/**
 * 다른 창·기기에서 먼저 저장했을 때 (설계 33-2): 칸마다 비교하고, 같은 칸을 둘 다 고쳤으면 묻는다.
 * 글·번역·프로젝트 편집 화면이 같이 쓴다
 */
import { ApiError } from "./api.js";
import { charCount } from "./lib.js";
import { choiceDialog, clearNotice, el, formatDateTime, notify } from "./ui.js";

/**
 * 서버의 내용을 편집기에 합친 결과. 멈췄으면 null
 * @typedef {{ asked: boolean, taken: string } | null} CaughtUp asked: 물어봐서 내 것을 골랐는지, taken: 서버에서 가져온 칸 이름들 (없으면 "")
 */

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
 * 비교하고, 필요하면 묻는다. 고르지 않은 쪽은 stash로 남긴다
 * @template {string} F
 * @template {{ body: string }} V
 * @param {object} options
 * @param {Record<F, string>} options.labels 칸 → 이름 (비교할 칸 전부)
 * @param {(a: V, b: V, field: F) => boolean} options.same
 * @param {{ opened: V, mine: V, theirs: V }} options.values
 * @param {string | null} options.savedAt 서버에 저장된 시각
 * @param {string} options.href 저장된 것을 새 탭에서 볼 주소
 * @param {(part?: { values: V }) => boolean} options.stash 남기기 (생략하면 지금 편집기 내용)
 * @returns {Promise<{ use: "mine" | "theirs", asked: boolean, taken: F[], takenNames: string } | null>} 멈추면 null.
 *   use가 mine이면 taken 칸만 서버 값으로, theirs면 전부 서버 값으로
 */
export async function resolveStale({ labels, same, values, savedAt, href, stash }) {
  const fields = /** @type {F[]} */ (Object.keys(labels));
  const names = (/** @type {F[]} */ list) => list.map((field) => labels[field]).join(", ");
  const { theirs: taken, both } = compareFields(fields, same, values);
  const mine = { use: /** @type {const} */ ("mine"), asked: both.length > 0, taken, takenNames: names(taken) };
  if (both.length === 0) return mine;
  const choice = await askStale({ fields: names(both), savedAt, theirLength: charCount(values.theirs.body), myLength: charCount(values.mine.body), href });
  if (choice === null) {
    clearNotice(); // 앞서 뜬 "저장했어요"가 남아 있으면 저장된 줄 알 수 있어서
    return null;
  }
  // 고르지 않은 쪽을 남기지 못하면 덮지 않는다 (알림은 stash가)
  if (!stash(choice === "mine" ? { values: values.theirs } : undefined)) return null;
  return choice === "mine" ? mine : { ...mine, use: "theirs" };
}

/** @param {unknown} error */
const isStale = (error) => error instanceof ApiError && error.code === "stale";

/**
 * 저장 보내기. 다른 곳에서 먼저 저장했으면 합친 뒤 한 번 더 보낸다 (또 겹치면 오류로 알림)
 * @param {{ send: () => Promise<void>, catchUp: () => Promise<CaughtUp>, isDirty: () => boolean }} options
 * @returns {Promise<{ stopped: boolean, taken: string }>} stopped: 저장하지 않고 멈춤
 */
export async function sendFresh({ send, catchUp, isDirty }) {
  try {
    await send();
    return { stopped: false, taken: "" };
  } catch (error) {
    if (!isStale(error)) throw error;
  }
  const caught = await catchUp();
  if (!caught) return { stopped: true, taken: "" };
  // 합쳐 보니 서버와 같으면 보낼 것이 없음 (저장은 됐는데 응답만 끊긴 경우 등)
  if (isDirty()) await send();
  return { stopped: false, taken: caught.taken };
}

/**
 * 공개·반영·버리기처럼 되돌리기 어려운 동작: 겹쳤으면 바뀐 내용을 보여 주기만 하고 멈춘다 (못 본 내용을 공개하거나 지우지 않게)
 * @param {() => Promise<void>} task @param {() => Promise<CaughtUp>} catchUp
 */
export async function stopIfStale(task, catchUp) {
  try {
    await task();
  } catch (error) {
    if (!isStale(error)) throw error;
    const caught = await catchUp();
    if (caught?.asked) notify("쓰던 글을 그대로 뒀어요. 저장한 뒤 다시 눌러 주세요", "info");
    else if (caught) notify(`다른 곳에서 바뀐 ${caught.taken ? `내용을 불러왔어요 (${caught.taken})` : "상태를 불러왔어요"}. 확인한 뒤 다시 눌러 주세요`, "info");
  }
}

/**
 * 같은 칸을 둘 다 고쳤을 때
 * @param {{ fields: string, savedAt: string | null, theirLength: number, myLength: number, href: string }} options fields: 겹친 칸 이름들
 * @returns {Promise<"theirs" | "mine" | null>} 취소하면 null
 */
function askStale({ fields, savedAt, theirLength, myLength, href }) {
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
        el("dd", {}, `${savedAt ? `${formatDateTime(savedAt)} · ` : ""}${size(theirLength)} `, el("a", { href, target: "_blank" }, "새 탭에서 보기")),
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
