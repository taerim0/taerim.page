/** 언어 기억·자동 이동 (설계 12-11)과 언어 메뉴 (설계 16-16, 시안 G-2) */

/** localStorage 이름 */
const STORAGE_KEY = "lang";

/**
 * 기억한 언어로 옮겨 갈 주소. 옮기지 않아도 되면 null.
 * 주소에 ?lang= 이 있으면 옮기지 않음 (미번역 팝업의 [한국어로 읽기] 등 한 번만 다른 언어로 볼 때)
 */
export function rememberedLanguagePath(saved: string | null, pageLanguage: string, search: string, pathIn: (language: string) => string | null): string | null {
  if (!saved || saved === pageLanguage || /[?&]lang=/.test(search)) return null;
  return pathIn(saved) || null;
}

/**
 * 기억한 언어가 이 페이지 언어와 다르면 같은 페이지의 그 언어 주소(<html data-path-{언어}>)로 이동.
 * 저장이 막힌 브라우저는 아무것도 안 함. 봇은 이동을 따라가지 않음
 * @returns 이동을 시작했으면 true
 */
export function goToRememberedLanguage(): boolean {
  try {
    const root = document.documentElement;
    const path = rememberedLanguagePath(localStorage.getItem(STORAGE_KEY), root.lang, location.search, (language) => root.getAttribute(`data-path-${language}`));
    if (!path) return false;
    location.replace(path + location.search + location.hash);
    return true;
  } catch {
    return false;
  }
}

/** 언어 메뉴 열기·닫기 (aria-expanded 같이). CSS가 목록을 버튼 아래 오른쪽 맞춤으로 */
function setLanguageMenu(open: boolean, focusButton = false): void {
  const menu = document.querySelector(".lang-menu");
  if (!menu) return;
  menu.classList.toggle("open", open);
  const button = menu.querySelector<HTMLElement>(".lang-button");
  if (!button) return;
  button.setAttribute("aria-expanded", String(open));
  if (focusButton) button.focus();
}

export function closeLanguageMenu(): void {
  setLanguageMenu(false);
}

/** Esc면 닫고 버튼으로 초점 */
export function closeLanguageMenuOnEscape(): void {
  addEventListener("keydown", (event) => {
    if (document.querySelector(".lang-menu.open") && event.key === "Escape") setLanguageMenu(false, true);
  });
}

/**
 * 누르기: 지구본 버튼은 열고 닫기, 목록 바깥은 닫기, 언어 링크(data-set-lang)는 그 언어를 기억
 * @returns 버튼을 눌러 여기서 끝났으면 true
 */
export function handleLanguageClick(target: Element): boolean {
  if (target.closest(".lang-button")) {
    setLanguageMenu(!document.querySelector(".lang-menu.open"));
    return true;
  }
  if (!target.closest(".lang-switch")) closeLanguageMenu();
  const link = target.closest("a[data-set-lang]");
  if (link) {
    try {
      localStorage.setItem(STORAGE_KEY, link.getAttribute("data-set-lang")!);
    } catch {
      // 저장이 막힌 브라우저: 기억 없이 그냥 이동
    }
  }
  return false;
}
