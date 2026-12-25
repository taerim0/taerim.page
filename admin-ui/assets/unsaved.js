// @ts-check
/**
 * 저장 안 한 글의 임시 보관 (설계 33-3). 브라우저 localStorage에만 두고 서버로는 보내지 않는다.
 *
 * - 창을 열 때마다 새 이름으로 하나씩. 같은 글을 두 창에서 써도 서로 지우지 않는다
 * - 입력이 1초 멈추면, 계속 치는 중이면 5초마다, 창이 가려지거나 닫힐 때 보관
 * - 저장돼서 바뀐 것이 없으면 지운다. 확인 창에서 "나가기"를 고르면 남긴다 (잘못 눌렀을 때 돌아올 수 있게)
 * - 다시 열면 남은 것을 한 줄로 알리고, 고르기 전에는 편집기를 건드리지 않는다
 * - 다른 창이 지금 쓰고 있는 것은 Web Locks로 알아보고 묻지 않는다
 */
import { compareFields } from "./stale.js";
import { confirmTwice, formatDateTime, notify } from "./ui.js";

/**
 * 보관한 글 하나. values·saved의 모양은 화면마다 다르고, 여기서는 들여다보지 않는다
 * @template V
 * @typedef {object} Unsaved
 * @property {string} target 무엇을 쓰던 것인지 ("post:12", 새 글은 "post:new")
 * @property {V} values 쓰던 값
 * @property {V} saved 쓰기 시작할 때 서버에 있던 값 (어느 칸을 고쳤는지 알 수 있게)
 * @property {string | null} base 그때의 수정 시각
 * @property {string} [kind] 새 글의 종류
 * @property {boolean} [replaced] 겹쳤을 때 고르지 않은 쪽 (설계 33-2)
 * @property {number} at 보관한 시각
 */

const PREFIX = "unsaved:";
/** 이만큼 지난 것은 지운다 */
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const IDLE_MS = 1000;
const MAX_WAIT_MS = 5000;
/** 새로고침 직후에는 앞 화면이 아직 "쓰는 중"으로 보일 수 있어서 이만큼 기다려 본다 */
const LOCK_WAIT_MS = 2000;

/**
 * 보관함. 저장 공간이 막혀 있거나(null) 가득 차도 오류를 던지지 않는다
 * @template V
 * @param {Storage | null} storage
 */
export function createUnsavedStore(storage) {
  /** @param {string} key @returns {Unsaved<V> | null} 없거나 망가졌으면 null */
  function read(key) {
    try {
      const item = JSON.parse(storage?.getItem(key) ?? "null");
      const ok = typeof item?.target === "string" && typeof item.at === "number" && item.values && item.saved;
      return ok ? item : null;
    } catch {
      return null;
    }
  }
  /** @param {string} key */
  function remove(key) {
    try {
      storage?.removeItem(key);
    } catch {
      // 막혀 있으면 지울 것도 없음
    }
  }
  return {
    read,
    remove,
    /** @param {string} key @param {Unsaved<V>} item @returns {boolean} 보관했으면 true */
    write(key, item) {
      if (!storage) return false;
      try {
        storage.setItem(key, JSON.stringify(item));
        return true;
      } catch {
        return false;
      }
    },
    /** target의 것을 최근 순으로. 오래됐거나 망가진 것은 (어느 글의 것이든) 지운다 @param {string} target @param {number} now */
    list(target, now) {
      /** @type {{ key: string, item: Unsaved<V> }[]} */
      const found = [];
      /** @type {string[]} */
      let keys = [];
      try {
        keys = Object.keys(storage ?? {}).filter((key) => key.startsWith(PREFIX));
      } catch {
        // 막혀 있음
      }
      for (const key of keys) {
        const item = read(key);
        if (!item || now - item.at > KEEP_MS) remove(key);
        else if (item.target === target) found.push({ key, item });
      }
      return found.sort((a, b) => b.item.at - a.item.at);
    },
  };
}

/** 막아 둔 브라우저에서는 읽기만 해도 오류가 난다 */
function openStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 올리다 끊긴 이미지 자리 표시는 다시 올릴 수 없어서 뺀다 @param {string} body */
export function dropUploadMarks(body) {
  return body.replace(/!\[[^\]\n]*\]\(#uploading-\d+\)/g, "");
}

/**
 * 보관한 것을 지금 서버 내용 위에 얹는다: 고쳤던 칸만 얹어서, 그 사이 다른 곳에서 바꾼 칸은 살린다.
 * 같은 칸이 바뀌었으면 보관할 때의 상태로 돌아간다(rewind) → 그때의 수정 시각으로 저장하게 되어, 저장할 때 겹친 것을 알아보고 묻는다
 * @template {string} F
 * @template {{ body: string }} V
 * @param {readonly F[]} fields
 * @param {(a: V, b: V, field: F) => boolean} same
 * @param {Unsaved<V>} item
 * @param {V} server
 * @returns {{ values: V, rewind: boolean }}
 */
export function replay(fields, same, item, server) {
  const mine = { ...item.values, body: dropUploadMarks(item.values.body) };
  const { both } = compareFields(fields, same, { opened: item.saved, mine, theirs: server });
  if (both.length > 0 && item.base !== null) return { values: mine, rewind: true };
  const changed = fields.filter((field) => !same(mine, item.saved, field));
  const pick = Object.fromEntries(changed.map((field) => [field, /** @type {Record<string, unknown>} */ (mine)[field]]));
  return { values: { ...server, ...pick }, rewind: false };
}

/** 알림 줄 (편집 화면 세 곳의 HTML이 같은 id를 씀) */
function findBar() {
  const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));
  return { bar: /** @type {HTMLElement} */ ($("unsaved")), text: /** @type {HTMLElement} */ ($("unsaved-text")), restore: /** @type {HTMLButtonElement} */ ($("unsaved-restore")), discard: /** @type {HTMLButtonElement} */ ($("unsaved-discard")) };
}

/**
 * 편집 화면에 붙이기
 * @template {string} F
 * @template {{ body: string }} V
 * @param {object} options
 * @param {readonly F[]} options.fields
 * @param {(a: V, b: V, field: F) => boolean} options.same
 * @param {() => Omit<Unsaved<V>, "at">} options.snapshot 지금 보관할 내용
 * @param {(item: Unsaved<V>) => string} [options.label] 알림 줄 문구 (시각은 뒤에 붙임)
 * @param {(values: V, item: Unsaved<V>, rewind: boolean) => void} options.restore 편집기에 넣기. rewind면 저장된 값과 수정 시각도 item의 것으로 (replay 설명)
 * @param {ReturnType<typeof findBar>} [options.elements]
 */
export function bindUnsaved({ fields, same, snapshot, label = () => "저장 안 한 글이 있어요", restore, elements = findBar() }) {
  const isDirty = () => {
    const { values, saved } = snapshot();
    return fields.some((field) => !same(values, saved, field));
  };
  /** 되살리면 지금 서버 내용과 달라지는지 @param {Unsaved<V>} item */
  const isUseful = (item) => {
    const server = snapshot().saved;
    const { values } = replay(fields, same, item, server);
    return fields.some((field) => !same(values, server, field));
  };
  /** @type {ReturnType<typeof createUnsavedStore<V>>} */
  const store = createUnsavedStore(openStorage());
  const ownKey = PREFIX + crypto.randomUUID();
  let timer = 0;
  /** 아직 보관하지 않은 첫 입력의 시각. 없으면 0 */
  let waitingSince = 0;
  let warned = false;
  let ready = false;
  /** 알림 줄이 보고 있는 글 */
  let target = "";
  /** 알림 줄에 떠 있는 것의 이름 */
  let offered = /** @type {string | null} */ (null);

  // 이 창이 살아 있는 동안 쥐고 있는 표시. 창이 닫히거나 죽으면 브라우저가 놓는다
  if (navigator.locks) void navigator.locks.request(ownKey, () => new Promise(() => {}));

  /** @param {string} key */
  function keep(key, item = snapshot()) {
    const ok = store.write(key, { ...item, at: Date.now() });
    if (!ok && !warned) {
      warned = true;
      notify("이 브라우저에 임시로 보관하지 못했어요. 쓰는 동안 자주 저장해 주세요");
    }
    return ok;
  }

  function flush() {
    clearTimeout(timer);
    if (waitingSince === 0) return;
    waitingSince = 0;
    if (isDirty()) keep(ownKey);
  }

  /** 입력·저장 뒤에 부른다 */
  function changed() {
    if (!ready) return;
    clearTimeout(timer);
    // 새 글을 처음 저장하면 그때부터는 그 글의 것만 묻는다
    if (snapshot().target !== target) void offer();
    if (!isDirty()) {
      waitingSince = 0;
      store.remove(ownKey);
      return;
    }
    const now = Date.now();
    if (waitingSince === 0) waitingSince = now;
    timer = window.setTimeout(flush, Math.max(0, Math.min(IDLE_MS, waitingSince + MAX_WAIT_MS - now)));
  }

  /** 남은 것 중 가장 최근 것을 알림 줄에 */
  async function offer() {
    target = snapshot().target;
    const held = new Set(((await navigator.locks?.query())?.held ?? []).map((lock) => lock.name));
    offered = null;
    for (const { key, item } of store.list(target, Date.now())) {
      if (key === ownKey) continue;
      if (held.has(key)) {
        waitForRelease(key);
        continue;
      }
      if (!isUseful(item)) {
        // 고르지 않은 쪽은 아직 저장이 끝나기 전일 수 있어서 남겨 둔다
        if (!item.replaced) store.remove(key);
        continue;
      }
      offered = key;
      elements.text.textContent = `${item.replaced ? "겹쳐서 남겨 둔 글이 있어요" : label(item)} · ${formatDateTime(new Date(item.at).toISOString())}`;
      break;
    }
    elements.bar.hidden = offered === null;
  }

  /** @type {Set<string>} 한 번만 기다린다 */
  const waited = new Set();
  /** @param {string} key */
  function waitForRelease(key) {
    if (waited.has(key)) return;
    waited.add(key);
    navigator.locks
      .request(key, { mode: "shared", signal: AbortSignal.timeout(LOCK_WAIT_MS) }, () => {})
      .then(offer, () => {}); // 시간이 지나도 쥐고 있으면 다른 창이 쓰는 중
  }

  elements.restore.addEventListener("click", () => {
    const key = offered;
    const item = key && store.read(key);
    if (!key || !item || item.target !== snapshot().target) {
      notify("다른 창에서 이미 열었거나 버린 글이에요");
      void offer();
      return;
    }
    // 그 사이에 쓴 것이 있으면 자리를 맞바꿔서 그것도 남긴다. 못 남기면 덮지 않는다
    const swapped = isDirty();
    if (swapped && !keep(key)) return;
    const { values, rewind } = replay(fields, same, item, snapshot().saved);
    restore(values, item, rewind);
    // 이 창의 것으로 보관한 뒤에 지운다
    if (keep(ownKey) && !swapped) store.remove(key);
    void offer();
  });
  confirmTwice(elements.discard, "정말 버릴까요?", async () => {
    if (offered) store.remove(offered);
    await offer();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("pagehide", flush);

  return {
    changed,
    /** 글을 다 불러온 뒤 한 번 */
    start() {
      ready = true;
      void offer();
    },
    /**
     * 겹쳤을 때 고르지 않은 쪽을 남긴다. 알림 줄에는 offer()를 불러야 뜬다
     * @param {{ values: V }} [part] 생략하면 지금 편집기 내용 @returns {boolean} 남겼으면 true
     */
    stash: (part) => keep(PREFIX + crypto.randomUUID(), { ...snapshot(), ...part, replaced: true }),
    offer,
    /** 이 창에서 쓰던 것을 버림 (휴지통으로 보낼 때) */
    forget() {
      clearTimeout(timer);
      waitingSince = 0;
      store.remove(ownKey);
    },
  };
}
