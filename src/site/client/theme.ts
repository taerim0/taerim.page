/**
 * 라이트/다크 (설계 13-7)
 * - 기본은 기기 설정 (CSS의 prefers-color-scheme). 머리글 버튼(data-theme-toggle)을 누르면 반대 모드로 바꾸고 기억
 * - 기억한 모드는 그리기 전에 <html data-theme="light|dark">로 → 깜빡임 없음. CSS가 data-theme을 기기 설정보다 먼저 봄
 */

export type Theme = "light" | "dark";

/** localStorage 이름 */
const STORAGE_KEY = "theme";

/** 다크인지: data-theme이 있으면 그것, 없으면 기기 설정 */
export function isDarkTheme(attribute: string | null, deviceIsDark: boolean): boolean {
  return attribute === "dark" || (attribute !== "light" && deviceIsDark);
}

/** 지금 화면이 다크인지 (댓글 스크립트도 씀) */
export function isDark(): boolean {
  return isDarkTheme(document.documentElement.getAttribute("data-theme"), matchMedia("(prefers-color-scheme: dark)").matches);
}

/** 기억한 모드를 그리기 전에 적용 */
export function restoreTheme(): void {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") document.documentElement.setAttribute("data-theme", saved);
  } catch {
    // 저장이 막힌 브라우저: 기기 설정대로
  }
}

/** 버튼의 aria-pressed = 지금 다크인지 */
export function syncThemeButton(): void {
  document.querySelector("[data-theme-toggle]")?.setAttribute("aria-pressed", String(isDark()));
}

/** 모드를 바꾸고 기억 */
function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // 저장이 막힌 브라우저: 이 페이지에서만 바뀜
  }
  syncThemeButton();
}

// ── 물결 전환 (설계 16-19) ───────────────────────────

const WAVE_MS = 700;
/** 물결 모양을 몇 번에 나눠 계산할지 (장 수는 +1) */
const WAVE_STEPS = 42;
/** 물결 한 줄을 이루는 점의 간격 수 (점은 +1) */
const WAVE_POINTS = 24;
/** 물결 높이 px (가운데 때 가장 크고 처음·끝에서 0) */
const WAVE_HEIGHT = 12;

/**
 * 다크 쪽 화면을 자를 물결 모양 43장. 라이트→다크는 아래에서 차오르고, 다크→라이트는 위에서부터 빠진다.
 * 좌표는 %(+ 물결 px): 화면 배율이 100%가 아니면 전환 화면 크기가 소수라, innerHeight(정수)로 그리면
 * 맨 아래가 덜 덮여 흰 줄이 보였음 (2026-11-20)
 */
export function waveFrames(toDark: boolean): { clipPath: string }[] {
  const frames: { clipPath: string }[] = [];
  for (let step = 0; step <= WAVE_STEPS; step++) {
    const time = step / WAVE_STEPS;
    const eased = time < 0.5 ? 2 * time * time : 1 - Math.pow(-2 * time + 2, 2) / 2;
    const top = 100 * (1 - (toDark ? eased : 1 - eased));
    const height = WAVE_HEIGHT * Math.sin(Math.PI * time);
    const phase = time * 4;
    const points: string[] = [];
    for (let point = 0; point <= WAVE_POINTS; point++) {
      const x = point / WAVE_POINTS;
      const wave = height * Math.sin(x * Math.PI * 3 + phase) + height * 0.5 * Math.sin(x * Math.PI * 7 - phase * 1.3);
      points.push(`${(x * 100).toFixed(2)}% calc(${top.toFixed(3)}% + ${wave.toFixed(1)}px)`);
    }
    points.push("100% 100%", "0% 100%");
    frames.push({ clipPath: `polygon(${points.join(",")})` });
  }
  return frames;
}

/** 물결 전환 중인지 (그동안 다시 누르면 무시) */
let waving = false;

/**
 * 반대 모드로. View Transitions로 화면을 찍어 두고 바꾼 뒤 다크 쪽 화면을 물결 모양으로 자른다.
 * 지원 안 하는 브라우저·동작 줄이기면 바로 바뀜. 기기 설정이 바뀔 때는 움직임 없음
 */
export function toggleTheme(reducedMotion: boolean): void {
  const next: Theme = isDark() ? "light" : "dark";
  if (waving) return;
  const root = document.documentElement;
  if (reducedMotion || !document.startViewTransition || !root.animate) {
    applyTheme(next);
    return;
  }
  waving = true;
  const toDark = next === "dark";
  const frames = waveFrames(toDark);
  root.classList.add(toDark ? "wave-up" : "wave-down");
  const transition = document.startViewTransition(() => applyTheme(next));
  let animation: Animation | undefined;
  transition.ready.then(() => {
    // 끝 모양 유지(fill: forwards): 전환이 정리되기 전 한 프레임 동안 옛 화면이 다시 보이지 않게
    animation = root.animate(frames, {
      duration: WAVE_MS,
      easing: "linear",
      fill: "forwards",
      pseudoElement: toDark ? "::view-transition-new(root)" : "::view-transition-old(root)",
    });
  });
  const finish = () => {
    // 안 지우면 끝 모양이 다음 전환 화면에 남음
    animation?.cancel();
    root.classList.remove("wave-up", "wave-down");
    waving = false;
  };
  transition.finished.then(finish, finish);
}
