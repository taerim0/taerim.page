/**
 * Worker 밖(빌드, GitHub Actions)에서 Cloudflare API를 부를 때: 시간 제한 + 잠깐의 실패면 다시 시도.
 * 여러 번 불러도 결과가 같은 요청(읽기, 덮어쓰기)에만 쓴다.
 */
export interface RetryOptions {
  /** 테스트에서 바꿔 끼운다. 기본: 전역 fetch */
  fetch?: typeof fetch;
  /** 다시 시도하기 전에 쉬는 시간 (밀리초). 두 번째는 두 배 */
  retryDelayMs?: number;
}

/** 처음 한 번 + 다시 두 번 */
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;
/** 한 번의 요청이 본문까지 다 받는 데 걸릴 수 있는 시간 */
const TIMEOUT_MS = 30_000;

/** 잠깐의 실패로 볼 응답: 요청이 너무 많음, 서버 쪽 오류 */
const isTemporary = (status: number) => status === 429 || status >= 500;

/** fetch와 같지만 본문까지 다 받은 응답을 돌려준다. 끝까지 실패하면 마지막 응답이나 오류를 그대로 */
export async function fetchWithRetry(url: string, init: RequestInit, options: RetryOptions = {}): Promise<Response> {
  const doFetch = options.fetch ?? ((input, requestInit) => fetch(input, requestInit));
  const delay = options.retryDelayMs ?? RETRY_DELAY_MS;
  for (let attempt = 1; ; attempt++) {
    const last = attempt === ATTEMPTS;
    try {
      const response = await doFetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const bytes = await response.arrayBuffer();
      if (last || !isTemporary(response.status)) {
        return new Response(bytes.byteLength > 0 ? bytes : null, { status: response.status, headers: response.headers });
      }
    } catch (error) {
      if (last) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delay * attempt));
  }
}
