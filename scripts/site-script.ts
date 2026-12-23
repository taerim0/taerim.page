/** 방문자 스크립트(src/site/client/main.ts, 설계 31)를 esbuild로 묶고 압축해 글자로. 모든 페이지의 <head>에 통째로 들어간다 */
import { build } from "esbuild";

export async function bundleSiteScript(): Promise<string> {
  const result = await build({
    entryPoints: ["src/site/client/main.ts"],
    bundle: true,
    // 함수 하나로 감싸 이름이 페이지에 새지 않게
    format: "iife",
    target: "es2022",
    minify: true,
    legalComments: "none",
    write: false,
    logLevel: "warning",
  });
  const script = result.outputFiles[0]?.text.trim() ?? "";
  // 스크립트 없는 사이트가 조용히 배포되지 않게
  if (!script) throw new Error("방문자 스크립트가 비어 있습니다: src/site/client/main.ts");
  return script;
}
