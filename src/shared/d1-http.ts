/**
 * Worker 밖(빌드 스크립트, GitHub Actions)에서 원격 D1을 쓰기 위한 어댑터.
 * Cloudflare D1 HTTP API(POST …/d1/database/{id}/query)를 D1Database 모양으로 감싼다
 * → D1PostRepository를 그대로 쓸 수 있다 (같은 SQL, 같은 변환).
 *
 * batch(여러 문장을 한 트랜잭션으로)는 지원하지 않는다. 빌드는 읽기만 하고,
 * 조회 수 수집(scripts/collect-views.ts --remote)은 한 문장씩 저장한다.
 * 잠깐의 실패는 다시 보내므로, 두 번 실행되면 결과가 달라지는 문장은 여기로 보내지 않는다.
 */
import type { D1Database, D1PreparedStatement, D1Result, D1Value } from "./d1.ts";
import { fetchWithRetry } from "./retry.ts";
import type { RetryOptions } from "./retry.ts";

export interface D1HttpOptions extends RetryOptions {
  /** Cloudflare 계정 id */
  accountId: string;
  /** D1 데이터베이스 id (wrangler.jsonc의 database_id) */
  databaseId: string;
  /** API 토큰 (권한: 빌드는 D1 읽기면 충분, 조회 수 저장은 D1 편집) */
  apiToken: string;
}

/** D1 HTTP API 응답 중 쓰는 칸 */
interface QueryResponse {
  success: boolean;
  errors?: { code: number; message: string }[];
  result?: { results?: Record<string, unknown>[]; meta?: { changes?: number; last_row_id?: number } }[];
}

export function createD1Http(options: D1HttpOptions): D1Database {
  const url = `https://api.cloudflare.com/client/v4/accounts/${options.accountId}/d1/database/${options.databaseId}/query`;

  async function query(sql: string, params: D1Value[]): Promise<D1Result> {
    const response = await fetchWithRetry(
      url,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ sql, params }),
      },
      options,
    );
    const data = (await response.json().catch(() => null)) as QueryResponse | null;
    if (!response.ok || !data?.success) {
      const detail = data?.errors?.map((e) => `${e.code} ${e.message}`).join(", ") ?? "";
      throw new Error(`D1 HTTP API 요청 실패 (${response.status}) ${detail}`.trim());
    }
    const first = data.result?.[0];
    return {
      results: first?.results ?? [],
      meta: { changes: first?.meta?.changes ?? 0, last_row_id: first?.meta?.last_row_id ?? 0 },
    };
  }

  function statement(sql: string, params: D1Value[]): D1PreparedStatement {
    return {
      bind: (...values) => statement(sql, values),
      first: async <Row>() => ((await query(sql, params)).results[0] as Row | undefined) ?? null,
      all: async <Row>() => (await query(sql, params)) as D1Result<Row>,
      run: () => query(sql, params),
    };
  }

  return {
    prepare: (sql) => statement(sql, []),
    batch: async () => {
      throw new Error("D1 HTTP 어댑터는 batch를 지원하지 않아요 (빌드는 읽기만 해요)");
    },
  };
}
