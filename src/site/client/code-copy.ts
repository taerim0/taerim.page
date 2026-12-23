/** 코드 복사 (설계 13-6). 관리자 미리보기 admin-ui/assets/code-blocks.js와 같은 규칙 */

/** 버튼마다 data-copied를 지우는 타이머 */
const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** 복사 버튼을 눌렀으면: 줄마다 .code-text를, 지운 줄(.line-del)은 빼고 클립보드에 → 잠깐 data-copied */
export function handleCodeCopyClick(target: Element): void {
  const button = target.closest(".code-copy");
  const block = button?.closest(".code-block");
  if (!button || !block || !navigator.clipboard) return;
  const lines = [...block.querySelectorAll(".line")]
    .filter((line) => !line.classList.contains("line-del"))
    .map((line) => line.querySelector(".code-text")?.textContent ?? "");
  navigator.clipboard
    .writeText(lines.join("\n"))
    .then(() => {
      button.setAttribute("data-copied", "true");
      clearTimeout(timers.get(button)); // 연달아 누르면 마지막부터 1.5초
      timers.set(button, setTimeout(() => button.removeAttribute("data-copied"), 1500));
    })
    .catch(() => {}); // 클립보드 거부: 표시 없이 넘어감
}
