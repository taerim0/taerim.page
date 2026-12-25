/**
 * 블로그 이미지의 이름·주소 규칙. 올리기·정리·설정 검사·공개 사이트 빌드·편집 화면이 모두 이것을 쓴다.
 * 이름 = 내용 해시 12자 + 확장자. 예) "3f9a1c2b7d4e.webp" = R2 키 = 주소 /images/{이름}
 */

/** 이미지 주소 앞부분. 공개 사이트와 관리자가 같다 → 본문의 ![a](/images/x.webp)가 미리보기에서도 그대로 보인다 */
export const IMAGE_PATH_PREFIX = "/images/";

const NAME = "[0-9a-f]{12}\\.(?:webp|gif)";
const WHOLE_NAME = new RegExp(`^${NAME}$`);
const PATHS_IN_TEXT = new RegExp(`${IMAGE_PATH_PREFIX}(${NAME})`, "g");

/** 이미지 이름 모양인지 */
export function isImageName(name: string): boolean {
  return WHOLE_NAME.test(name);
}

/** 이미지 주소(/images/이름) 모양인지 */
export function isImagePath(path: string): boolean {
  return path.startsWith(IMAGE_PATH_PREFIX) && isImageName(path.slice(IMAGE_PATH_PREFIX.length));
}

/** 글자 안에 적힌 이미지 이름들 (나온 순서, 중복 없음). 글자 그대로 찾으므로 코드 블록 안의 주소도 나온다 */
export function findImageNames(text: string): string[] {
  return [...new Set([...text.matchAll(PATHS_IN_TEXT)].map((match) => match[1]!))];
}
