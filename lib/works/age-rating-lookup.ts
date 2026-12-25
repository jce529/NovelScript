import type { SupabaseClient } from '@supabase/supabase-js';

/** 검색·작가 페이지 RPC(0058·0055)는 등급을 돌려주지 않는다. 함수를 다시 정의하지 않고 id로 따로 읽어 붙인다.
 * 등급은 보조 정보라 조회에 실패하면 표시만 빠지고 목록은 그대로 나온다. */
export async function withAgeRatings<T extends { id: string }>(
  supabase: SupabaseClient, items: T[],
): Promise<(T & { ageRating?: string | null })[]> {
  if (items.length === 0) return items;
  try {
    const { data, error } = await supabase.from('works').select('id, age_rating').in('id', items.map((item) => item.id));
    if (error || !data) return items;
    const byId = new Map((data as { id: string; age_rating: string | null }[]).map((row) => [row.id, row.age_rating]));
    return items.map((item) => ({ ...item, ageRating: byId.get(item.id) ?? null }));
  } catch {
    return items;
  }
}
