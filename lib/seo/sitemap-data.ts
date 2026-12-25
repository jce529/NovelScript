import type { MetadataRoute } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';

/** PostgREST가 한 번에 돌려주는 최대 행 수. */
export const SITEMAP_PAGE_SIZE = 1000;
/** 사이트맵 파일 하나의 규격 상한은 주소 50,000개다. 작가 수는 작품 수를 넘지 않으므로 합계가 상한 아래에 머문다. */
export const SITEMAP_MAX_WORKS = 7_000;
export const SITEMAP_MAX_CHAPTERS = 35_000;
const AUTHOR_BATCH_SIZE = 100;

export const SITEMAP_STATIC_PATHS = [
  '/', '/ranking', '/series/free', '/series/paid', '/support', '/terms', '/privacy', '/youth',
] as const;

interface WorkRow { id: string; owner_id: string; updated_at: string }
interface ChapterRow { id: string; work_id: string; published_at: string | null }

/** id 순서로 이어 읽는다. 뒤쪽을 읽어도 느려지지 않고, 도중에 행이 늘어도 겹치거나 빠지지 않는다. */
async function readAll<T extends { id: string }>(
  label: string, max: number, readPage: (afterId: string | null, limit: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < max) {
    const limit = Math.min(SITEMAP_PAGE_SIZE, max - rows.length);
    const { data, error } = await readPage(rows.at(-1)?.id ?? null, limit);
    // 일부만 담긴 사이트맵을 내보내지 않는다. 검색엔진은 오류를 받으면 나중에 다시 온다.
    if (error) throw new Error(`sitemap_${label}_unavailable`);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < limit) return rows;
  }
  console.warn(`[sitemap] ${label} 상한 ${max}건에 닿았습니다. 사이트맵을 여러 파일로 나눠야 합니다.`);
  return rows;
}

const later = (a: string | undefined, b: string | null) => (b && (!a || Date.parse(b) > Date.parse(a)) ? b : a);

/**
 * `supabase`는 반드시 createPublicClient()여야 한다. 비공개·삭제·초안은 DB의 공개 읽기 규칙이 막는다.
 * 블라인드 작품은 그 규칙을 통과하므로(안내 화면용) 여기서 따로 뺀다.
 */
export async function loadSitemapEntries(supabase: SupabaseClient, base: string): Promise<MetadataRoute.Sitemap> {
  const [works, chapters] = await Promise.all([
    readAll<WorkRow>('works', SITEMAP_MAX_WORKS, (afterId, limit) => {
      const query = supabase.from('works').select('id, owner_id, updated_at')
        .is('deleted_at', null).eq('admin_blinded', false).eq('is_branch_draft', false);
      return (afterId ? query.gt('id', afterId) : query).order('id').limit(limit);
    }),
    readAll<ChapterRow>('chapters', SITEMAP_MAX_CHAPTERS, (afterId, limit) => {
      const query = supabase.from('chapters').select('id, work_id, published_at')
        .eq('is_published', true).is('deleted_at', null).eq('admin_blinded', false);
      return (afterId ? query.gt('id', afterId) : query).order('id').limit(limit);
    }),
  ]);

  const visibleWorks = new Set(works.map((work) => work.id));
  const visibleChapters = chapters.filter((chapter) => visibleWorks.has(chapter.work_id));
  const latest = new Map<string, string>();
  for (const chapter of visibleChapters) {
    const date = later(latest.get(chapter.work_id), chapter.published_at);
    if (date) latest.set(chapter.work_id, date);
  }

  const ownerIds = [...new Set(works.map((work) => work.owner_id))].sort();
  const authorIds: string[] = [];
  for (let i = 0; i < ownerIds.length; i += AUTHOR_BATCH_SIZE) {
    // 필명이 없거나 탈퇴한 작가는 작가 화면이 404라서 이름이 나온 작가만 넣는다.
    const { data, error } = await supabase.rpc('ranking_public_pen_names', { p_owner_ids: ownerIds.slice(i, i + AUTHOR_BATCH_SIZE) });
    if (error) throw new Error('sitemap_authors_unavailable');
    for (const row of (data ?? []) as { owner_id: string; pen_name: string | null }[]) {
      if (row.pen_name?.trim()) authorIds.push(row.owner_id);
    }
  }

  return [
    ...SITEMAP_STATIC_PATHS.map((path) => ({ url: `${base}${path}` })),
    ...works.map((work) => ({ url: `${base}/works/${work.id}`, lastModified: later(work.updated_at, latest.get(work.id) ?? null) })),
    ...visibleChapters.map((chapter) => ({
      url: `${base}/works/${chapter.work_id}/chapters/${chapter.id}`,
      ...(chapter.published_at ? { lastModified: chapter.published_at } : {}),
    })),
    ...authorIds.map((id) => ({ url: `${base}/author/${id}` })),
  ];
}
