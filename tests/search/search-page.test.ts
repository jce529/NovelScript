import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseSearchParams } from '@/lib/search/normalize';
import { fetchWorksCumulative, RPC_MAX_LIMIT, MAX_SEARCH_PAGE as MAX_PAGE_27 } from '@/lib/search/presentation';
import {
  ALL_TAB_PREVIEW,
  MAX_SEARCH_PAGE,
  RANKING_HREF,
  TAB_LIMITS,
  authorHref,
  authorInitial,
  buildSearchHref,
  buildTagHref,
  formatTabCount,
  loadSearchData,
  loadMoreAnnouncement,
  moreHref,
  parsePageParam,
  readThroughBadge,
  serialStatusLabel,
  splitHighlight,
  tabCounts,
  tabLabel,
  workHref,
  workMetaLine,
  type SearchDeps,
} from '@/lib/search/presentation';
import type { SearchWork } from '@/lib/search/queries';

const work = (id: string, over: Partial<SearchWork> = {}): SearchWork => ({
  id, title: `작품 ${id}`, synopsis: null, coverImageUrl: null, genre: '판타지', serialStatus: 'ongoing',
  authorId: 'a1', penName: '필명', tags: ['회귀'], createdAt: '2026-01-01', latestPublishedAt: null,
  chapterCount: 3, totalViews: 0, likeCount: 0, ctr: 0, popularityScore: 0, matchGroup: 1, ...over,
});

function makeDeps(over: Partial<SearchDeps> = {}): SearchDeps {
  return {
    searchWorks: vi.fn(async () => ({ ok: true as const, works: [work('1')] })),
    listWorksByTag: vi.fn(async () => ({ ok: true as const, works: [work('1')] })),
    searchTags: vi.fn(async () => ({ ok: true as const, tags: [{ tag: '회귀', workCount: 4 }] })),
    searchAuthors: vi.fn(async () => ({
      ok: true as const, authors: [{ authorId: 'u1', penName: '필명', penNameBio: null, workCount: 2 }],
    })),
    getSearchCounts: vi.fn(async () => ({ ok: true as const, counts: { works: 7, tags: 1, authors: 1 } })),
    getSearchSuggestions: vi.fn(async () => ({ ok: true as const, suggestions: [{ term: '회귀', source: 'featured' as const }] })),
    ...over,
  };
}
const sb = {} as SupabaseClient;

describe('URL building', () => {
  it('omits tab=all and keeps q when switching tabs', () => {
    expect(buildSearchHref({ q: '회귀', tab: 'all' })).toBe('/search?q=%ED%9A%8C%EA%B7%80');
    expect(buildSearchHref({ q: '회귀', tab: 'tags' })).toBe('/search?q=%ED%9A%8C%EA%B7%80&tab=tags');
    expect(buildSearchHref({ q: 'a b', tab: 'works', page: 2 })).toBe('/search?q=a+b&tab=works&page=2');
    expect(buildSearchHref({ q: 'a', tab: 'works', page: 1 })).toBe('/search?q=a&tab=works');
    expect(buildSearchHref({ q: 'a', tab: 'tags', page: 3 })).toBe('/search?q=a&tab=tags');
  });

  it('builds tag filter hrefs', () => {
    expect(buildTagHref('회귀')).toBe('/search?tag=%ED%9A%8C%EA%B7%80');
    expect(buildTagHref('tag', 2)).toBe('/search?tag=tag&page=2');
  });

  it('parses and clamps the page param', () => {
    expect(parsePageParam({})).toBe(1);
    expect(parsePageParam({ page: '3' })).toBe(3);
    expect(parsePageParam({ page: '0' })).toBe(1);
    expect(parsePageParam({ page: 'x' })).toBe(1);
    expect(parsePageParam({ page: '999999' })).toBe(MAX_SEARCH_PAGE);
  });
});

describe('tabs and counts', () => {
  it('formats counts with a 99+ cap and sums the all tab', () => {
    expect(formatTabCount(0)).toBe('0');
    expect(formatTabCount(99)).toBe('99');
    expect(formatTabCount(100)).toBe('99+');
    expect(tabCounts({ works: 3, tags: 2, authors: 1 })).toEqual({ all: 6, works: 3, tags: 2, authors: 1 });
    expect(tabLabel('all', 6)).toBe('전체 6');
    expect(tabLabel('authors', 120)).toBe('작가 99+');
  });

  it('uses the confirmed preview limits', () => {
    expect(ALL_TAB_PREVIEW).toEqual({ works: 5, tags: 10, authors: 5 });
    expect(TAB_LIMITS).toEqual({ tags: 30, authors: 20 });
  });
});

describe('result destinations and display', () => {
  it('links works and authors to the public routes', () => {
    expect(workHref('w1')).toBe('/works/w1');
    expect(authorHref('u1')).toBe('/author/u1');
    expect(RANKING_HREF).toBe('/#weekly-ranking');
  });

  it('hides the read-through badge unless a finite value is provided', () => {
    expect(readThroughBadge(undefined)).toBeNull();
    expect(readThroughBadge(null)).toBeNull();
    expect(readThroughBadge(Number.NaN)).toBeNull();
    expect(readThroughBadge(61.6)).toBe('연독률 62%');
    expect(readThroughBadge(0)).toBe('연독률 0%');
  });

  it('labels serial status and avatar initials like the author page', () => {
    expect(serialStatusLabel('ongoing')).toBe('연재중');
    expect(serialStatusLabel('completed')).toBe('완결');
    expect(serialStatusLabel('weird')).toBeNull();
    expect(authorInitial('필명')).toBe('필');
    expect(authorInitial('')).toBe('작');
    expect(authorInitial('😀x')).toBe('😀');
  });

  it('builds the meta line from public fields only', () => {
    expect(workMetaLine(work('1'))).toBe('필명 · 판타지 · 3화 · 연재중');
    expect(workMetaLine(work('1', { genre: null, penName: '', serialStatus: 'completed' }))).toBe('작가 · 3화 · 완결');
  });

  it('splits highlight segments case-insensitively without treating the term as a regex', () => {
    expect(splitHighlight('Hello World', 'world')).toEqual([
      { text: 'Hello ', match: false }, { text: 'World', match: true },
    ]);
    expect(splitHighlight('a.b', '.')).toEqual([
      { text: 'a', match: false }, { text: '.', match: true }, { text: 'b', match: false },
    ]);
    expect(splitHighlight('abc', '')).toEqual([{ text: 'abc', match: false }]);
    expect(splitHighlight('abc', 'zz')).toEqual([{ text: 'abc', match: false }]);
    expect(splitHighlight('<b>x</b>', 'x').map((s) => s.text).join('')).toBe('<b>x</b>');
  });

  it('announces added works and computes the next page href', () => {
    expect(loadMoreAnnouncement(20)).toBe('작품 20개 더 불러왔어요');
    expect(moreHref({ mode: 'query', q: '회귀', page: 1 })).toBe('/search?q=%ED%9A%8C%EA%B7%80&tab=works&page=2');
    expect(moreHref({ mode: 'tag', tag: 'x', page: 2 })).toBe('/search?tag=x&page=3');
  });
});

describe('loadSearchData', () => {
  it('returns empty (with suggestions) and too_short without querying results', async () => {
    const deps = makeDeps();
    const empty = await loadSearchData(sb, parseSearchParams({}), {}, deps);
    expect(empty.kind).toBe('empty');
    if (empty.kind === 'empty') expect(empty.suggestions.status).toBe('ok');
    const short = await loadSearchData(sb, parseSearchParams({ q: '가' }), {}, deps);
    expect(short).toEqual({ kind: 'too_short', q: '가' });
    expect(deps.searchWorks).not.toHaveBeenCalled();
    expect(deps.getSearchCounts).not.toHaveBeenCalled();
  });

  it('falls back to an error suggestions state when recommendations fail', async () => {
    const deps = makeDeps({ getSearchSuggestions: vi.fn(async () => ({ ok: false as const, error: 'x' })) });
    const empty = await loadSearchData(sb, parseSearchParams({}), {}, deps);
    expect(empty.kind === 'empty' && empty.suggestions.status).toBe('error');
  });

  it('loads the all tab with preview limits', async () => {
    const deps = makeDeps();
    const data = await loadSearchData(sb, parseSearchParams({ q: '회귀' }), {}, deps);
    expect(deps.searchWorks).toHaveBeenCalledWith(sb, '회귀', { offset: 0, limit: 5 });
    expect(deps.searchTags).toHaveBeenCalledWith(sb, '회귀', 10);
    expect(deps.searchAuthors).toHaveBeenCalledWith(sb, '회귀', 5);
    expect(data.kind).toBe('results');
    if (data.kind === 'results') {
      expect(data.tab).toBe('all');
      expect(data.counts).toEqual({ works: 7, tags: 1, authors: 1 });
      expect(data.hasMoreWorks).toBe(true);
    }
  });

  it('loads cumulative work pages (page*20) and reports hasMore from the total', async () => {
    const deps = makeDeps({
      getSearchCounts: vi.fn(async () => ({ ok: true as const, counts: { works: 45, tags: 0, authors: 0 } })),
      searchWorks: vi.fn(async () => ({ ok: true as const, works: Array.from({ length: 40 }, (_, i) => work(String(i))) })),
    });
    const data = await loadSearchData(sb, parseSearchParams({ q: '회귀', tab: 'works', page: '2' }), {}, deps);
    expect(deps.searchWorks).toHaveBeenCalledWith(sb, '회귀', { offset: 0, limit: 40 });
    expect(deps.searchTags).not.toHaveBeenCalled();
    expect(data.kind === 'results' && data.hasMoreWorks).toBe(true);
    expect(data.kind === 'results' && data.page).toBe(2);
  });

  it('loads only the requested single tab with its limit', async () => {
    const deps = makeDeps();
    await loadSearchData(sb, parseSearchParams({ q: '회귀', tab: 'tags' }), {}, deps);
    expect(deps.searchTags).toHaveBeenCalledWith(sb, '회귀', 30);
    expect(deps.searchWorks).not.toHaveBeenCalled();
    await loadSearchData(sb, parseSearchParams({ q: '회귀', tab: 'authors' }), {}, deps);
    expect(deps.searchAuthors).toHaveBeenCalledWith(sb, '회귀', 20);
  });

  it('distinguishes no_results, tab_empty and error', async () => {
    const zero = { ok: true as const, counts: { works: 0, tags: 0, authors: 0 } };
    const none = makeDeps({
      getSearchCounts: vi.fn(async () => zero),
      searchWorks: vi.fn(async () => ({ ok: true as const, works: [] })),
      searchTags: vi.fn(async () => ({ ok: true as const, tags: [] })),
      searchAuthors: vi.fn(async () => ({ ok: true as const, authors: [] })),
    });
    expect((await loadSearchData(sb, parseSearchParams({ q: '없음' }), {}, none)).kind).toBe('no_results');
    expect((await loadSearchData(sb, parseSearchParams({ q: '없음', tab: 'tags' }), {}, none)).kind).toBe('no_results');

    const tabEmpty = makeDeps({
      searchTags: vi.fn(async () => ({ ok: true as const, tags: [] })),
      getSearchCounts: vi.fn(async () => ({ ok: true as const, counts: { works: 3, tags: 0, authors: 0 } })),
    });
    expect((await loadSearchData(sb, parseSearchParams({ q: '회귀', tab: 'tags' }), {}, tabEmpty)).kind).toBe('tab_empty');

    const failing = makeDeps({ searchWorks: vi.fn(async () => ({ ok: false as const, error: 'x' })) });
    expect((await loadSearchData(sb, parseSearchParams({ q: '회귀' }), {}, failing)).kind).toBe('error');
    const thrown = makeDeps({ getSearchCounts: vi.fn(async () => { throw new Error('boom'); }) });
    expect((await loadSearchData(sb, parseSearchParams({ q: '회귀' }), {}, thrown)).kind).toBe('error');
  });

  it('loads the exact tag filter with a one-extra probe for more pages', async () => {
    const deps = makeDeps({
      listWorksByTag: vi.fn(async () => ({ ok: true as const, works: Array.from({ length: 21 }, (_, i) => work(String(i))) })),
    });
    const data = await loadSearchData(sb, parseSearchParams({ tag: '회귀' }), {}, deps);
    expect(deps.listWorksByTag).toHaveBeenCalledWith(sb, '회귀', { offset: 0, limit: 21 });
    expect(data.kind === 'tag' && data.works).toHaveLength(20);
    expect(data.kind === 'tag' && data.hasMore).toBe(true);
    expect(deps.getSearchCounts).not.toHaveBeenCalled();
  });

  it('reports an invalid tag without querying', async () => {
    const deps = makeDeps();
    const data = await loadSearchData(sb, parseSearchParams({ tag: '!!' }), {}, deps);
    expect(data.kind).toBe('invalid_tag');
    expect(deps.listWorksByTag).not.toHaveBeenCalled();
  });
});

describe('page loader never logs searches', () => {
  it('does not reference the logging action or RPC in page, results or presentation sources', () => {
    for (const file of [
      'app/search/page.tsx', 'components/reader/search-results.tsx', 'components/reader/search-result-rows.tsx',
      'lib/search/presentation.ts',
    ]) {
      const src = readFileSync(file, 'utf8');
      expect(src).not.toMatch(/executeSearchAction|record_search_query/);
    }
  });
});

describe('cumulative works paging respects the 0058 RPC cap (Codex 27-04 BLOCKER)', () => {
  const mk = (n: number, start: number) => Array.from({ length: n }, (_, i) => ({ id: String(start + i) }));
  it('splits a cumulative load above 50 into <=50-row chunks in order', async () => {
    const calls: Array<[number, number]> = [];
    const res = await fetchWorksCumulative(async (offset, limit) => {
      calls.push([offset, limit]);
      return { ok: true as const, works: mk(limit, offset) as never };
    }, 121);
    expect(RPC_MAX_LIMIT).toBe(50);
    expect(calls).toEqual([[0, 50], [50, 50], [100, 21]]);
    expect(res.ok && res.works.map((w) => w.id)).toEqual(mk(121, 0).map((w) => w.id));
  });
  it('fails the whole load if any chunk fails', async () => {
    const res = await fetchWorksCumulative(async (offset) =>
      offset === 50 ? { ok: false as const, error: 'x' } : { ok: true as const, works: [] }, 100);
    expect(res.ok).toBe(false);
  });
  it('caps pages at MAX_SEARCH_PAGE', () => {
    expect(MAX_PAGE_27).toBe(25);
  });
});
