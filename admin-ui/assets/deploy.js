// @ts-check
/**
 * [배포] 버튼 (모든 관리자 화면 머리글, 설계 16-11)
 * - 누르면 공개 사이트 빌드·배포를 요청한다 (GitHub Actions). 실제 반영은 1~2분 뒤
 * - 옆에 가장 최근 배포 상태를 보여주고, 진행 중이면 10초마다 다시 확인한다
 * - 요청한 뒤에는 새 실행 기록이 보일 때까지 확인한다 (GitHub에 늦게 생기면 앞 배포의 결과가 보이므로)
 * - 배포 설정이 없는 곳(로컬 개발)에서는 버튼이 꺼진다
 */
import { ApiError, deployApi } from "./api.js";
import { el, formatDateTime, notify } from "./ui.js";

/** @typedef {import("./api.js").DeployRun} DeployRun */

const button = /** @type {HTMLButtonElement | null} */ (document.getElementById("deploy-button"));
const status = /** @type {HTMLElement | null} */ (document.getElementById("deploy-status"));

/** 진행 중 확인 간격과 최대 확인 횟수 (10초 × 60 = 10분) */
const POLL_MS = 10_000;
const MAX_POLLS = 60;
let pollTimer = 0;
let polls = 0;
/** 요청한 배포의 실행 기록을 기다리는 간격과 최대 횟수 (3초 × 20 = 1분) */
const WAIT_MS = 3000;
const MAX_WAITS = 20;
let waits = 0;
/** 배포를 요청하기 직전의 실행 주소 (없었으면 null). undefined면 기다리는 중이 아님 @type {string | null | undefined} */
let previousRun;

/** @param {DeployRun | null} run */
function isRunning(run) {
  return run !== null && run.status !== "completed";
}

/** @param {DeployRun | null} run */
function renderStatus(run) {
  if (!status) return;
  if (run === null) {
    status.replaceChildren("배포한 적 없음");
    return;
  }
  const when = formatDateTime(run.createdAt);
  const result = isRunning(run)
    ? el("span", { class: "deploy-running" }, "배포 중…")
    : run.conclusion === "success"
      ? el("span", { class: "deploy-ok" }, "성공")
      : el("span", { class: "deploy-failed" }, "실패");
  // 상태 글자를 누르면 GitHub의 실행 기록(로그)으로. "배포 11-11 04:02 · 성공"
  status.replaceChildren(el("a", { href: run.url, target: "_blank", rel: "noopener noreferrer", title: "GitHub 실행 기록 열기" }, `배포 ${when} · `, result));
}

/** 상태를 받아 와서 그리고, 진행 중이면 다시 확인 예약 */
async function refresh() {
  clearTimeout(pollTimer);
  try {
    const { run } = await deployApi.status();
    if (previousRun !== undefined && (run?.url ?? null) === previousRun && waits++ < MAX_WAITS) {
      pollTimer = window.setTimeout(refresh, WAIT_MS);
      return;
    }
    previousRun = undefined;
    renderStatus(run);
    if (button) button.disabled = isRunning(run);
    if (isRunning(run) && polls++ < MAX_POLLS) pollTimer = window.setTimeout(refresh, POLL_MS);
  } catch (error) {
    if (!button || !status) return;
    if (error instanceof ApiError && error.code === "unavailable") {
      button.disabled = true;
      button.title = error.message;
      status.replaceChildren();
    } else {
      // 잠깐의 끊김·502일 수 있어서 버튼은 켜 두고 다시 확인
      button.disabled = false;
      status.replaceChildren("배포 상태를 확인하지 못했어요");
      if (polls++ < MAX_POLLS) pollTimer = window.setTimeout(refresh, POLL_MS);
    }
  }
}

button?.addEventListener("click", async () => {
  button.disabled = true;
  try {
    const before = await deployApi.status();
    await deployApi.request();
    previousRun = before.run?.url ?? null;
    waits = 0;
    notify("배포를 요청했어요. 1~2분 뒤 공개 사이트에 반영돼요", "info");
    // GitHub에 실행 기록이 생기기까지 몇 초 걸려서 조금 뒤에 확인
    polls = 0;
    if (status) status.replaceChildren("배포 요청함…");
    clearTimeout(pollTimer);
    pollTimer = window.setTimeout(refresh, WAIT_MS);
  } catch (error) {
    notify(error instanceof ApiError ? error.message : "배포를 요청하지 못했어요");
    button.disabled = false;
  }
});

void refresh();
