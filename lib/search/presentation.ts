import { ageRatingShortLabel } from '@/lib/works/age-rating';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ParsedSearchParams, SearchTab } from '@/lib/search/normalize';
import {
  WORKS_PAGE_SIZE,
  getSearchCounts,
  getSearchSuggestions,
  listWorksByTag,
  searchAuthors,
  searchTags,
  searchWorks,
  type SearchAuthorHit,
  type SearchCounts,
  type SearchTagHit,
  type SearchWork,
  type Suggestion,
} from '@/lib/search/queries';

/**
 * Pure presentation / loading helpers for /search (27-04). Render-independent so URL, state,
 * destination and display rules are unit-tested without React. Nothing here logs a search:
 * logging belongs to the submit action only (tab switches and reloads must not add rows).
 */

export const ALL_TAB_PREVIEW = { works: 5, tags: 10, authors: 5 } as const;
export const TAB_LIMITS = { tags: 30, authors: 20 } as const;
export const MAX_SEARCH_PAGE = 25;
/** The home weekly ranking section, which shows the same snapshot as /ranking. */
export const RANKING_HREF = '/#weekly-ranking';
export const COUNT_CAP = 99;

type RawParams = Record<string, string | string[] | undefined>;

/* ---------- URL building ---------- */

export function buildSearchHref(input: { q: string; tab?: SearchTab; page?: number }): string {
  const params = new URLSearchParams();
  params.set('q', input.q);
  const tab = input.tab ?? 'all';
  if (tab !== 'all') params.set('tab', tab);
  if (tab === 'works' && input.page && input.page > 1) params.set('page', String(input.page));
  return `/search?${params.toString()}`;
}

export function buildTagHref(tag: string, page = 1): string {
  const params = new URLSearchParams();
  params.set('tag', tag);
  if (page > 1) params.set('page', String(page));
  return `/search?${params.toString()}`;
}

export function parsePageParam(params: RawParams): number {
  const raw = Array.isArray(params.page) ? params.page[0] : params.page;
  if (raw === undefined || !/^\d{1,6}$/.test(raw)) return 1;
  const n = Number(raw);
  if (n < 1) return 1;
  return Math.min(n, MAX_SEARCH_PAGE);
}

/** Href of the next cumulative works page (query works tab or tag filter). */
export function moreHref(
  input: { mode: 'query'; q: string; page: number } | { mode: 'tag'; tag: string; page: number },
): string {
  return input.mode === 'query'
    ? buildSearchHref({ q: input.q, tab: 'works', page: input.page + 1 })
    : buildTagHref(input.tag, input.page + 1);
}

export function loadMoreAnnouncement(added: number): string {
  return `작품 ${added}개 더 불러왔어요`;
}

/* ---------- tabs ---------- */

export function formatTabCount(n: number): string {
  return n > COUNT_CAP ? `${COUNT_CAP}+` : String(n);
}

export function tabCounts(counts: SearchCounts): Record<SearchTab, number> {
  return { all: counts.works + counts.tags + counts.authors, ...counts };
}

const TAB_NAMES: Record<SearchTab, string> = { all: '전체', works: '작품', tags: '태그', authors: '작가' };

export function tabLabel(tab: SearchTab, count: number): string {
  return `${TAB_NAMES[tab]} ${formatTabCount(count)}`;
}

/* ---------- destinations & display ---------- */

export const workHref = (workId: string): string => `/works/${workId}`;
export const authorHref = (authorId: string): string => `/author/${authorId}`;

/** Badge text only when the metric adapter supplies a finite value; otherwise hide the Badge. */
export function readThroughBadge(rate: number | null | undefined): string | null {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return null;
  return `연독률 ${Math.round(rate)}%`;
}

export function serialStatusLabel(status: string): string | null {
  if (status === 'ongoing') return '연재중';
  if (status === 'completed') return '완결';
  return null;
}

/** Same rule as the Phase 28 author page: first code point of the pen name. */
export function authorInitial(penName: string): string {
  return Array.from(penName)[0] ?? '작';
}

export function workMetaLine(w: Pick<SearchWork, 'penName' | 'genre' | 'ageRating' | 'chapterCount' | 'serialStatus'>): string {
  const status = serialStatusLabel(w.serialStatus);
  return [w.penName || '작가', w.genre, `${w.chapterCount}화`, ageRatingShortLabel(w.ageRating), status].filter(Boolean).join(' · ');
}

export interface HighlightSegment { text: string; match: boolean }

/** Splits text around case-insensitive occurrences of term. Plain string search, no regex, no HTML. */
export function splitHighlight(text: string, term: string): HighlightSegment[] {
  const needle = term.toLowerCase();
  if (!needle) return [{ text, match: false }];
  const hay = text.toLowerCase();
  // toLowerCase can change length for a few characters; fall back to no highlight then.
  if (hay.length !== text.length) return [{ text, match: false }];
  const out: HighlightSegment[] = [];
  let from = 0;
  for (;;) {
    const at = hay.indexOf(needle, from);
    if (at === -1) break;
    if (at > from) out.push({ text: text.slice(from, at), match: false });
    out.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
  }
  if (from === 0) return [{ text, match: false }];
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out;
}

/* ---------- loading ---------- */

export interface SearchDeps {
  searchWorks: typeof searchWorks;
  listWorksByTag: typeof listWorksByTag;
  searchTags: typeof searchTags;
  searchAuthors: typeof searchAuthors;
  getSearchCounts: typeof getSearchCounts;
  getSearchSuggestions: typeof getSearchSuggestions;
}

export const defaultSearchDeps: SearchDeps = {
  searchWorks, listWorksByTag, searchTags, searchAuthors, getSearchCounts, getSearchSuggestions,
};

export type SuggestionsInit =
  | { status: 'ok'; suggestions: Suggestion[] }
  | { status: 'error' };

export type SearchPageData =
  | { kind: 'empty'; suggestions: SuggestionsInit }
  | { kind: 'too_short'; q: string }
  | { kind: 'invalid_tag' }
  | { kind: 'tag'; tag: string; page: number; works: SearchWork[]; hasMore: boolean }
  | { kind: 'error'; q: string | null }
  | { kind: 'no_results'; q: string; tab: SearchTab; counts: SearchCounts }
  | { kind: 'tab_empty'; q: string; tab: SearchTab; counts: SearchCounts }
  | {
      kind: 'results'; q: string; tab: SearchTab; page: number; counts: SearchCounts;
      works: SearchWork[]; tags: SearchTagHit[]; authors: SearchAuthorHit[]; hasMoreWorks: boolean;
    };

/** 0058 caps p_limit of the work-list RPCs at 50, so cumulative pages are fetched in chunks. */
export const RPC_MAX_LIMIT = 50;

type WorksFetch = (offset: number, limit: number) => Promise<{ ok: true; works: SearchWork[] } | { ok: false; error: string }>;

/** Fetches rows [0, total) in RPC-sized chunks; any failed chunk fails the whole load. */
export async function fetchWorksCumulative(fetch: WorksFetch, total: number) {
  const offsets: number[] = [];
  for (let o = 0; o < total; o += RPC_MAX_LIMIT) offsets.push(o);
  const parts = await Promise.all(offsets.map((o) => fetch(o, Math.min(RPC_MAX_LIMIT, total - o))));
  if (parts.some((r) => !r.ok)) return { ok: false as const, error: 'chunk_failed' };
  return { ok: true as const, works: parts.flatMap((r) => (r.ok ? r.works : [])) };
}

export async function loadSearchData(
  supabase: SupabaseClient,
  parsed: ParsedSearchParams,
  rawParams: RawParams,
  deps: SearchDeps = defaultSearchDeps,
): Promise<SearchPageData> {
  try {
    if (parsed.mode === 'tag') {
      if (!parsed.tag) return { kind: 'invalid_tag' };
      const tag = parsed.tag;
      const page = Math.min(parsePageParam(rawParams), MAX_SEARCH_PAGE);
      const limit = WORKS_PAGE_SIZE * page;
      // One extra row tells us whether another page exists without a count RPC.
      const res = await fetchWorksCumulative(
        (offset, n) => deps.listWorksByTag(supabase, tag, { offset, limit: n }), limit + 1);
      if (!res.ok) return { kind: 'error', q: null };
      return {
        kind: 'tag', tag, page, works: res.works.slice(0, limit),
        hasMore: res.works.length > limit && page < MAX_SEARCH_PAGE,
      };
    }

    if (parsed.status === 'empty') {
      const s = await deps.getSearchSuggestions(supabase);
      return { kind: 'empty', suggestions: s.ok ? { status: 'ok', suggestions: s.suggestions } : { status: 'error' } };
    }
    if (parsed.status === 'too_short') return { kind: 'too_short', q: parsed.q };

    const { q, tab, page } = parsed;
    const wantWorks = tab === 'all' || tab === 'works';
    const wantTags = tab === 'all' || tab === 'tags';
    const wantAuthors = tab === 'all' || tab === 'authors';
    const worksLimit = tab === 'all' ? ALL_TAB_PREVIEW.works : WORKS_PAGE_SIZE * Math.min(page, MAX_SEARCH_PAGE);
    const [counts, works, tags, authors] = await Promise.all([
      deps.getSearchCounts(supabase, q),
      wantWorks
        ? fetchWorksCumulative((offset, n) => deps.searchWorks(supabase, q, { offset, limit: n }), worksLimit) : null,
      wantTags ? deps.searchTags(supabase, q, tab === 'all' ? ALL_TAB_PREVIEW.tags : TAB_LIMITS.tags) : null,
      wantAuthors
        ? deps.searchAuthors(supabase, q, tab === 'all' ? ALL_TAB_PREVIEW.authors : TAB_LIMITS.authors) : null,
    ]);
    if (!counts.ok || (works && !works.ok) || (tags && !tags.ok) || (authors && !authors.ok)) {
      return { kind: 'error', q };
    }
    const c = counts.counts;
    if (c.works + c.tags + c.authors === 0) return { kind: 'no_results', q, tab, counts: c };
    const worksList = works && works.ok ? works.works : [];
    const tagsList = tags && tags.ok ? tags.tags : [];
    const authorsList = authors && authors.ok ? authors.authors : [];
    if (tab !== 'all' && worksList.length + tagsList.length + authorsList.length === 0) {
      return { kind: 'tab_empty', q, tab, counts: c };
    }
    return {
      kind: 'results', q, tab, page: tab === 'works' ? Math.min(page, MAX_SEARCH_PAGE) : 1, counts: c,
      works: worksList, tags: tagsList, authors: authorsList, hasMoreWorks: c.works > worksList.length && (tab !== 'works' || page < MAX_SEARCH_PAGE),
    };
  } catch {
    return { kind: 'error', q: parsed.mode === 'query' ? parsed.q : null };
  }
}
