import type { D1Database } from "../shared/d1.ts";
import { ConflictError, NotFoundError, ValidationError } from "../shared/errors.ts";
import type { FieldIssue, SeriesField } from "../shared/errors.ts";
import { isLifeKind, KIND_LABELS } from "../posts/types.ts";
import type { PostKind, PostStatus } from "../posts/types.ts";
import { charCount } from "../posts/validation.ts";

/**
 * 시리즈 (설계 32): 이어지는 글·노트를 정한 순서로 묶는다.
 * - 글 하나는 시리즈 하나에만. 글과 노트는 한 시리즈에 섞일 수 있고, 여행·일상은 넣지 않음
 * - 순서는 직접 정함 (처음 넣으면 맨 뒤). 공개한 시각과 상관없음
 * - 글의 내용이 아니라서 작업본을 거치지 않고 바로 저장, 글의 수정 시각도 그대로. 공개 사이트는 [배포]해야 바뀜
 * - 휴지통에 있는 글은 목록에서 빠지지만 자리는 남아서, 되살리면 제자리로
 */
export interface Series {
  id: number;
  title: string;
  /** 없으면 영어 페이지에도 한국어 이름 */
  titleEn: string | null;
  /** 순서대로. 초안도 들어 있음 (공개 사이트에서 거르는 건 빌드 몫) */
  posts: SeriesPost[];
}

export interface SeriesPost {
  id: number;
  title: string;
  kind: PostKind;
  status: PostStatus;
}

export type SeriesInput = Pick<Series, "title" | "titleEn">;

export const SERIES_LIMITS = { title: 100 } as const;

/** 이름 검사. 앞뒤 공백·줄바꿈을 정리하고, 빈 영어 이름은 null */
export function validateSeries(raw: unknown): SeriesInput {
  const data = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const issues: FieldIssue[] = [];
  const text = (field: SeriesField): string | null => {
    const value = data[field] ?? "";
    if (typeof value !== "string") {
      issues.push({ field, message: "이름은 글자여야 해요" });
      return null;
    }
    const cleaned = value.replace(/\s+/g, " ").trim();
    if (charCount(cleaned) > SERIES_LIMITS.title) issues.push({ field, message: `이름은 ${SERIES_LIMITS.title}자까지예요` });
    return cleaned || null;
  };
  const title = text("title");
  const titleEn = text("titleEn");
  if (title === null && issues.length === 0) issues.push({ field: "title", message: "시리즈 이름을 입력해 주세요" });
  if (issues.length > 0) throw new ValidationError(issues);
  return { title: title!, titleEn };
}

// ── 저장소 ─────────────────────────────────────────────

export interface SeriesRepository {
  /** 모든 시리즈 (만든 순서), 글은 시리즈 순서대로. 휴지통의 글은 빠짐 */
  list(): Promise<Series[]>;
  create(input: SeriesInput, at: string): Promise<number>;
  /** 없으면 false */
  update(id: number, input: SeriesInput, at: string): Promise<boolean>;
  /** 시리즈만 지움 (글은 그대로). 없으면 false */
  remove(id: number): Promise<boolean>;
  /** 글의 종류. 없거나 휴지통이면 null */
  kindOfPost(postId: number): Promise<PostKind | null>;
  /** 이 글이 시리즈에 들어 있는지 */
  has(postId: number): Promise<boolean>;
  /** 맨 뒤에 넣음. 다른 시리즈에 있었으면 옮기고, 이미 이 시리즈에 있으면 자리 그대로 */
  put(postId: number, seriesId: number): Promise<void>;
  /** 시리즈에서 뺌 (없으면 아무 일도 없음) */
  take(postId: number): Promise<void>;
  /** 이 글들끼리만 자리를 바꿈. 목록에 없는 글(방금 다른 창에서 넣은 글, 휴지통의 글)의 자리는 그대로 */
  reorder(id: number, postIds: readonly number[]): Promise<void>;
}

interface SeriesRow {
  id: number;
  title: string;
  title_en: string | null;
  post_id: number | null;
  post_title: string;
  kind: PostKind;
  status: PostStatus;
}

export class D1SeriesRepository implements SeriesRepository {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async list() {
    const { results } = await this.#db
      .prepare(
        `SELECT s.id, s.title, s.title_en, p.id AS post_id, p.title AS post_title, p.kind, p.status
         FROM series s
         LEFT JOIN series_posts sp ON sp.series_id = s.id
         LEFT JOIN posts p ON p.id = sp.post_id AND p.deleted_at IS NULL
         ORDER BY s.id, sp.position, sp.post_id`,
      )
      .all<SeriesRow>();
    const byId = new Map<number, Series>();
    for (const row of results) {
      let series = byId.get(row.id);
      if (!series) byId.set(row.id, (series = { id: row.id, title: row.title, titleEn: row.title_en, posts: [] }));
      if (row.post_id !== null) series.posts.push({ id: row.post_id, title: row.post_title, kind: row.kind, status: row.status });
    }
    return [...byId.values()];
  }

  async create(input: SeriesInput, at: string) {
    const result = await this.#db.prepare("INSERT INTO series (title, title_en, created_at, updated_at) VALUES (?, ?, ?, ?)").bind(input.title, input.titleEn, at, at).run();
    return result.meta.last_row_id;
  }

  async update(id: number, input: SeriesInput, at: string) {
    const result = await this.#db.prepare("UPDATE series SET title = ?, title_en = ?, updated_at = ? WHERE id = ?").bind(input.title, input.titleEn, at, id).run();
    return result.meta.changes > 0;
  }

  async remove(id: number) {
    // 연결도 같이 (ON DELETE CASCADE에만 기대지 않게 직접)
    const results = await this.#db.batch([this.#db.prepare("DELETE FROM series_posts WHERE series_id = ?").bind(id), this.#db.prepare("DELETE FROM series WHERE id = ?").bind(id)]);
    return results[1]!.meta.changes > 0;
  }

  async kindOfPost(postId: number) {
    const row = await this.#db.prepare("SELECT kind FROM posts WHERE id = ? AND deleted_at IS NULL").bind(postId).first<{ kind: PostKind }>();
    return row?.kind ?? null;
  }

  async has(postId: number) {
    return (await this.#db.prepare("SELECT post_id FROM series_posts WHERE post_id = ?").bind(postId).first()) !== null;
  }

  async put(postId: number, seriesId: number) {
    await this.#db
      .prepare(
        `INSERT INTO series_posts (post_id, series_id, position)
         SELECT ?, s.id, (SELECT COALESCE(MAX(position), -1) + 1 FROM series_posts WHERE series_id = s.id) FROM series s WHERE s.id = ?
         ON CONFLICT (post_id) DO UPDATE SET series_id = excluded.series_id, position = excluded.position
         WHERE series_posts.series_id <> excluded.series_id`,
      )
      .bind(postId, seriesId)
      .run();
  }

  async take(postId: number) {
    await this.#db.prepare("DELETE FROM series_posts WHERE post_id = ?").bind(postId).run();
  }

  async reorder(id: number, postIds: readonly number[]) {
    // 이 글들이 지금 쓰는 자리 번호들을 새 순서대로 다시 나눠 줌 → 목록에 없는 글은 건드리지 않음.
    // 한 문장으로 (요청당 쿼리 한도). FROM의 계산은 고치기 전에 모두 끝나서, 고치는 중인 자리를 다시 읽지 않음
    const json = JSON.stringify(postIds);
    await this.#db
      .prepare(
        `WITH mine AS (
           SELECT sp.post_id, sp.position, j.key AS wanted FROM series_posts sp JOIN json_each(?) j ON j.value = sp.post_id WHERE sp.series_id = ?
         ),
         slots AS (SELECT position, ROW_NUMBER() OVER (ORDER BY position, post_id) AS n FROM mine),
         turns AS (SELECT post_id, ROW_NUMBER() OVER (ORDER BY wanted) AS n FROM mine)
         UPDATE series_posts SET position = slots.position
         FROM turns JOIN slots ON slots.n = turns.n
         WHERE series_posts.post_id = turns.post_id`,
      )
      .bind(json, id)
      .run();
  }
}

// ── 서비스 ─────────────────────────────────────────────

/** 관리자 API가 부름 */
export class SeriesService {
  readonly #repo: SeriesRepository;
  readonly #now: () => Date;

  constructor(repo: SeriesRepository, options: { now?: () => Date } = {}) {
    this.#repo = repo;
    this.#now = options.now ?? (() => new Date());
  }

  list(): Promise<Series[]> {
    return this.#repo.list();
  }

  async create(raw: unknown): Promise<Series> {
    const input = validateSeries(raw);
    const id = await this.#repo.create(input, this.#now().toISOString());
    return { id, ...input, posts: [] };
  }

  /** 이름 바꾸기 → 새 목록 */
  async update(id: number, raw: unknown): Promise<Series[]> {
    if (!(await this.#repo.update(id, validateSeries(raw), this.#now().toISOString()))) throw notFound();
    return this.#repo.list();
  }

  /** 시리즈만 지움. 들어 있던 글은 그대로 남음 */
  async remove(id: number): Promise<void> {
    if (!(await this.#repo.remove(id))) throw notFound();
  }

  /** 글을 시리즈에 넣기(맨 뒤)·옮기기 { seriesId }, null이면 빼기 → 새 목록 */
  async setForPost(postId: number, raw: unknown): Promise<Series[]> {
    const seriesId = typeof raw === "object" && raw !== null && "seriesId" in raw ? raw.seriesId : undefined;
    if (seriesId !== null && !(typeof seriesId === "number" && Number.isSafeInteger(seriesId))) throw new ValidationError([], "시리즈 번호가 필요해요 (빼려면 null)");
    const kind = await this.#repo.kindOfPost(postId);
    if (kind === null) throw new NotFoundError("글을 찾을 수 없어요 (휴지통에 있으면 먼저 되살려 주세요)");
    if (seriesId === null) {
      await this.#repo.take(postId);
      return this.#repo.list();
    }
    if (isLifeKind(kind)) throw new ConflictError(`시리즈에는 글과 노트만 넣어요 — 지금은 ${KIND_LABELS[kind]}이에요`);
    await this.#repo.put(postId, seriesId);
    const list = await this.#repo.list();
    if (!list.some((series) => series.id === seriesId)) throw notFound();
    return list;
  }

  /** 순서 바꾸기 { ids }: 화면에 보이던 글 번호를 새 순서로 → 새 목록 */
  async reorder(id: number, raw: unknown): Promise<Series[]> {
    const ids = typeof raw === "object" && raw !== null && "ids" in raw ? raw.ids : undefined;
    if (!Array.isArray(ids) || !ids.every((value) => Number.isSafeInteger(value)) || new Set(ids).size !== ids.length) {
      throw new ValidationError([], "순서에는 글 번호를 한 번씩만 넣어 주세요");
    }
    await this.#repo.reorder(id, ids as number[]);
    const list = await this.#repo.list();
    if (!list.some((series) => series.id === id)) throw notFound();
    return list;
  }

  /** 글이 시리즈에 들어 있는지 (종류를 여행·일상으로 바꿀 때 글 서비스가 확인) */
  has(postId: number): Promise<boolean> {
    return this.#repo.has(postId);
  }
}

const notFound = () => new NotFoundError("시리즈를 찾을 수 없어요. 다른 창에서 지웠을 수 있어요");
