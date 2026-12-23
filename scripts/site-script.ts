/** 방문자 스크립트(src/site/client/main.ts, 설계 31)를 esbuild로 묶고 압축해 글자로. 모든 페이지의 <head>에 통째로 들어간다 */
import { build } from "esbuild";

export async function bundleSiteScript(): Promise<string> {
  const result = await build({
    entryPoints: ["src/site/client/main.ts"],
    bundle: true,
    // main.ts가 스스로 함수로 감싸므로 더 감싸지 않는다 (esm이어도 import·export가 없어 보통 <script>로 돈다)
    format: "esm",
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
