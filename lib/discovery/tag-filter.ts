import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 고른 태그가 모두 달린 작품만 남기는 조회 조각.
 * 태그마다 work_tags를 다른 이름으로 한 번씩 inner join한다. work_tags의 읽기 정책(0058)이 함께 걸려
 * 비공개·블라인드·삭제 작품은 태그로도 걸리지 않는다.
 */
export function tagEmbeds(tags: readonly string[]): string {
  return tags.map((_, index) => `, tag${index}:work_tags!inner(tag)`).join('');
}

/** `prefix`는 works를 붙여 읽을 때의 경로(`works.`). */
export function applyTagFilters<Q extends { eq(column: string, value: string): Q }>(
  query: Q,
  tags: readonly string[],
  prefix = '',
): Q {
  return tags.reduce((current, tag, index) => current.eq(`${prefix}tag${index}.tag`, tag), query);
}

export const POPULAR_TAG_LIMIT = 15;

/** 공개 작품에 많이 달린 태그. 고르기를 돕는 목록이라 실패하면 비워 두고 화면은 그대로 보여 준다. */
export async function listPopularTags(supabase: SupabaseClient, limit = POPULAR_TAG_LIMIT): Promise<string[]> {
  try {
    const { data, error } = await supabase.rpc('list_popular_public_tags', { p_limit: limit });
    if (error || !Array.isArray(data)) return [];
    return (data as { tag?: unknown }[]).map((row) => row.tag).filter((tag): tag is string => typeof tag === 'string');
  } catch {
    return [];
  }
}
