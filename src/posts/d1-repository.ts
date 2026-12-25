import type { D1Database, D1PreparedStatement, D1Value } from "../shared/d1.ts";
import { normalizePage, normalizePageSize } from "./repository.ts";
import type { GetOptions, PostRepository } from "./repository.ts";
import { compareTagNames, sortTagNames } from "./tag-order.ts";
import type {
  PostCounts,
  NewPostData,
  Page,
  Post,
  PostChanges,
  PostDraft,
  PostListFilter,
  PostKind,
  PostStatus,
  PostSummary,
  TagCount,
  Side,
  TagInfo,
  TagUsage,
} from "./types.ts";

/** posts 테이블 한 행 + 태그(JSON 글자) */
interface PostRow {
  id: number;
  title: string;
  body?: string; // 목록에서는 읽지 않는다
  summary: string | null;
  thumbnail: string | null;
  status: PostStatus;
  kind: PostKind;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  deleted_at: string | null;
  tags: string; // '["개발","블로그"]'
  has_draft?: number; // 목록에서만: 작업본이 있으면 1
}

interface DraftRow {
  post_id: number;
  title: string;
  body: string;
  summary: string | null;
  thumbnail: string | null;
  tags: string;
  updated_at: string;
}

/** 이 글의 태그 이름 목록을 JSON 글자 하나로 묶는 SQL 조각 (이름순) */
const TAGS_JSON = `(
  SELECT json_group_array(name) FROM (
    SELECT t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
    WHERE pt.post_id = p.id ORDER BY t.name
  )
) AS tags`;

const BASE_COLUMNS = `p.id, p.title, p.summary, p.thumbnail, p.status, p.kind,
  p.created_at, p.updated_at, p.published_at, p.deleted_at, ${TAGS_JSON}`;
/** 목록: 본문 대신 "작업본 있음" */
const SUMMARY_COLUMNS = `${BASE_COLUMNS},
  EXISTS (SELECT 1 FROM post_drafts d WHERE d.post_id = p.id) AS has_draft`;
/** 글 하나: 본문 포함 */
const POST_COLUMNS = `${BASE_COLUMNS}, p.body`;

/** 고칠 수 있는 항목 → 칸 이름. 여기 있는 이름만 SQL에 들어간다 (밖에서 온 이름을 SQL에 넣지 않음) */
const COLUMN_BY_FIELD = {
  title: "title",
  body: "body",
  summary: "summary",
  thumbnail: "thumbnail",
  status: "status",
  kind: "kind",
  updatedAt: "updated_at",
  publishedAt: "published_at",
} as const satisfies Record<Exclude<keyof PostChanges, "tags">, string>;

/**
 * D1 저장소. 실제 블로그가 쓰는 저장소.
 * 메모리 저장소와 똑같이 동작해야 한다 (공통 테스트로 확인).
 *
 * 여러 문장을 묶어야 하는 일(태그를 포함한 저장·수정, 작업본 반영)은 batch로 한 트랜잭션에 처리한다.
 * 값은 모두 ? 자리에 bind로 넣는다.
 */
export class D1PostRepository implements PostRepository {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async create(data: NewPostData): Promise<Post> {
    const [inserted] = await this.#db.batch<{ id: number }>([
      this.#db
        .prepare(
          `INSERT INTO posts (title, body, summary, thumbnail, status, kind, created_at, updated_at, published_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        )
        .bind(
          data.title,
          data.body,
          data.summary,
          data.thumbnail,
          data.status,
          data.kind ?? "post",
          data.createdAt,
          data.updatedAt,
          data.publishedAt,
        ),
      // 방금 넣은 글의 id: 같은 트랜잭션 안이고 번호가 줄지 않으므로 가장 큰 id가 방금 글이다
      ...this.#replaceTags("(SELECT max(id) FROM posts)", [], data.tags),
    ]);
    const id = inserted?.results[0]?.id;
    if (id === undefined) throw new Error("글을 저장했지만 id를 받지 못했어요");
    const post = await this.get(id);
    if (!post) throw new Error("방금 저장한 글을 찾지 못했어요");
    return post;
  }

  async get(id: number, options: GetOptions = {}): Promise<Post | null> {
    const trashCondition = options.includeTrashed ? "" : "AND p.deleted_at IS NULL";
    const row = await this.#db
      .prepare(`SELECT ${POST_COLUMNS} FROM posts p WHERE p.id = ? ${trashCondition}`)
      .bind(id)
      .first<PostRow>();
    return row ? toPost(row) : null;
  }

  async getMany(ids: readonly number[]): Promise<Post[]> {
    if (ids.length === 0) return [];
    const { results } = await this.#db
      .prepare(`SELECT ${POST_COLUMNS} FROM posts p WHERE p.id IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL ORDER BY p.id`)
      .bind(JSON.stringify(ids))
      .all<PostRow>();
    return results.map(toPost);
  }

  async list(filter: PostListFilter = {}): Promise<Page<PostSummary>> {
    const page = normalizePage(filter.page);
    const pageSize = normalizePageSize(filter.pageSize);

    const conditions = [filter.trash ? "p.deleted_at IS NOT NULL" : "p.deleted_at IS NULL"];
    const values: D1Value[] = [];
    if (filter.status !== undefined) {
      conditions.push("p.status = ?");
      values.push(filter.status);
    }
    if (filter.kind !== undefined) {
      conditions.push("p.kind = ?");
      values.push(filter.kind);
    } else if (filter.kinds !== undefined) {
      conditions.push("p.kind IN (SELECT value FROM json_each(?))");
      values.push(JSON.stringify(filter.kinds));
    }
    // 묶음마다 "그중 하나라도 붙은 글", 묶음끼리는 AND (tags는 한 태그씩 묶음, 설계 14)
    // 태그 목록은 JSON 하나로 넘겨서(json_each) 개수와 상관없이 ? 자리가 늘지 않게 한다
    const groups = filter.tagGroups ?? [...new Set(filter.tags ?? [])].map((tag) => [tag]);
    for (const group of groups) {
      if (group.length === 0) continue;
      conditions.push(`EXISTS (
        SELECT 1 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
        WHERE pt.post_id = p.id AND t.name IN (SELECT value FROM json_each(?))
      )`);
      values.push(JSON.stringify(group));
    }
    if (filter.edited) conditions.push("EXISTS (SELECT 1 FROM post_drafts d WHERE d.post_id = p.id)");
    if (filter.q) {
      // 제목 안에 그 글자 (LIKE의 %·_ 걱정 없이 instr, 영문 대소문자 무시)
      conditions.push("instr(lower(p.title), lower(?)) > 0");
      values.push(filter.q);
    }
    const where = conditions.join(" AND ");
    const sortColumn = filter.trash ? "p.deleted_at" : filter.status === "published" ? "p.published_at" : "p.updated_at";

    // 개수와 목록을 같은 트랜잭션에서 읽어 서로 어긋나지 않게
    const [countResult, rowsResult] = await this.#db.batch([
      this.#db.prepare(`SELECT COUNT(*) AS total FROM posts p WHERE ${where}`).bind(...values),
      this.#db
        .prepare(
          `SELECT ${SUMMARY_COLUMNS} FROM posts p WHERE ${where}
           ORDER BY ${sortColumn} DESC, p.id DESC LIMIT ? OFFSET ?`,
        )
        .bind(...values, pageSize, (page - 1) * pageSize),
    ]);

    const total = Number((countResult?.results[0] as { total?: number } | undefined)?.total ?? 0);
    const items = ((rowsResult?.results ?? []) as unknown as PostRow[]).map(toSummary);
    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async update(id: number, changes: PostChanges, base?: string): Promise<Post | null> {
    if (!(await this.get(id))) return null; // 없거나 휴지통이면 고치지 않는다

    const sets: string[] = [];
    const values: D1Value[] = [];
    for (const [field, column] of Object.entries(COLUMN_BY_FIELD)) {
      const value = changes[field as keyof typeof COLUMN_BY_FIELD];
      if (value !== undefined) {
        sets.push(`${column} = ?`);
        values.push(value);
      }
    }

    const fresh = freshWhen(id, base);
    const statements: D1PreparedStatement[] = [];
    // 태그 먼저: 글을 고치면 수정 시각이 바뀌어서 그 뒤의 비교가 맞지 않게 된다
    if (changes.tags !== undefined) statements.push(...this.#replaceTags("?", [id], changes.tags, fresh));
    if (sets.length > 0) {
      statements.push(
        this.#db
          .prepare(`UPDATE posts SET ${sets.join(", ")} WHERE id = ? AND deleted_at IS NULL AND ${fresh.sql}`)
          .bind(...values, id, ...fresh.values),
      );
    }
    const results = statements.length > 0 ? await this.#db.batch(statements) : [];
    if (base !== undefined && sets.length > 0 && results.at(-1)?.meta.changes === 0) return null;

    return this.get(id);
  }

  async unpublish(id: number, at: string): Promise<Post | null> {
    const result = await this.#db
      .prepare(
        `UPDATE posts SET status = 'draft', updated_at = ?
         WHERE id = ? AND deleted_at IS NULL AND status = 'published'
           AND NOT EXISTS (SELECT 1 FROM post_drafts d WHERE d.post_id = posts.id)`,
      )
      .bind(at, id)
      .run();
    return result.meta.changes > 0 ? this.get(id) : null;
  }

  async moveToTrash(id: number, at: string): Promise<boolean> {
    const result = await this.#db
      .prepare("UPDATE posts SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL")
      .bind(at, id)
      .run();
    return result.meta.changes > 0;
  }

  async restore(id: number, at: string): Promise<Post | null> {
    // (작업본이 있으면) 작업본 내용으로 덮기 + 휴지통에서 꺼내 초안으로를 한 트랜잭션으로
    const results = await this.#db.batch([
      ...this.#mergeDraft(id, "p.deleted_at IS NOT NULL"),
      this.#db
        .prepare("UPDATE posts SET status = 'draft', updated_at = ?, deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL")
        .bind(at, id),
    ]);
    return (results.at(-1)?.meta.changes ?? 0) > 0 ? this.get(id) : null;
  }

  async purge(id: number): Promise<boolean> {
    // 작업본·태그 연결은 ON DELETE CASCADE로 함께 지워진다
    const result = await this.#db
      .prepare("DELETE FROM posts WHERE id = ? AND deleted_at IS NOT NULL")
      .bind(id)
      .run();
    return result.meta.changes > 0;
  }

  async purgeAll(): Promise<number> {
    // 글마다 지우면 요청당 쿼리 한도(무료 50개)를 넘을 수 있어서 한 문장으로.
    // meta.changes에는 CASCADE로 지워진 행도 들어갈 수 있어서 RETURNING으로 글만 센다
    const { results } = await this.#db.prepare("DELETE FROM posts WHERE deleted_at IS NOT NULL RETURNING id").all<{ id: number }>();
    return results.length;
  }

  async getDraft(postId: number): Promise<PostDraft | null> {
    const row = await this.#db.prepare("SELECT * FROM post_drafts WHERE post_id = ?").bind(postId).first<DraftRow>();
    return row ? toDraft(row) : null;
  }

  async saveDraft(draft: PostDraft, base?: string): Promise<boolean> {
    const fresh = freshWhen(draft.postId, base);
    // 공개 글이고 휴지통이 아닐 때만 넣는다. 이미 작업본이 있으면 덮어쓴다.
    const result = await this.#db
      .prepare(
        `INSERT INTO post_drafts (post_id, title, body, summary, thumbnail, tags, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ? AND deleted_at IS NULL AND status = 'published') AND ${fresh.sql}
         ON CONFLICT (post_id) DO UPDATE SET
           title = excluded.title, body = excluded.body, summary = excluded.summary,
           thumbnail = excluded.thumbnail, tags = excluded.tags, updated_at = excluded.updated_at`,
      )
      .bind(
        draft.postId,
        draft.title,
        draft.body,
        draft.summary,
        draft.thumbnail,
        JSON.stringify(sortTagNames(draft.tags)),
        draft.updatedAt,
        draft.postId,
        ...fresh.values,
      )
      .run();
    return result.meta.changes > 0;
  }

  async deleteDraft(postId: number, base?: string): Promise<boolean> {
    const fresh = freshWhen(postId, base);
    const result = await this.#db.prepare(`DELETE FROM post_drafts WHERE post_id = ? AND ${fresh.sql}`).bind(postId, ...fresh.values).run();
    return result.meta.changes > 0;
  }

  async applyDraft(postId: number, at: string, base?: string): Promise<Post | null> {
    // 수정 시각 기록 + 작업본 내용으로 덮기를 한 트랜잭션으로. 작업본이 없거나 휴지통이면 첫 문장부터 아무것도 안 바뀐다
    const sameBase = base === undefined ? "1" : "d.updated_at = ?";
    const bases = base === undefined ? [] : [base];
    const [touched] = await this.#db.batch([
      this.#db
        .prepare(`UPDATE posts SET updated_at = ? WHERE id = ? AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM post_drafts d WHERE d.post_id = posts.id AND ${sameBase})`)
        .bind(at, postId, ...bases),
      ...this.#mergeDraft(postId, `p.deleted_at IS NULL AND ${sameBase}`, bases),
    ]);
    return (touched?.meta.changes ?? 0) > 0 ? this.get(postId) : null;
  }

  async counts(kinds?: readonly PostKind[]): Promise<PostCounts> {
    const where = kinds === undefined ? "" : " AND p.kind IN (SELECT value FROM json_each(?))";
    const statement = this.#db
      .prepare(
        `SELECT COUNT(*) AS all_posts,
                COALESCE(SUM(p.status = 'draft'), 0) AS draft,
                COALESCE(SUM(p.status = 'published'), 0) AS published,
                COALESCE(SUM(EXISTS (SELECT 1 FROM post_drafts d WHERE d.post_id = p.id)), 0) AS edited,
                COALESCE(SUM(p.kind = 'post'), 0) AS posts,
                COALESCE(SUM(p.kind = 'note'), 0) AS notes,
                COALESCE(SUM(p.kind = 'travel'), 0) AS travels,
                COALESCE(SUM(p.kind = 'daily'), 0) AS dailies
         FROM posts p WHERE p.deleted_at IS NULL${where}`,
      );
    const row = await (kinds === undefined ? statement : statement.bind(JSON.stringify(kinds)))
      .first<{ all_posts: number; draft: number; published: number; edited: number; posts: number; notes: number; travels: number; dailies: number }>();
    return {
      all: Number(row?.all_posts ?? 0), draft: Number(row?.draft ?? 0), published: Number(row?.published ?? 0), edited: Number(row?.edited ?? 0),
      posts: Number(row?.posts ?? 0), notes: Number(row?.notes ?? 0), travels: Number(row?.travels ?? 0), dailies: Number(row?.dailies ?? 0),
    };
  }

  async listPublished(): Promise<Post[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT ${POST_COLUMNS} FROM posts p
         WHERE p.status = 'published' AND p.deleted_at IS NULL
         ORDER BY p.published_at DESC, p.id DESC`,
      )
      .all<PostRow>();
    return results.map(toPost);
  }

  async listTags(): Promise<TagCount[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT t.name AS name, COUNT(*) AS count
         FROM tags t
         JOIN post_tags pt ON pt.tag_id = t.id
         JOIN posts p ON p.id = pt.post_id AND p.deleted_at IS NULL
         GROUP BY t.id ORDER BY t.name`,
      )
      .all<{ name: string; count: number }>();
    return results
      .map((row) => ({ name: row.name, count: Number(row.count) }))
      .sort((a, b) => compareTagNames(a.name, b.name));
  }

  async listTagParents(): Promise<TagInfo[]> {
    const { results } = await this.#db
      .prepare("SELECT t.name AS name, parent.name AS parent, t.side AS side FROM tags t LEFT JOIN tags parent ON parent.id = t.parent_id")
      .all<{ name: string; parent: string | null; side: Side }>();
    return results.map((row) => ({ name: row.name, parent: row.parent, side: row.side })).sort((a, b) => compareTagNames(a.name, b.name));
  }

  async setTagParent(name: string, parent: string | null, side: Side): Promise<boolean> {
    const names = JSON.stringify(parent === null ? [name] : [name, parent]);
    // up = 새 부모와 그 위 태그들. 이 태그가 거기 있으면 순환이라 바꾸지 않는다 (parent가 null이면 up이 비어서 늘 바뀜)
    const [, updated] = await this.#db.batch([
      this.#db.prepare("INSERT OR IGNORE INTO tags (name, side) SELECT value, ? FROM json_each(?)").bind(side, names),
      this.#db
        .prepare(
          `UPDATE tags SET parent_id = (SELECT id FROM tags WHERE name = ?)
           WHERE name = ? AND id NOT IN (
             WITH RECURSIVE up(id) AS (
               SELECT id FROM tags WHERE name = ?
               UNION
               SELECT t.parent_id FROM tags t JOIN up ON t.id = up.id WHERE t.parent_id IS NOT NULL
             )
             SELECT id FROM up
           )`,
        )
        .bind(parent, name, parent),
    ]);
    return (updated?.meta.changes ?? 0) > 0;
  }

  async setTagSide(name: string, side: Side): Promise<void> {
    await this.#db.prepare("UPDATE tags SET side = ? WHERE name = ?").bind(side, name).run();
  }

  async listUsedTagNames(): Promise<string[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT t.name AS name FROM tags t WHERE
           EXISTS (SELECT 1 FROM post_tags pt WHERE pt.tag_id = t.id)
           OR EXISTS (SELECT 1 FROM project_tags pj WHERE pj.tag_id = t.id)
           OR EXISTS (SELECT 1 FROM post_drafts d, json_each(d.tags) j WHERE j.value = t.name)`,
      )
      .all<{ name: string }>();
    return results.map((row) => row.name);
  }

  async ensureTags(names: readonly string[], side: Side): Promise<void> {
    if (names.length === 0) return;
    await this.#db.prepare("INSERT OR IGNORE INTO tags (name, side) SELECT value, ? FROM json_each(?)").bind(side, JSON.stringify([...names])).run();
  }

  async listTagUsage(): Promise<TagUsage[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT t.name AS name, pt.post_id AS post_id FROM post_tags pt
         JOIN tags t ON t.id = pt.tag_id
         JOIN posts p ON p.id = pt.post_id AND p.deleted_at IS NULL`,
      )
      .all<{ name: string; post_id: number }>();
    return results.map((row) => ({ name: row.name, postId: Number(row.post_id) }));
  }

  /**
   * 작업본 내용을 글에 덮고 작업본을 지우는 문장들 (batch 안에서만). 작업본이 없거나 글이 condition에 안 맞으면 아무것도 안 바뀐다.
   * 작업본을 미리 읽어 두지 않고 SQL 안에서 읽는다 → 그 사이 다른 창이 저장한 새 작업본을 옛 내용으로 덮고 지우는 일이 없게
   * @param condition 글(p)과 작업본(d)이 맞아야 하는 조건
   * @param values condition의 ? 에 넣을 값
   */
  #mergeDraft(postId: number, condition: string, values: D1Value[] = []): D1PreparedStatement[] {
    /** 조건에 맞는 글의 작업본 */
    const draft = `FROM post_drafts d JOIN posts p ON p.id = d.post_id WHERE d.post_id = ? AND ${condition}`;
    const from = [postId, ...values];
    const statement = (sql: string, ...bound: D1Value[]) => this.#db.prepare(sql).bind(...bound);
    return [
      statement(
        `UPDATE posts SET (title, body, summary, thumbnail) = (SELECT d.title, d.body, d.summary, d.thumbnail ${draft})
         WHERE id = ? AND EXISTS (SELECT 1 ${draft})`,
        ...from, postId, ...from,
      ),
      statement(`DELETE FROM post_tags WHERE post_id IN (SELECT d.post_id ${draft})`, ...from),
      statement(`INSERT OR IGNORE INTO tags (name) SELECT j.value FROM (SELECT d.tags AS tags ${draft}) t, json_each(t.tags) j`, ...from),
      statement(
        `INSERT INTO post_tags (post_id, tag_id)
         SELECT ?, id FROM tags WHERE name IN (SELECT j.value FROM (SELECT d.tags AS tags ${draft}) t, json_each(t.tags) j)`,
        postId, ...from,
      ),
      statement(`DELETE FROM post_drafts WHERE post_id IN (SELECT d.post_id ${draft})`, ...from),
    ];
  }

  /**
   * 글의 태그를 통째로 바꾸는 문장들: 연결 지우기 → 새 태그 이름 넣기(이미 있으면 그대로) → 연결 다시 넣기.
   * 태그 목록은 JSON 하나로 넘겨서(json_each) 태그 개수와 상관없이 ? 자리가 늘지 않게 한다.
   * @param postIdSql 글 id 자리에 쓸 SQL ("?" 또는 하위 쿼리)
   * @param postIdValues postIdSql의 ? 에 넣을 값
   * @param when 맞을 때만 바꿀 조건
   */
  #replaceTags(postIdSql: string, postIdValues: D1Value[], tags: readonly string[], when: Condition = ALWAYS): D1PreparedStatement[] {
    const tagsJson = JSON.stringify(sortTagNames(tags));
    return [
      this.#db.prepare(`DELETE FROM post_tags WHERE post_id = ${postIdSql} AND ${when.sql}`).bind(...postIdValues, ...when.values),
      this.#db.prepare(`INSERT OR IGNORE INTO tags (name) SELECT value FROM json_each(?) WHERE ${when.sql}`).bind(tagsJson, ...when.values),
      this.#db
        .prepare(
          `INSERT INTO post_tags (post_id, tag_id)
           SELECT ${postIdSql}, id FROM tags WHERE name IN (SELECT value FROM json_each(?)) AND ${when.sql}`,
        )
        .bind(...postIdValues, tagsJson, ...when.values),
    ];
  }
}

function parseTags(json: string | null | undefined): string[] {
  const parsed: unknown = JSON.parse(json ?? "[]");
  return Array.isArray(parsed) ? sortTagNames(parsed.filter((tag): tag is string => typeof tag === "string")) : [];
}

/** 글·요약에 공통으로 들어가는 칸 */
function baseFields(row: PostRow): Omit<Post, "body"> {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    thumbnail: row.thumbnail,
    status: row.status,
    kind: row.kind ?? "post",
    tags: parseTags(row.tags),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    deletedAt: row.deleted_at,
  };
}

function toSummary(row: PostRow): PostSummary {
  return { ...baseFields(row), hasDraft: row.has_draft === 1 };
}

function toPost(row: PostRow): Post {
  return { ...baseFields(row), body: row.body ?? "" };
}

function toDraft(row: DraftRow): PostDraft {
  return {
    postId: row.post_id,
    title: row.title,
    body: row.body,
    summary: row.summary,
    thumbnail: row.thumbnail,
    tags: parseTags(row.tags),
    updatedAt: row.updated_at,
  };
}

/** SQL 조건과 그 ? 에 넣을 값 */
interface Condition {
  sql: string;
  values: D1Value[];
}
const ALWAYS: Condition = { sql: "1", values: [] };

/** 화면이 연 내용(base = 수정 시각)이 지금 것과 같을 때 (설계 33). 작업본이 있으면 작업본, 없으면 글의 시각과 비교 */
function freshWhen(postId: number, base: string | undefined): Condition {
  if (base === undefined) return ALWAYS;
  return {
    sql: "COALESCE((SELECT updated_at FROM post_drafts WHERE post_id = ?), (SELECT updated_at FROM posts WHERE id = ?)) = ?",
    values: [postId, postId, base],
  };
}
