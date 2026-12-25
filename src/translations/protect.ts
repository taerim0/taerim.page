import { hasInnerBlockMark, inlineMathFinder } from "../markdown/math.ts";

/**
 * 코드 블록 보호 (설계 12-8).
 * 번역 모델에 보내기 전에 ```·~~~ 코드 블록을 `[[CODE_1]]` 한 줄로 바꾸고, 받은 뒤 원래대로 되돌린다.
 * → 모델이 코드를 건드릴 수 없고, 보내는 양도 줄어든다.
 *
 * - 여는 줄: (들여쓰기) + ``` 또는 ~~~ 3개 이상 (+ 언어 이름). 닫는 줄: (여는 줄 들여쓰기 + 3칸까지) 같은 글자가 여는 것 이상 + 공백만
 * - 목록 기호와 같은 줄에서 열어도 된다 (`1. ```bash`). 기호 폭까지가 들여쓰기이고, 그보다 덜 들여쓴 줄이 나오면 목록 항목과 함께 끝난다
 * - 닫히지 않은 블록은 글 끝까지 (Markdown 규칙과 같음)
 * - 자리표 줄은 여는 줄의 들여쓰기와 목록 기호를 그대로 둔다 (목록 안 코드 블록의 구조 유지)
 * - 인용(>) 안의 코드 블록은 보호하지 않는다 (그대로 보냄 — 드물고, 안 해도 깨지지는 않음)
 * - 줄바꿈은 \n으로 맞춘다
 */

export interface ProtectedText {
  /** 코드 블록이 자리표로 바뀐 글 */
  text: string;
  /** blocks[0] = [[CODE_1]]의 원래 줄들 */
  blocks: string[];
}

/** 줄 앞의 들여쓰기 + 목록 기호들 */
const LIST_PREFIX = "[ \\t]*(?:(?:[-*+]|\\d{1,9}[.)])[ \\t]+)*";
const LINE_START = new RegExp(`^${LIST_PREFIX}`);
const OPEN = new RegExp(`^(${LIST_PREFIX})(\`{3,}|~{3,})(.*)$`);

export function placeholder(index: number): string {
  return `[[CODE_${index + 1}]]`;
}

export function protectCodeBlocks(markdown: string): ProtectedText {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const blocks: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i]!);
    // ``` 뒤 언어 이름에 `가 있으면 코드 블록이 아님 (Markdown 규칙)
    if (!open || (open[2]![0] === "`" && open[3]!.includes("`")) || !canStartList(open[1]!, out)) {
      out.push(lines[i]!);
      continue;
    }
    const fence = open[2]!;
    const close = new RegExp(`^([ \\t]*)${fence[0] === "`" ? "`" : "~"}{${fence.length},}[ \\t]*$`);
    const inList = open[1]!.trim() !== "";
    const indent = indentWidth(open[1]!);
    const maxIndent = indent + 3; // 더 들여쓴 ```는 코드의 일부
    const closes = (line: string) => {
      const match = close.exec(line);
      return match !== null && indentWidth(match[1]!) <= maxIndent;
    };
    /** 목록 항목 밖으로 나간 줄인지 */
    const leaves = (line: string) => inList && line.trim() !== "" && indentWidth(/^[ \t]*/.exec(line)![0]) < indent;
    let end = i + 1;
    while (end < lines.length && !leaves(lines[end]!) && !closes(lines[end]!)) end++;
    let last = Math.min(end, lines.length - 1);
    if (end < lines.length && leaves(lines[end]!)) {
      last = end - 1;
      while (last > i && lines[last]!.trim() === "") last--; // 항목 뒤 빈 줄은 글에 남김
    }
    out.push(open[1]! + placeholder(blocks.length));
    blocks.push(lines.slice(i, last + 1).join("\n"));
    i = last;
  }
  return { text: out.join("\n"), blocks };
}

/**
 * prefix의 목록 기호가 정말 목록을 시작하는지: 1이 아닌 번호는 문단 바로 아래 줄에서 목록을 시작하지 못한다 (Markdown 규칙).
 * 위쪽 줄이 더 안쪽(앞 항목의 글)이면 다음 항목이라 된다
 */
function canStartList(prefix: string, before: readonly string[]): boolean {
  const number = /^[ \t]*(\d+)/.exec(prefix)?.[1];
  if (number === undefined || Number(number) === 1) return true;
  const indent = indentWidth(/^[ \t]*/.exec(prefix)![0]);
  for (let i = before.length - 1; i >= 0; i--) {
    const line = before[i]!;
    if (line.trim() === "") return i === before.length - 1;
    if (/^[ \t]*(?:#{1,6}[ \t]|\[\[CODE_\d+\]\]$)/.test(line)) return true; // 제목·코드 블록 뒤는 문단이 아님
    if (indentWidth(LINE_START.exec(line)![0]) >= indent + 2) return true;
  }
  return before.length === 0;
}

/** 들여쓰기 칸 수 (탭은 4칸 자리까지, 목록 기호는 글자마다 한 칸) */
function indentWidth(indent: string): number {
  let width = 0;
  for (const char of indent) width += char === "\t" ? 4 - (width % 4) : 1;
  return width;
}

/** 자리표마다 [개수, 혼자 한 줄에 있는지(앞의 목록 기호는 괜찮음)] */
export function findPlaceholders(text: string, count: number): { index: number; occurrences: number; ownLine: boolean }[] {
  return Array.from({ length: count }, (_, index) => {
    const mark = placeholder(index);
    const occurrences = text.split(mark).length - 1;
    const ownLine = new RegExp(`^${LIST_PREFIX}${escape(mark)}[ \\t]*$`, "m").test(text);
    return { index, occurrences, ownLine };
  });
}

/** 모델이 지어낸 자리표 번호(원래 없던 [[CODE_n]])가 있는지 */
export function hasUnknownPlaceholder(text: string, count: number): boolean {
  return [...text.matchAll(/\[\[CODE_(\d+)\]\]/g)].some((match) => {
    const n = Number(match[1]);
    return n < 1 || n > count;
  });
}

/** 자리표 줄을 목록 기호까지 통째로 원래 코드 블록으로 (자리표 검사를 통과한 글에만 쓴다) */
export function restoreCodeBlocks(text: string, blocks: readonly string[]): string {
  let restored = text;
  blocks.forEach((block, index) => {
    // 함수로 넘겨서 코드 안의 $ 같은 글자가 바꾸기 규칙으로 해석되지 않게
    restored = restored.replace(new RegExp(`^${LIST_PREFIX}${escape(placeholder(index))}[ \\t]*$`, "m"), () => block);
  });
  return restored;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── 수식 보호 (설계 13-8) ──────────────────────────────
// 코드 블록을 먼저 자리표로 바꾼 글에 쓴다 (코드 안의 $는 이미 빠져 있음)

/** 보호한 수식 하나 */
export interface ProtectedMath {
  /** 원래 글자 ($…$ 또는 $$…$$ 줄들) */
  source: string;
  /** 블록 수식이면 true (자리표가 한 줄에 혼자 있어야 함) */
  block: boolean;
}

export function mathPlaceholder(index: number): string {
  return `[[MATH_${index + 1}]]`;
}

/** 인용·목록 기호나 깊은 들여쓰기 뒤의 한 줄 $$…$$ */
const NESTED_BLOCK_MATH = /^([ \t]*(?:(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]))[ \t]*)*)(\$\$.+\$\$)([ \t]*)$/;

/** 목록 항목 안에서 여는 $$ (`- $$`, 항목 안에 들여쓴 $$) */
const LIST_BLOCK_MATH_OPEN = new RegExp(`^(${LIST_PREFIX})(\\$\\$.*)$`);

/**
 * 목록 항목 안에서 여러 줄로 쓴 블록 수식의 마지막 줄. 아니면 -1 (렌더러와 같이 항목 밖으로 나가면 수식이 아님)
 * @param prefix 여는 $$ 앞의 들여쓰기와 목록 기호
 */
function listMathEnd(lines: readonly string[], start: number, prefix: string): number {
  const indent = indentWidth(prefix);
  for (let j = start + 1; j < lines.length; j++) {
    const line = lines[j]!;
    if (line.trim() !== "" && indentWidth(/^[ \t]*/.exec(line)![0]) < indent) return -1;
    if (line.trimEnd().endsWith("$$")) return j;
  }
  return -1;
}

/**
 * 수식을 [[MATH_n]] 자리표로. 블록($$ 줄)은 한 줄로, 문장 안($…$)은 그 자리에.
 * 인라인 코드(`…`) 안의 $는 건드리지 않는다. 찾는 규칙은 렌더러와 같음(inlineMathFinder)
 */
export function protectMath(text: string): { text: string; maths: ProtectedMath[] } {
  const maths: ProtectedMath[] = [];
  // 1) 블록: 줄 처음(들여쓰기 3칸까지) $$ … $$ 로 끝나는 줄까지
  const lines = text.split("\n");
  const out: string[] = [];
  let canClose = true; // 뒤에 $$로 끝나는 줄이 없다고 확인하면 false (줄마다 끝까지 다시 훑지 않게)
  for (let i = 0; i < lines.length; i++) {
    const open = /^( {0,3})\$\$(.*)$/.exec(lines[i]!);
    if (!open) {
      // 인용·목록 안에서도 렌더러는 블록 수식으로 읽음 → 그 자리에서 보호
      const nested = NESTED_BLOCK_MATH.exec(lines[i]!);
      if (nested && !hasInnerBlockMark(nested[2]!.slice(2))) {
        out.push(nested[1]! + mathPlaceholder(maths.length) + nested[3]!);
        maths.push({ source: nested[2]!, block: false });
        continue;
      }
      const inList = LIST_BLOCK_MATH_OPEN.exec(lines[i]!);
      const listEnd = inList && canClose && !hasInnerBlockMark(inList[2]!.slice(2)) ? listMathEnd(lines, i, inList[1]!) : -1;
      if (listEnd !== -1) {
        out.push(inList![1]! + mathPlaceholder(maths.length));
        maths.push({ source: [inList![2]!, ...lines.slice(i + 1, listEnd + 1)].join("\n"), block: false });
        i = listEnd;
      } else out.push(lines[i]!);
      continue;
    }
    if (hasInnerBlockMark(open[2]!)) {
      out.push(lines[i]!); // "$$a$$ 와 같다"는 문장 (렌더러와 같음)
      continue;
    }
    const rest = open[2]!.trimEnd();
    let end = -1;
    if (rest.length > 2 && rest.endsWith("$$")) end = i;
    else if (canClose) for (let j = i + 1; j < lines.length; j++) if (lines[j]!.trimEnd().endsWith("$$")) { end = j; break; }
    if (end === -1) {
      canClose = false;
      out.push(lines[i]!); // 닫히지 않은 $$ 는 수식이 아님 (렌더러와 같음)
      continue;
    }
    out.push(open[1]! + mathPlaceholder(maths.length));
    maths.push({ source: lines.slice(i, end + 1).join("\n"), block: true });
    i = end;
  }
  // 2) 문장 안: 인라인 코드 밖의 $…$
  const joined = out.join("\n");
  const findMathEnd = inlineMathFinder(joined);
  let result = "";
  for (let i = 0; i < joined.length; i++) {
    const ch = joined[i]!;
    if (ch === "\\") {
      result += joined.slice(i, i + 2); // \$ 등은 그대로
      i++;
      continue;
    }
    if (ch === "`") {
      const ticks = /^`+/.exec(joined.slice(i))![0];
      const close = joined.indexOf(ticks, i + ticks.length);
      if (close !== -1) {
        result += joined.slice(i, close + ticks.length); // 인라인 코드는 통째로
        i = close + ticks.length - 1;
        continue;
      }
    }
    if (ch === "$") {
      const end = findMathEnd(i);
      if (end !== -1) {
        result += mathPlaceholder(maths.length);
        maths.push({ source: joined.slice(i, end + 1), block: false });
        i = end;
        continue;
      }
    }
    result += ch;
  }
  return { text: result, maths };
}

/** 수식 자리표 검사: 문제가 있으면 이유, 없으면 null */
export function checkMathPlaceholders(text: string, maths: readonly ProtectedMath[]): string | null {
  for (const [index, math] of maths.entries()) {
    const mark = mathPlaceholder(index);
    const occurrences = text.split(mark).length - 1;
    if (occurrences === 0) return `수식 ${mark}이 빠졌어요`;
    if (occurrences > 1) return `수식 ${mark}이 여러 번 나와요`;
    if (math.block && !new RegExp(`^[ \\t]*${escape(mark)}[ \\t]*$`, "m").test(text)) return `블록 수식 ${mark}이 한 줄에 혼자 있지 않아요`;
  }
  const unknown = [...text.matchAll(/\[\[MATH_(\d+)\]\]/g)].some((match) => {
    const n = Number(match[1]);
    return n < 1 || n > maths.length;
  });
  return unknown ? "원문에 없는 수식 자리표가 생겼어요" : null;
}

/** 수식 자리표를 원래 수식으로 (검사를 통과한 글에만) */
export function restoreMath(text: string, maths: readonly ProtectedMath[]): string {
  let restored = text;
  maths.forEach((math, index) => {
    const mark = mathPlaceholder(index);
    restored = math.block
      ? restored.replace(new RegExp(`^[ \\t]*${escape(mark)}[ \\t]*$`, "m"), () => math.source)
      : restored.split(mark).join(math.source);
  });
  return restored;
}
