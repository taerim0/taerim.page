// @ts-check
/**
 * 글 정보 팝업의 [시리즈] 칸 (설계 32-6). post.js가 만든다.
 *
 * - 고르기·순서·이름은 **바로** 저장 (종류 바꾸기처럼 작업본을 거치지 않음). 공개 사이트는 다음 배포부터
 * - 아직 저장 안 한 새 글은 고른 것을 기억만 했다가, 처음 저장한 뒤 attach()가 넣는다
 * - 목록은 팝업을 열 때마다 새로 읽는다. 못 읽어도 이 칸만 못 쓰고 글 편집에는 상관없음
 */
import { ApiError, seriesApi } from "./api.js";
import { isLifeKind } from "./lib.js";
import { confirmDialog, el } from "./ui.js";

/** @typedef {import("./api.js").Series} Series */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** 고르기 칸의 특별한 값 */
const NONE = "";
const NEW = "new";

/**
 * @param {object} options
 * @param {() => number | null} options.postId 새 글이면 null
 * @param {() => import("../../src/posts/types.ts").PostKind} options.kind
 * @param {() => void} options.onChange 시리즈가 바뀜 → 팝업을 다시 그림 (그 안에서 render()도 부름)
 */
export function createSeriesBox({ postId, kind, onChange }) {
  const select = /** @type {HTMLSelectElement} */ ($("series-select"));
  const list = $("series-list");
  const tools = $("series-tools");
  const form = $("series-form");
  const titleInput = /** @type {HTMLInputElement} */ ($("series-title"));
  const titleEnInput = /** @type {HTMLInputElement} */ ($("series-title-en"));
  const errorLine = $("series-error");

  let all = /** @type {Series[]} */ ([]);
  /** 목록을 읽었는지 (못 읽었으면 고를 수 없음) */
  let loaded = false;
  let busy = false;
  /** 새 글이 저장되면 넣을 시리즈 */
  let pending = /** @type {number | null} */ (null);
  /** 이름 칸: 닫힘 / 새 시리즈 / 지금 시리즈 이름 고치기 */
  let editing = /** @type {"closed" | "new" | "rename"} */ ("closed");

  /** 이 글이 든 시리즈 (새 글이면 고른 것) */
  function current() {
    const id = postId();
    return (id === null ? all.find((series) => series.id === pending) : all.find((series) => series.posts.some((post) => post.id === id))) ?? null;
  }

  /** 요청 하나. 실패하면 이 칸 아래에 이유를 보여 주고 false @param {() => Promise<void>} task */
  async function run(task) {
    if (busy) return false;
    busy = true;
    errorLine.textContent = "";
    render();
    try {
      await task();
      return true;
    } catch (error) {
      errorLine.textContent = error instanceof ApiError ? error.message : "시리즈를 바꾸지 못했어요";
      return false;
    } finally {
      busy = false;
      onChange();
    }
  }

  /** 팝업을 열 때 */
  function open() {
    editing = "closed";
    return run(async () => {
      loaded = false;
      all = await seriesApi.list();
      loaded = true;
    });
  }

  /** @param {number | null} seriesId */
  async function choose(seriesId) {
    const id = postId();
    if (id === null) pending = seriesId;
    else all = await seriesApi.setForPost(id, seriesId);
  }

  function render() {
    const life = isLifeKind(kind());
    const chosen = current();
    select.replaceChildren(
      el("option", { value: NONE }, "없음"),
      ...all.map((series) => el("option", { value: series.id }, series.title)),
      el("option", { value: NEW }, "+ 새 시리즈"),
    );
    select.value = editing === "new" ? NEW : chosen ? String(chosen.id) : NONE;
    select.disabled = busy || !loaded || life;
    $("series-kind-note").hidden = !life;

    const rename = editing === "rename" && chosen !== null;
    form.hidden = !(editing === "new" || rename);
    titleEnInput.hidden = !rename;
    for (const input of [titleInput, titleEnInput]) input.disabled = busy;
    $("series-form-save").textContent = rename ? "이름 저장" : "만들기";
    /** @type {HTMLButtonElement} */ ($("series-form-save")).disabled = busy;

    tools.hidden = chosen === null || editing !== "closed";
    for (const button of tools.querySelectorAll("button")) button.disabled = busy;
    list.hidden = chosen === null || editing === "new";
    list.replaceChildren(...(chosen ? rows(chosen) : []));
  }

  /** @param {Series} series */
  function rows(series) {
    const id = postId();
    const items = series.posts.map((post, index) =>
      el(
        "li",
        { class: post.id === id ? "is-current" : undefined },
        el("span", { class: "series-row-title" }, post.title),
        el("span", { class: "muted series-row-status" }, post.status === "published" ? "공개" : "초안"),
        moveButton(series, index, -1),
        moveButton(series, index, 1),
      ),
    );
    if (id === null) items.push(el("li", { class: "is-current" }, el("span", { class: "series-row-title" }, "이 글"), el("span", { class: "muted series-row-status" }, "저장하면")));
    return items;
  }

  /** @param {Series} series @param {number} index @param {-1 | 1} step */
  function moveButton(series, index, step) {
    const post = /** @type {Series["posts"][number]} */ (series.posts[index]);
    const label = step < 0 ? "위로" : "아래로";
    return el(
      "button",
      {
        type: "button",
        class: "project-move",
        "data-move": `${post.id}:${step}`,
        "aria-label": `${post.title} ${label}`,
        title: label,
        disabled: busy || index + step < 0 || index + step >= series.posts.length,
        onClick: async () => {
          const ids = series.posts.map((item) => item.id);
          ids.splice(index + step, 0, ...ids.splice(index, 1));
          await run(async () => {
            all = await seriesApi.reorder(series.id, ids);
          });
          // 다시 그려도 같은 단추에 (끝까지 갔으면 반대쪽) → 이어서 누를 수 있게
          const again = [step, -step].map((s) => /** @type {HTMLButtonElement | null} */ (list.querySelector(`[data-move="${post.id}:${s}"]`)));
          again.find((button) => button && !button.disabled)?.focus();
        },
      },
      step < 0 ? "▲" : "▼",
    );
  }

  /** @param {"new" | "rename"} mode */
  function openForm(mode) {
    editing = mode;
    errorLine.textContent = "";
    const series = mode === "rename" ? current() : null;
    titleInput.value = series?.title ?? "";
    titleEnInput.value = series?.titleEn ?? "";
    render();
    titleInput.focus();
  }

  function closeForm() {
    editing = "closed";
    errorLine.textContent = "";
    render();
    select.focus();
  }

  async function saveForm() {
    const title = titleInput.value;
    const ok = await run(async () => {
      if (editing === "new") {
        const series = await seriesApi.create({ title });
        all = [...all, series];
        // 만들어졌으면 이름 칸은 닫음 (넣기가 실패해 다시 눌러도 같은 시리즈가 또 생기지 않게)
        editing = "closed";
        await choose(series.id);
      } else {
        const series = current();
        if (series) all = await seriesApi.update(series.id, { title, titleEn: titleEnInput.value });
        editing = "closed";
      }
    });
    if (ok) select.focus();
  }

  select.addEventListener("change", () => {
    if (select.value === NEW) return openForm("new");
    const seriesId = select.value === NONE ? null : Number(select.value);
    editing = "closed";
    void run(() => choose(seriesId));
  });
  $("series-rename").addEventListener("click", () => openForm("rename"));
  $("series-form-save").addEventListener("click", () => void saveForm());
  $("series-form-cancel").addEventListener("click", closeForm);
  for (const input of [titleInput, titleEnInput]) {
    input.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        void saveForm();
      } else if (event.key === "Escape") {
        // 팝업까지 닫히지 않게 이름 칸만
        event.preventDefault();
        event.stopPropagation();
        closeForm();
      }
    });
  }
  $("series-remove").addEventListener("click", async () => {
    const series = current();
    if (!series) return;
    const ok = await confirmDialog({
      title: `‘${series.title}’ 시리즈를 지울까요?`,
      message: "묶음과 순서만 사라지고, 글은 그대로 남아요. 되돌릴 수 없어요.",
      confirmLabel: "시리즈 지우기",
    });
    if (!ok) return;
    await run(async () => {
      await seriesApi.remove(series.id);
      all = all.filter((item) => item.id !== series.id);
      if (pending === series.id) pending = null;
    });
  });

  return {
    open,
    render,
    /** 이 글이 시리즈에 들어 있거나 넣기로 골랐는지 */
    isIn: () => current() !== null,
    /** 새 글에서 고른 것 (팝업 [취소] 때 되돌리기용) */
    getPending: () => pending,
    /** @param {number | null} value */
    setPending(value) {
      pending = value;
    },
    /** 새 글을 처음 저장한 뒤: 골라 둔 시리즈에 넣음. 실패하면 이유, 성공(또는 고른 게 없음)이면 null @param {number} id */
    async attach(id) {
      const seriesId = pending;
      pending = null;
      if (seriesId === null || isLifeKind(kind())) return null;
      try {
        all = await seriesApi.setForPost(id, seriesId);
        return null;
      } catch (error) {
        return error instanceof ApiError ? error.message : "요청을 처리하지 못했어요";
      } finally {
        onChange();
      }
    },
  };
}
