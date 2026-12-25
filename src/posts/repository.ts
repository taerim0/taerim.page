import { DEFAULT_PAGE_SIZE } from "./types.ts";
import type {
  NewPostData,
  Page,
  Post,
  PostChanges,
  PostDraft,
  PostCounts,
  PostKind,
  PostListFilter,
  PostSummary,
  TagCount,
  Side,
  TagInfo,
  TagUsage,
} from "./types.ts";

/** get() 옵션 */
export interface GetOptions {
  /** true면 휴지통에 있는 글도 돌려준다. 기본 false */
  includeTrashed?: boolean;
}

/** 한 페이지에 꺼낼 수 있는 최대 글 수. 너무 큰 값을 막는다. */
export const MAX_PAGE_SIZE = 100;

/** 페이지 번호 보정: 1보다 작거나 정수가 아니면 1 (모든 저장소 구현이 같은 규칙을 쓴다) */
export function normalizePage(page: number | undefined): number {
  return page !== undefined && Number.isInteger(page) && page >= 1 ? page : 1;
}

/** 페이지 크기 보정: 생략·숫자가 아니면 기본값(10), 그 밖에는 1 ~ MAX_PAGE_SIZE 범위로 */
export function normalizePageSize(pageSize: number | undefined): number {
  if (pageSize === undefined || !Number.isFinite(pageSize)) return DEFAULT_PAGE_SIZE;
  return Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(pageSize)));
}

/**
 * 글 저장소. 저장하고 꺼내는 것만 한다.
 *
 * - 규칙 판단(검증, 상태 전환, 공개 글이면 작업본에 저장 등)은 서비스가 한다.
 * - 시각은 호출하는 쪽이 넣어 준다. 저장소는 시계를 갖지 않는다.
 * - 태그는 이미 정리된(앞뒤 공백 없음, 중복 없음) 이름 목록이라고 가정한다.
 * - 태그는 넣은 순서와 상관없이 **항상 이름순**으로 돌려준다 (compareTagNames 순서 = D1 기본 정렬).
 * - 휴지통에 있는 글은 고칠 수 없다. 먼저 restore() 해야 한다.
 * - base (설계 33): 화면이 연 내용의 수정 시각 (작업본이 있으면 작업본 것, 없으면 글 것). 넣으면 지금 것과 같을 때만 바뀌고,
 *   비교와 저장은 **한 번에** 한다. 다르면 "없음"과 같은 값(null·false)을 돌려주고 아무것도 안 바뀐다. 안 넣으면 비교하지 않는다
 *
 * 목록 정렬 (최신이 앞, 시각이 같으면 id가 큰 글이 앞):
 * - 휴지통 목록: 휴지통에 넣은 시각(deletedAt)
 * - status: "published": 공개한 시각(publishedAt)
 * - 그 밖: 마지막으로 고친 시각(updatedAt)
 *
 * 페이지:
 * - page는 1부터. 1보다 작거나 정수가 아니면 1로 본다.
 * - pageSize는 1~MAX_PAGE_SIZE 범위로 맞춘다. 생략하면 10.
 * - 마지막 페이지를 넘으면 items가 빈 목록이다.
 */
export interface PostRepository {
  /** 새 글을 저장하고 순번 id를 붙여 돌려준다. 삭제된 번호는 다시 쓰지 않는다. */
  create(data: NewPostData): Promise<Post>;

  /** 글 하나. 없으면(또는 휴지통에 있고 includeTrashed가 아니면) null */
  get(id: number, options?: GetOptions): Promise<Post | null>;

  /** 여러 글을 한 번에 (본문 포함), id 순. 없거나 휴지통에 있는 것은 빠진다 */
  getMany(ids: readonly number[]): Promise<Post[]>;

  /** 조건에 맞는 글 요약 목록을 페이지로 끊어서 돌려준다. */
  list(filter?: PostListFilter): Promise<Page<PostSummary>>;
  /** 상태별 글 수 (휴지통 제외). kinds가 있으면 그 종류들만 (설계 28) */
  counts(kinds?: readonly PostKind[]): Promise<PostCounts>;

  /** 글을 고친다. 넣은 값만 바뀐다. 없거나 휴지통에 있으면 null */
  update(id: number, changes: PostChanges, base?: string): Promise<Post | null>;

  /**
   * 공개 글을 초안으로. 작업본이 없는지 확인과 상태 바꾸기를 **한 번에** 한다 (그 사이에 작업본이 저장되지 않게).
   * @returns 바뀐 글. 없거나 휴지통에 있거나 공개 글이 아니거나 작업본이 있으면 null
   */
  unpublish(id: number, at: string): Promise<Post | null>;

  /** 휴지통에 넣는다. 옮겼으면 true, 없거나 이미 휴지통이면 false */
  moveToTrash(id: number, at: string): Promise<boolean>;

  /**
   * 휴지통에서 **초안으로** 되살린다. (공개였던 글이 다음 배포에 다시 나가지 않게)
   * - 작업본이 있으면 그 내용(제목·본문·소개·대표 이미지·태그)을 글에 덮어쓰고 작업본을 지운다 (가장 최근 내용을 남김)
   * - 상태는 초안, updatedAt은 at. 공개 시각(publishedAt)은 그대로 둔다 (다시 공개하면 처음 시각 유지)
   * - 한 번에 처리한다: 중간에 실패하면 글과 작업본 모두 그대로 남는다.
   * @returns 되살린 글. 없거나 휴지통에 없으면 null
   */
  restore(id: number, at: string): Promise<Post | null>;

  /**
   * 완전히 지운다. 작업본과 태그 연결도 함께 지운다.
   * 휴지통에 있는 글만 지울 수 있다. 지웠으면 true, 아니면 false
   */
  purge(id: number): Promise<boolean>;

  /** 휴지통에 있는 글을 모두 완전히 지운다(휴지통 비우기). 딸린 것도 purge와 같이 지운다. 지운 글 수를 돌려준다 */
  purgeAll(): Promise<number>;

  /** 작업본. 없으면 null */
  getDraft(postId: number): Promise<PostDraft | null>;

  /** 작업본을 저장한다(있으면 덮어쓴다). 공개 글만 작업본을 가진다: 글이 없거나 휴지통에 있거나 초안이면 false */
  saveDraft(draft: PostDraft, base?: string): Promise<boolean>;

  /** 작업본을 버린다. 버렸으면 true, 없었으면 false */
  deleteDraft(postId: number, base?: string): Promise<boolean>;

  /**
   * 작업본 내용(제목·본문·소개·대표 이미지·태그)을 글에 덮어쓰고 작업본을 지운다.
   * 한 번에 처리한다: 중간에 실패하면 글과 작업본 모두 그대로 남는다.
   * @param at 글의 updatedAt으로 기록할 시각
   * @returns 바뀐 글. 작업본이 없거나 글이 휴지통에 있으면 null
   */
  applyDraft(postId: number, at: string, base?: string): Promise<Post | null>;

  /**
   * 공개 사이트 빌드용: 공개 글 **전부를 본문까지** 한 번에. 휴지통 글은 빼고, 작업본이 아닌 공개본 내용.
   * 순서는 공개 목록과 같다 (공개한 시각 최신 순, 같으면 id가 큰 글이 앞)
   */
  listPublished(): Promise<Post[]>;

  /** 태그별 글 개수. 휴지통 글은 세지 않고, 개수가 0인 태그는 빼고, 이름순 */
  listTags(): Promise<TagCount[]>;

  /** 모든 태그(안 쓰이는 것 포함)와 그 부모·쪽, 이름순 (설계 14·27) */
  listTagParents(): Promise<TagInfo[]>;

  /**
   * 태그의 부모를 정한다. null이면 맨 위로. 없는 태그는 side 쪽으로 새로 만든다.
   * 쪽 검사는 부르는 쪽(서비스)이 한다. 순환 확인은 저장과 **한 번에** 한다 (동시에 서로를 부모로 정해도 하나만 되게)
   * @returns 정했으면 true, 순환이 생겨서 안 바꿨으면 false
   */
  setTagParent(name: string, parent: string | null, side: Side): Promise<boolean>;

  /**
   * 없는 태그를 side 쪽으로 만들어 둔다 (있는 태그는 그대로, 설계 27).
   * 글을 저장하기 전에 서비스가 불러서, 저장할 때 새로 생기는 태그가 글의 쪽을 갖게 한다
   */
  ensureTags(names: readonly string[], side: Side): Promise<void>;

  /** 태그의 쪽을 바꾼다 (설계 28). 조건 검사는 서비스가 한다 */
  setTagSide(name: string, side: Side): Promise<void>;

  /**
   * 어디에든 쓰인 태그 이름들 (설계 28): 글 연결(휴지통 글 포함) + 작업본의 태그 + 프로젝트 연결.
   * 쪽 옮기기를 막을 때 쓴다
   */
  listUsedTagNames(): Promise<string[]>;

  /** 태그-글 연결 전부 (휴지통 글 제외). 하위 태그까지 합친 글 수 계산용 */
  listTagUsage(): Promise<TagUsage[]>;
}
