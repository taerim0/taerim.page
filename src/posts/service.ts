import { ConflictError, NotFoundError, StaleError, ValidationError } from "../shared/errors.ts";
import type { PostRepository } from "./repository.ts";
import { TagTree } from "./tag-tree.ts";
import { isLifeKind, KIND_LABELS, KINDS_OF_SIDE, sideOfKind, SIDE_LABELS, TAG_SIDES } from "./types.ts";
import type { Page, Post, PostDraft, PostKind, PostListFilter, PostSummary, Side, SideCounts, TagNode } from "./types.ts";
import { isAllowedTag, normalizeTag, TAG_CHARS_MESSAGE, validateKind, validatePostInput, validatePostPatch } from "./validation.ts";

/** 서비스 설정 */
export interface PostServiceOptions {
  /** 지금 시각. 테스트에서 시각을 고정할 때 바꿔 끼운다. 기본: 실제 시계 */
  now?: () => Date;
  /** 글이 시리즈에 들어 있는지 (설계 32). 들어 있으면 여행·일상으로 못 바꿈. 없으면 확인 안 함 */
  inSeries?: (id: number) => Promise<boolean>;
}

/** 편집 화면에 필요한 것: 글과, 있으면 작업본 */
export interface PostForEdit {
  post: Post;
  draft: PostDraft | null;
}

/** 저장 결과. 초안이면 글이 바로 바뀌고, 공개 글이면 작업본에 저장된다. */
export type SaveResult =
  | { savedTo: "post"; post: Post }
  | { savedTo: "draft"; draft: PostDraft };

/**
 * 글 기능. 관리자 화면·API가 부르는 "할 일" 단위.
 * 입력을 정리·검증하고, 상태에 맞는지 판단하고, 시각을 기록한 뒤 저장소에 맡긴다.
 *
 * 실패하면 오류를 던진다:
 * - ValidationError: 입력 오류 / NotFoundError: 없음 / ConflictError: 지금 상태에서 불가
 * - StaleError: 화면이 연 뒤에 다른 곳에서 먼저 저장됨 (설계 33). base(화면이 연 내용의 수정 시각)를 넣은 동작만
 */
export class PostService {
  readonly #repo: PostRepository;
  readonly #now: () => Date;
  readonly #inSeries: (id: number) => Promise<boolean>;

  constructor(repo: PostRepository, options: PostServiceOptions = {}) {
    this.#repo = repo;
    this.#now = options.now ?? (() => new Date());
    this.#inSeries = options.inSeries ?? (async () => false);
  }

  // ── 조회 ─────────────────────────────────────────────

  /** 글 하나. 없거나 휴지통이면 NotFoundError */
  async get(id: number): Promise<Post> {
    return this.#requirePost(id);
  }

  /** 편집 화면용: 글 + 작업본 */
  async getForEdit(id: number): Promise<PostForEdit> {
    const post = await this.#requirePost(id);
    const draft = await this.#repo.getDraft(id);
    return { post, draft };
  }

  /**
   * 글 목록 (기본 10개씩). 설계 14:
   * - 태그로 거르면 그 태그의 하위 태그가 붙은 글도 (상위 태그가 같이 붙은 것으로 보므로)
   * - 글마다 태그에 상위 태그를 붙여서 (트리 순)
   */
  async list(filter: PostListFilter = {}): Promise<Page<PostSummary>> {
    const tree = await this.#tree();
    const tagGroups = filter.tagGroups ?? filter.tags?.map((tag) => [tag, ...tree.descendantsOf(tag)]);
    const page = await this.#repo.list({ ...filter, tags: undefined, tagGroups });
    return { ...page, items: page.items.map((item) => ({ ...item, tags: tree.withAncestors(item.tags) })) };
  }

  /**
   * 상태별 글 수 (관리자 글 목록 위, 설계 16-11). side가 있으면 그 쪽 종류 안의 수 (설계 28),
   * 탭 숫자용 tech·life 합계는 항상 같이
   */
  async counts(side?: Side): Promise<SideCounts> {
    const all = await this.#repo.counts();
    const scoped = side === undefined ? all : await this.#repo.counts(KINDS_OF_SIDE[side]);
    return { ...scoped, tech: all.posts + all.notes, life: all.travels + all.dailies };
  }

  /** 모든 태그와 부모·글 수 (트리 순, 안 쓰이는 태그 포함 — 화면이 total로 거름) */
  async listTags(): Promise<TagNode[]> {
    const [parents, usage, used] = await Promise.all([this.#repo.listTagParents(), this.#repo.listTagUsage(), this.#repo.listUsedTagNames()]);
    const tree = new TagTree(parents);
    const usedSet = new Set(used);
    const sides = new Map(parents.map((tag) => [tag.name, tag.side]));
    const postsByTag = new Map<string, Set<number>>();
    for (const { name, postId } of usage) {
      const set = postsByTag.get(name) ?? new Set<number>();
      set.add(postId);
      postsByTag.set(name, set);
    }
    return tree.names().map((name) => {
      const total = new Set<number>();
      for (const tag of [name, ...tree.descendantsOf(name)]) for (const id of postsByTag.get(tag) ?? []) total.add(id);
      const parent = tree.parentOf(name);
      const movable = !usedSet.has(name) && parent === null && tree.descendantsOf(name).length === 0;
      return { name, parent, side: sides.get(name) ?? "tech", movable, count: postsByTag.get(name)?.size ?? 0, total: total.size };
    });
  }

  /**
   * 태그의 부모를 정한다 (설계 14). 블로그 전체에 적용. 없는 태그는 새로 만든다.
   * 이름은 글의 태그와 같은 규칙으로 정리·검사, 자기 자신·자기 하위를 부모로 하면 ConflictError
   * @returns 바뀐 뒤의 전체 태그 목록
   */
  async setTagParent(rawName: string, rawParent: string | null, newSide?: Side): Promise<TagNode[]> {
    const name = normalizeTag(rawName);
    const parent = rawParent === null ? null : normalizeTag(rawParent);
    for (const tag of [name, parent]) {
      if (tag === null) continue;
      if (tag === "" || !isAllowedTag(tag)) throw new ValidationError([{ field: "tags", message: `${TAG_CHARS_MESSAGE}: ${tag}` }]);
    }
    const tags = await this.#repo.listTagParents();
    const cycle = () => new ConflictError(`#${parent}은(는) #${name}의 하위 태그라서 상위로 둘 수 없어요`);
    if (parent !== null && new TagTree(tags).wouldCycle(name, parent)) throw cycle();
    // 부모와 자식은 같은 쪽 (설계 27). 새로 생기는 태그는 있는 쪽을 따라감, 둘 다 없으면 newSide(편집 중인 글의 쪽, 설계 28) 또는 Tech
    const sides = new Map(tags.map((tag) => [tag.name, tag.side]));
    const nameSide = sides.get(name);
    const parentSide = parent === null ? undefined : sides.get(parent);
    if (parent !== null && nameSide !== undefined && parentSide !== undefined && nameSide !== parentSide) {
      throw new ConflictError(`#${name}은(는) ${SIDE_LABELS[nameSide]} 태그, #${parent}은(는) ${SIDE_LABELS[parentSide]} 태그라서 위아래로 둘 수 없어요`);
    }
    // 위에서 확인한 뒤 다른 요청이 트리를 바꿨을 수 있어서 저장소가 저장할 때 한 번 더 본다
    if (!(await this.#repo.setTagParent(name, parent, nameSide ?? parentSide ?? newSide ?? "tech"))) throw cycle();
    return this.listTags();
  }

  /**
   * 태그의 쪽 옮기기 (설계 28-3): 어디에도 안 쓰였고 부모·자식이 없는 태그만. 아니면 ConflictError
   * @returns 바뀐 뒤의 전체 태그 목록
   */
  async setTagSide(rawName: string, rawSide: unknown): Promise<TagNode[]> {
    if (!(TAG_SIDES as readonly unknown[]).includes(rawSide)) throw new ValidationError([{ field: "tags", message: "쪽은 tech 또는 life예요" }]);
    const side = rawSide as Side;
    const name = normalizeTag(rawName);
    const tag = (await this.listTags()).find((node) => node.name === name);
    if (!tag) throw new NotFoundError(`#${name} 태그가 없어요`);
    if (tag.side === side) return this.listTags();
    if (!tag.movable) throw new ConflictError("글·프로젝트에 쓰였거나 부모·자식이 있는 태그는 옮길 수 없어요");
    await this.#repo.setTagSide(name, side);
    return this.listTags();
  }

  /**
   * 태그가 모두 side 쪽인지 확인 (설계 27). 없는 태그는 그 쪽으로 새로 생길 것이므로 통과.
   * 다른 쪽 태그가 있으면 ValidationError. 프로젝트 저장도 이걸로 확인한다 (프로젝트는 Tech)
   * @param target 오류 문구에 쓸 이름 ("여행", "프로젝트" …)
   */
  async assertTagsOnSide(tags: readonly string[], side: Side, target: string): Promise<void> {
    if (tags.length === 0) return;
    const sides = new Map((await this.#repo.listTagParents()).map((tag) => [tag.name, tag.side]));
    const wrong = tags.filter((tag) => (sides.get(tag) ?? side) !== side);
    if (wrong.length === 0) return;
    const list = wrong.map((tag) => `#${tag}`).join(", ");
    throw new ValidationError([{ field: "tags", message: `${list}은(는) ${SIDE_LABELS[side === "tech" ? "life" : "tech"]} 태그라서 ${target}에 붙일 수 없어요` }]);
  }

  /** 글에 붙일 태그 확인 + 없는 태그를 글의 쪽으로 만들어 둠 */
  async #prepareTags(tags: readonly string[], kind: PostKind): Promise<void> {
    const side = sideOfKind(kind);
    await this.assertTagsOnSide(tags, side, KIND_LABELS[kind]);
    await this.#repo.ensureTags(tags, side);
  }

  async #tree(): Promise<TagTree> {
    return new TagTree(await this.#repo.listTagParents());
  }

  // ── 쓰기 ─────────────────────────────────────────────

  /** 새 글. 항상 초안으로 시작한다. */
  async create(raw: unknown): Promise<Post> {
    const input = validatePostInput(raw);
    await this.#prepareTags(input.tags, input.kind);
    const at = this.#timestamp();
    return this.#repo.create({
      ...input,
      status: "draft",
      createdAt: at,
      updatedAt: at,
      publishedAt: null,
    });
  }

  /**
   * 저장. **보낸 칸만** 바뀐다. (안 보낸 칸은 그대로, 빈 값을 보내면 비움)
   * 초안이면 글을 바로 고치고, 공개 글이면 작업본에 임시저장한다.
   * 공개 글은 작업본이 있으면 작업본 위에, 없으면 공개본 내용 위에 고친 칸을 덮는다.
   * (공개본은 수정본 반영 전까지 그대로)
   */
  async save(id: number, raw: unknown, base?: string): Promise<SaveResult> {
    const patch = validatePostPatch(raw);
    const post = await this.#requirePost(id);
    await this.#requireFresh(id, base);
    if (patch.tags !== undefined) await this.#prepareTags(patch.tags, post.kind ?? "post");
    const at = this.#timestamp();

    if (post.status === "published") {
      // 작업본이 없으면 글을 다시 읽는다: 위에서 읽은 뒤 다른 창이 작업본을 반영했으면 post가 옛 내용이라
      const current = (await this.#repo.getDraft(id)) ?? (await this.#requirePost(id));
      const draft: PostDraft = {
        postId: id,
        title: current.title,
        body: current.body,
        summary: current.summary,
        thumbnail: current.thumbnail,
        tags: current.tags,
        ...patch,
        updatedAt: at,
      };
      if (await this.#repo.saveDraft(draft, base)) return { savedTo: "draft", draft };
      await this.#requireFresh(id, base);
      // 저장하는 사이에 비공개(초안)로 바뀜 → 아래에서 글에 바로 저장. 휴지통으로 갔으면 update가 null
    }
    return { savedTo: "post", post: await this.#updateOrThrow(id, { ...patch, updatedAt: at }, base) };
  }

  /**
   * 종류 바꾸기 (설계 17·27): 글 · 노트 · 여행. 작업본을 거치지 않고 바로 바뀐다 (공개 사이트는 다음 배포에,
   * 옛 주소는 빌드가 _redirects로 옮김). 수정 시각은 그대로 (내용이 바뀐 게 아니므로)
   * 쪽이 바뀌는 바꾸기(글·노트 ↔ 여행)는 글이나 작업본에 태그가 있으면 ConflictError — 태그를 말없이 옮기거나 떼지 않음
   * 시리즈에 든 글을 여행·일상으로 바꾸는 것도 마찬가지 (설계 32: 시리즈에는 글과 노트만)
   */
  async setKind(id: number, raw: unknown): Promise<Post> {
    const kind = validateKind(raw);
    const post = await this.#requirePost(id);
    const from = post.kind ?? "post";
    if (from === kind) return post;
    if (sideOfKind(from) !== sideOfKind(kind)) {
      const draft = await this.#repo.getDraft(id);
      if (post.tags.length > 0 || (draft?.tags.length ?? 0) > 0) {
        throw new ConflictError(`태그를 먼저 떼 주세요 — ${SIDE_LABELS[sideOfKind(from)]} 태그는 ${KIND_LABELS[kind]}에 붙일 수 없어요`);
      }
    }
    if (isLifeKind(kind) && (await this.#inSeries(id))) throw new ConflictError(`먼저 시리즈에서 빼 주세요 — ${KIND_LABELS[kind]}은(는) 시리즈에 넣을 수 없어요`);
    return this.#updateOrThrow(id, { kind });
  }

  /** 공개. 처음 공개하면 공개 시각을 기록하고, 다시 공개하면 처음 시각을 유지한다. */
  async publish(id: number, base?: string): Promise<Post> {
    const post = await this.#requirePost(id);
    await this.#requireFresh(id, base);
    if (post.status === "published") throw new ConflictError("이미 공개된 글이에요");
    const at = this.#timestamp();
    return this.#updateOrThrow(id, {
      status: "published",
      publishedAt: post.publishedAt ?? at,
      updatedAt: at,
    }, base);
  }

  /** 비공개(초안으로 되돌리기). 수정 중인 작업본이 있으면 막는다. */
  async unpublish(id: number): Promise<Post> {
    const post = await this.#requirePost(id);
    if (post.status !== "published") throw new ConflictError("공개된 글이 아니에요");
    const updated = await this.#repo.unpublish(id, this.#timestamp());
    if (updated) return updated;
    await this.#requirePost(id); // 그 사이에 휴지통으로 갔으면 NotFoundError
    throw new ConflictError("수정 중인 작업본이 있어요. 먼저 반영하거나 버려 주세요");
  }

  /** 수정본 반영: 작업본을 공개본에 덮어쓴다. */
  async applyEdits(id: number, base?: string): Promise<Post> {
    await this.#requirePost(id);
    const applied = await this.#repo.applyDraft(id, this.#timestamp(), base);
    if (applied) return applied;
    await this.#requireFresh(id, base);
    throw new NotFoundError("반영할 작업본이 없어요");
  }

  /** 수정본 버리기 */
  async discardEdits(id: number, base?: string): Promise<void> {
    await this.#requirePost(id);
    if (await this.#repo.deleteDraft(id, base)) return;
    await this.#requireFresh(id, base);
    throw new NotFoundError("버릴 작업본이 없어요");
  }

  // ── 휴지통 ───────────────────────────────────────────

  /** 휴지통에 넣기. 작업본은 그대로 보관된다. */
  async trash(id: number): Promise<void> {
    await this.#requirePost(id);
    if (!(await this.#repo.moveToTrash(id, this.#timestamp()))) throw notFound();
  }

  /**
   * 휴지통에서 되살리기. 공개였던 글도 **초안으로** 돌아간다 (다음 배포에 저절로 다시 나가지 않게).
   * 작업본이 있으면 그 내용으로 되살린다. 공개 시각은 그대로라 다시 공개하면 처음 시각을 유지한다.
   */
  async restore(id: number): Promise<Post> {
    await this.#requireTrashed(id);
    const restored = await this.#repo.restore(id, this.#timestamp());
    if (!restored) throw notFound();
    return restored;
  }

  /** 완전 삭제. 휴지통에 있는 글만 지울 수 있다. */
  async purge(id: number): Promise<void> {
    await this.#requireTrashed(id);
    if (!(await this.#repo.purge(id))) throw notFound();
  }

  /** 휴지통 비우기. 지운 글 수를 돌려준다. */
  async emptyTrash(): Promise<number> {
    return this.#repo.purgeAll();
  }

  // ── 내부 도우미 ──────────────────────────────────────

  #timestamp(): string {
    return this.#now().toISOString();
  }

  /** 휴지통이 아닌 글. 없으면 NotFoundError */
  async #requirePost(id: number): Promise<Post> {
    const post = isValidId(id) ? await this.#repo.get(id) : null;
    if (!post) throw notFound();
    return post;
  }

  /** 휴지통에 있는 글. 없으면 NotFoundError, 휴지통이 아니면 ConflictError */
  async #requireTrashed(id: number): Promise<Post> {
    const post = isValidId(id) ? await this.#repo.get(id, { includeTrashed: true }) : null;
    if (!post) throw notFound();
    if (post.deletedAt === null) throw new ConflictError("휴지통에 있는 글이 아니에요");
    return post;
  }

  /** 화면이 연 내용이 지금 것과 같은지. 다르면 StaleError. 저장은 저장소가 한 번 더 비교한다 (이 확인 뒤에 끼어들 수 있어서) */
  async #requireFresh(id: number, base: string | undefined): Promise<void> {
    if (base === undefined) return;
    const post = await this.#requirePost(id);
    const current = (await this.#repo.getDraft(id)) ?? post;
    if (current.updatedAt !== base) throw new StaleError("다른 곳에서 먼저 저장했어요. 확인한 뒤 다시 눌러 주세요");
  }

  async #updateOrThrow(id: number, changes: Parameters<PostRepository["update"]>[1], base?: string): Promise<Post> {
    const updated = await this.#repo.update(id, changes, base);
    if (updated) return updated;
    await this.#requireFresh(id, base);
    throw notFound();
  }
}

/** id는 1 이상의 정수만 */
function isValidId(id: number): boolean {
  return Number.isInteger(id) && id >= 1;
}

function notFound(): NotFoundError {
  return new NotFoundError("글을 찾을 수 없어요");
}
