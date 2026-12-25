import type { SupabaseClient } from '@supabase/supabase-js';
import { withAgeRatings } from '@/lib/works/age-rating-lookup';

/** Recommended chips shown in the search panel (UI-SPEC 2). Single source of truth. */
export const SUGGEST_SLOTS = 5;
export const DEFAULT_FEATURED_SLOTS = 3;
export const WORKS_PAGE_SIZE = 20;
/** list_popular_search_terms caps at 20 in SQL (0058). */
export const POPULAR_FETCH_LIMIT = 20;
/** Documented contract (28-PLAN-INDEX / 0057): the SQL in 0058 computes the same weighted score. */
export const WORK_POPULARITY_WEIGHTS = { views: 0.4, likes: 0.3, ctr: 0.3 } as const;

export interface SearchWork {
  id: string; title: string; synopsis: string | null; coverImageUrl: string | null; genre: string | null;
  ageRating?: string | null;
  serialStatus: string; authorId: string; penName: string; tags: string[];
  createdAt: string; latestPublishedAt: string | null; chapterCount: number;
  totalViews: number; likeCount: number; ctr: number; popularityScore: number;
  /** 1 = title match, 2 = tag-only match, null for exact tag listing. */
  matchGroup: number | null;
}
export interface SearchTagHit { tag: string; workCount: number }
export interface SearchAuthorHit { authorId: string; penName: string; penNameBio: string | null; workCount: number }
export interface SearchCounts { works: number; tags: number; authors: number }
export type SuggestionSource = 'featured' | 'popular';
export interface Suggestion { term: string; source: SuggestionSource }
export type SearchFailure = { ok: false; error: string };

const FAIL: SearchFailure = { ok: false, error: '검색 결과를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' };
const SUGGEST_FAIL: SearchFailure = { ok: false, error: '추천 검색어를 불러오지 못했어요.' };

function rec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function num(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}
function str(v: unknown): string | null { return typeof v === 'string' ? v : null; }

function mapWork(raw: unknown): SearchWork | null {
  const r = rec(raw);
  if (!r) return null;
  const id = str(r.id), title = str(r.title), authorId = str(r.author_id);
  // 0058 returns NULL pen_name for deleted/blank author profiles; UI falls back to "작가".
  const penName = str(r.pen_name) ?? '';
  const createdAt = str(r.created_at);
  const chapterCount = num(r.chapter_count), totalViews = num(r.total_views), likeCount = num(r.like_count);
  if (!id || title === null || !authorId || !createdAt ||
    chapterCount === null || totalViews === null || likeCount === null) return null;
  return {
    id, title, synopsis: str(r.synopsis), coverImageUrl: str(r.cover_image_url), genre: str(r.genre),
    serialStatus: str(r.serial_status) ?? 'ongoing', authorId, penName,
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string') : [],
    createdAt, latestPublishedAt: str(r.latest_published_at), chapterCount, totalViews, likeCount,
    ctr: num(r.ctr) ?? 0, popularityScore: num(r.popularity_score) ?? 0, matchGroup: num(r.match_group),
  };
}

function mapAll<T>(data: unknown, map: (r: unknown) => T | null): T[] | null {
  if (!Array.isArray(data)) return null;
  const out: T[] = [];
  for (const row of data) {
    const m = map(row);
    if (m === null) return null;
    out.push(m);
  }
  return out;
}

async function call(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<unknown | null> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    return error ? null : data ?? null;
  } catch { return null; }
}

export async function searchWorks(
  supabase: SupabaseClient, query: string, opts: { offset?: number; limit?: number } = {},
): Promise<{ ok: true; works: SearchWork[] } | SearchFailure> {
  const data = await call(supabase, 'search_public_works', {
    p_query: query, p_offset: opts.offset ?? 0, p_limit: opts.limit ?? WORKS_PAGE_SIZE,
  });
  const works = mapAll(data, mapWork);
  return works ? { ok: true, works: await withAgeRatings(supabase, works) } : FAIL;
}

export async function listWorksByTag(
  supabase: SupabaseClient, tag: string, opts: { offset?: number; limit?: number } = {},
): Promise<{ ok: true; works: SearchWork[] } | SearchFailure> {
  const data = await call(supabase, 'list_public_works_by_tag', {
    p_tag: tag, p_offset: opts.offset ?? 0, p_limit: opts.limit ?? WORKS_PAGE_SIZE,
  });
  const works = mapAll(data, mapWork);
  return works ? { ok: true, works: await withAgeRatings(supabase, works) } : FAIL;
}

export async function searchTags(
  supabase: SupabaseClient, query: string, limit = 10,
): Promise<{ ok: true; tags: SearchTagHit[] } | SearchFailure> {
  const data = await call(supabase, 'search_public_tags', { p_query: query, p_limit: limit });
  const tags = mapAll(data, (raw): SearchTagHit | null => {
    const r = rec(raw); const tag = r && str(r.tag); const workCount = r && num(r.work_count);
    return tag && workCount !== null && workCount !== undefined ? { tag, workCount } : null;
  });
  return tags ? { ok: true, tags } : FAIL;
}

export async function searchAuthors(
  supabase: SupabaseClient, query: string, limit = 5,
): Promise<{ ok: true; authors: SearchAuthorHit[] } | SearchFailure> {
  const data = await call(supabase, 'search_public_authors', { p_query: query, p_limit: limit });
  const authors = mapAll(data, (raw): SearchAuthorHit | null => {
    const r = rec(raw); if (!r) return null;
    const authorId = str(r.author_id), penName = str(r.pen_name), workCount = num(r.work_count);
    return authorId && penName !== null && workCount !== null
      ? { authorId, penName, penNameBio: str(r.pen_name_bio), workCount } : null;
  });
  return authors ? { ok: true, authors } : FAIL;
}

export async function getSearchCounts(
  supabase: SupabaseClient, query: string,
): Promise<{ ok: true; counts: SearchCounts } | SearchFailure> {
  const data = await call(supabase, 'get_search_counts', { p_query: query });
  const r = Array.isArray(data) ? rec(data[0]) : null;
  const works = r && num(r.work_count), tags = r && num(r.tag_count), authors = r && num(r.author_count);
  if (works == null || tags == null || authors == null) return FAIL;
  return { ok: true, counts: { works, tags, authors } };
}

/**
 * D-04 composition, shared with the 27-06 admin preview. Featured terms (admin order) take
 * `featuredSlots`, popular terms the rest; either side backfills the other's shortfall.
 * Dedupe is case-insensitive and the featured label wins.
 */
export function composeSuggestions(input: {
  featured: readonly string[]; popular: readonly string[]; featuredSlots?: number | null; slots?: number;
}): Suggestion[] {
  const total = input.slots ?? SUGGEST_SLOTS;
  const raw = input.featuredSlots;
  const k = typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(Math.max(Math.trunc(raw), 0), total) : Math.min(DEFAULT_FEATURED_SLOTS, total);
  // Dedupe only against terms actually chosen, so a featured term outside the featured
  // slots does not suppress the same popular term (and vice versa).
  const chosen = new Set<string>();
  const out: Suggestion[] = [];
  const pick = (terms: readonly string[], source: SuggestionSource, limit: number) => {
    let taken = 0;
    for (const t of terms) {
      if (out.length >= total || taken >= limit) break;
      const key = t ? t.toLowerCase() : '';
      if (!key || chosen.has(key)) continue;
      chosen.add(key);
      out.push({ term: t, source });
      taken += 1;
    }
  };
  // Order: base featured, base popular, then backfill (matches UI-SPEC "이어서" ordering).
  pick(input.featured, 'featured', k);
  pick(input.popular, 'popular', total - k);
  pick(input.featured, 'featured', total);
  pick(input.popular, 'popular', total);
  return out;
}

export async function getSearchSuggestions(
  supabase: SupabaseClient,
): Promise<{ ok: true; suggestions: Suggestion[] } | SearchFailure> {
  try {
    const [popularRaw, featuredRes, settingsRes] = await Promise.all([
      // Fetch beyond SUGGEST_SLOTS so overlaps with featured terms can be backfilled from lower ranks.
      call(supabase, 'list_popular_search_terms', { p_limit: POPULAR_FETCH_LIMIT }),
      supabase.from('search_featured_terms').select('term, position').order('position'),
      supabase.from('search_settings').select('featured_slots').maybeSingle(),
    ]);
    if (featuredRes.error || settingsRes.error) return SUGGEST_FAIL;
    const popular = mapAll(popularRaw, (r) => str(rec(r)?.term));
    const featured = mapAll(featuredRes.data, (r) => str(rec(r)?.term));
    if (!popular || !featured) return SUGGEST_FAIL;
    const slots = num(rec(settingsRes.data)?.featured_slots);
    return { ok: true, suggestions: composeSuggestions({ featured, popular, featuredSlots: slots }) };
  } catch { return SUGGEST_FAIL; }
}
