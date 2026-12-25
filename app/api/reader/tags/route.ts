import { isSearchableTerm, normalizeSearchTerm } from '@/lib/search/normalize';
import { searchTags } from '@/lib/search/queries';
import { createClient } from '@/lib/supabase/server';

/** 장르·태그 고르기의 태그 검색. 공개 작품에 달린 태그 이름만 돌려주고, 검색 기록에는 남기지 않는다. */
export const FILTER_TAG_SEARCH_LIMIT = 15;

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function GET(request: Request): Promise<Response> {
  const query = normalizeSearchTerm(new URL(request.url).searchParams.get('q'));
  if (!isSearchableTerm(query)) return Response.json({ tags: [] }, { headers: NO_STORE });
  const result = await searchTags(await createClient(), query, FILTER_TAG_SEARCH_LIMIT);
  if (!result.ok) return Response.json({ tags: [] }, { status: 502, headers: NO_STORE });
  return Response.json({ tags: result.tags.map((hit) => hit.tag) }, { headers: NO_STORE });
}
