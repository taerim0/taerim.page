import type { Series } from "../series/series.ts";
import { SOURCE_LOCALE } from "./i18n.ts";
import type { Locale } from "./i18n.ts";
import type { PostCardData } from "./templates.ts";

/**
 * 글 페이지의 시리즈 (설계 32). 어떤 글이 몇 번째이고 앞뒤가 무엇인지 정한다. 모양은 templates.ts
 */

/** 글 하나가 들어 있는 시리즈: 공개된 글 번호만, 순서대로 */
export interface PostSeries {
  series: Series;
  postIds: readonly number[];
}

/** 글 페이지에 보일 시리즈 */
export interface SeriesView {
  title: string;
  /** 그 언어 이름이 없어서 한국어로 보이면 "ko" */
  titleLang: Locale | null;
  /** 공개된 글·노트, 순서대로 */
  posts: PostCardData[];
  /** 지금 글의 자리 (0부터) */
  index: number;
}

/** 이전·다음 글 번호 */
export interface NeighborIds {
  prev?: number;
  next?: number;
}

/** 글 번호 → 시리즈. 초안 등 안 나가는 글은 빼고, 나가는 글이 하나뿐인 시리즈는 없는 것으로 */
export function seriesByPost(list: readonly Series[], shown: ReadonlySet<number>): Map<number, PostSeries> {
  const map = new Map<number, PostSeries>();
  for (const series of list) {
    const postIds = series.posts.map((post) => post.id).filter((id) => shown.has(id));
    if (postIds.length < 2) continue;
    for (const id of postIds) map.set(id, { series, postIds });
  }
  return map;
}

/**
 * 시리즈 안에서는 시리즈 순서로. 첫 편의 이전·마지막 편의 다음은 시각 순서 그대로라 막다른 길이 되지 않음
 * (그 글이 같은 시리즈면 비움 → 방금 읽은 글로 되돌아가지 않게)
 */
export function seriesNeighbors(id: number, { postIds }: PostSeries, byTime: NeighborIds): NeighborIds {
  const index = postIds.indexOf(id);
  const outside = (other: number | undefined) => (other !== undefined && postIds.includes(other) ? undefined : other);
  return { prev: postIds[index - 1] ?? outside(byTime.prev), next: postIds[index + 1] ?? outside(byTime.next) };
}

/** 그 언어 페이지에 보일 모양으로 */
export function seriesView(locale: Locale, id: number, { series, postIds }: PostSeries, cards: ReadonlyMap<number, PostCardData>): SeriesView {
  const korean = locale !== SOURCE_LOCALE && series.titleEn === null;
  return {
    title: locale === SOURCE_LOCALE ? series.title : (series.titleEn ?? series.title),
    titleLang: korean ? SOURCE_LOCALE : null,
    posts: postIds.map((postId) => cards.get(postId)!),
    index: postIds.indexOf(id),
  };
}
