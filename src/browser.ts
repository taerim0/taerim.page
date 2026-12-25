/**
 * 관리자 화면(브라우저)용 번들의 입구. `npm run build:admin` → admin-ui/assets/lib.js
 *
 * 화면이 서버와 **같은 규칙**을 쓰도록, 규칙을 다시 적지 않고 서버 코드를 그대로 묶어서 보낸다.
 * - 렌더러: 미리보기 = 빌드 결과 (입력 중에는 바뀐 블록만, 멈추면 전체)
 * - 태그 정리·글자 수 세기: 화면 표시 = 서버 검사
 * - 글 종류(이름·쪽·공개 주소)와 이미지 주소 모양
 */
export {
  altFromFileName,
  deleteInBatches,
  fitWithin,
  imageMarkdown,
  MAX_IMAGE_SIDE,
  planUpload,
  replacePlaceholder,
  uploadingPlaceholder,
  WEBP_QUALITY,
} from "./images/client.ts";
export { findImageNames, IMAGE_PATH_PREFIX } from "./images/name.ts";
export { createBlockPreview } from "./markdown/blocks.ts";
export { embedUrls, renderMarkdown, renderPreview, setCodeHighlighter, setEmbedResolver, setMathRenderer } from "./markdown/index.ts";
export { charCount, isAllowedTag, normalizeTag, normalizeTags, TAG_CHARS_MESSAGE } from "./posts/validation.ts";
export { TagTree } from "./posts/tag-tree.ts";
export { isLifeKind, KIND_LABELS, kindOf, KINDS_OF_SIDE, POST_KINDS, sideOfKind, SIDE_LABELS } from "./posts/types.ts";
export { entryPath } from "./site/paths.ts";
