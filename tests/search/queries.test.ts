import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  POPULAR_FETCH_LIMIT, SUGGEST_SLOTS, composeSuggestions, getSearchCounts, getSearchSuggestions, listWorksByTag,
  searchAuthors, searchTags, searchWorks, WORK_POPULARITY_WEIGHTS,
} from '../../lib/search/queries';

const workRow = {
  id: 'w1', title: '달빛 아카데미', synopsis: null, cover_image_url: null, genre: '판타지',
  serial_status: 'completed', author_id: 'a1', pen_name: '필명', tags: ['회귀'],
  created_at: '2026-01-01T00:00:00Z', latest_published_at: null, chapter_count: '3',
  total_views: '120', like_count: '4', ctr: '0.5', popularity_score: 61, match_group: 2,
  owner_email: 'secret@example.com',
};

function fake(opts: {
  rpc?: Record<string, { data: unknown; error: unknown }>;
  tables?: Record<string, { data: unknown; error: unknown }>;
} = {}) {
  const rpc = vi.fn(async (name: string, args?: unknown) => {
    void args;
    return opts.rpc?.[name] ?? { data: null, error: { message: 'missing' } };
  });
  const from = vi.fn((table: string) => {
    const result = opts.tables?.[table] ?? { data: null, error: { message: 'missing' } };
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.order = () => Promise.resolve(result);
    chain.maybeSingle = () => Promise.resolve(result);
    chain.eq = () => chain;
    return chain;
  });
  return { client: { rpc, from } as unknown as SupabaseClient, rpc, from };
}

describe('public search RPC wrappers', () => {
  it('keeps works whose author pen_name is NULL (UI falls back to 작가)', async () => {
    const { client } = fake({ rpc: { search_public_works: { data: [{ ...workRow, pen_name: null }], error: null } } });
    const res = await searchWorks(client, '달빛');
    expect(res.ok && res.works[0].penName).toBe('');
  });
  it('searchWorks passes parameters (never SQL) and maps whitelisted columns', async () => {
    const { client, rpc } = fake({ rpc: { search_public_works: { data: [workRow], error: null } } });
    const res = await searchWorks(client, '달빛', { offset: 20, limit: 20 });
    expect(rpc).toHaveBeenCalledWith('search_public_works', { p_query: '달빛', p_offset: 20, p_limit: 20 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.works[0]).toEqual({
      id: 'w1', title: '달빛 아카데미', synopsis: null, coverImageUrl: null, genre: '판타지',
      serialStatus: 'completed', authorId: 'a1', penName: '필명', tags: ['회귀'],
      createdAt: '2026-01-01T00:00:00Z', latestPublishedAt: null, chapterCount: 3,
      totalViews: 120, likeCount: 4, ctr: 0.5, popularityScore: 61, matchGroup: 2,
    });
    expect(JSON.stringify(res)).not.toContain('secret');
  });
  it('returns a failure result on RPC error or malformed rows', async () => {
    const bad = fake({ rpc: { search_public_works: { data: null, error: { message: 'x' } } } });
    expect(await searchWorks(bad.client, '달빛')).toMatchObject({ ok: false });
    const mal = fake({ rpc: { search_public_works: { data: [{ id: 1 }], error: null } } });
    expect(await searchWorks(mal.client, '달빛')).toMatchObject({ ok: false });
    const thrown = { rpc: vi.fn(async () => { throw new Error('boom'); }) } as unknown as SupabaseClient;
    expect(await searchWorks(thrown, '달빛')).toMatchObject({ ok: false });
  });
  it('listWorksByTag has no matchGroup and uses exact-tag RPC', async () => {
    const { match_group, ...row } = workRow; void match_group;
    const { client, rpc } = fake({ rpc: { list_public_works_by_tag: { data: [row], error: null } } });
    const res = await listWorksByTag(client, '회귀');
    expect(rpc).toHaveBeenCalledWith('list_public_works_by_tag', { p_tag: '회귀', p_offset: 0, p_limit: 20 });
    expect(res.ok && res.works[0].matchGroup).toBe(null);
  });
  it('searchTags / searchAuthors map rows', async () => {
    const { client } = fake({ rpc: {
      search_public_tags: { data: [{ tag: '회귀', work_count: '7' }], error: null },
      search_public_authors: { data: [{ author_id: 'a1', pen_name: '필명', pen_name_bio: null, work_count: 2 }], error: null },
    } });
    expect(await searchTags(client, '회')).toEqual({ ok: true, tags: [{ tag: '회귀', workCount: 7 }] });
    expect(await searchAuthors(client, '필')).toEqual({
      ok: true, authors: [{ authorId: 'a1', penName: '필명', penNameBio: null, workCount: 2 }],
    });
  });
  it('getSearchCounts keeps exact counts (UI renders 99+)', async () => {
    const { client } = fake({ rpc: { get_search_counts: { data: [{ work_count: '1234', tag_count: 0, author_count: '5' }], error: null } } });
    expect(await getSearchCounts(client, '달빛')).toEqual({ ok: true, counts: { works: 1234, tags: 0, authors: 5 } });
    const bad = fake({ rpc: { get_search_counts: { data: [], error: null } } });
    expect(await getSearchCounts(bad.client, '달빛')).toMatchObject({ ok: false });
  });
  it('popularity weights match 0057/28 contract', () => {
    expect(WORK_POPULARITY_WEIGHTS).toEqual({ views: 0.4, likes: 0.3, ctr: 0.3 });
  });
});

describe('composeSuggestions (SEARCH-02, D-04)', () => {
  const feat = (...t: string[]) => t;
  it('dedupes only against chosen terms (featured outside slots does not hide popular)', () => {
    expect(composeSuggestions({ featured: ['A'], popular: ['a', 'B', 'C', 'D', 'E'], featuredSlots: 0 })).toEqual(
      ['a', 'B', 'C', 'D', 'E'].map((term) => ({ term, source: 'popular' })));
    // overlap within chosen featured slots is backfilled from the 6th popular rank
    expect(composeSuggestions({ featured: ['x', 'y', 'z'], popular: ['X', 'p1', 'p2', 'p3'], featuredSlots: 3 }).map((s) => s.term))
      .toEqual(['x', 'y', 'z', 'p1', 'p2']);
  });
  it('uses 5 slots, default 3 featured then 2 popular with source labels and ranks', () => {
    const out = composeSuggestions({ featured: feat('a1', 'b2', 'c3', 'd4'), popular: ['p1', 'p2', 'p3'], featuredSlots: 3 });
    expect(SUGGEST_SLOTS).toBe(5);
    expect(out).toEqual([
      { term: 'a1', source: 'featured' }, { term: 'b2', source: 'featured' }, { term: 'c3', source: 'featured' },
      { term: 'p1', source: 'popular' }, { term: 'p2', source: 'popular' },
    ]);
  });
  it('backfills popular shortfall from remaining featured and vice versa', () => {
    expect(composeSuggestions({ featured: feat('a1', 'b2', 'c3', 'd4', 'e5'), popular: ['p1'], featuredSlots: 3 })
      .map((s) => s.term)).toEqual(['a1', 'b2', 'c3', 'p1', 'd4']);
    expect(composeSuggestions({ featured: feat('a1'), popular: ['p1', 'p2', 'p3', 'p4', 'p5'], featuredSlots: 3 })
      .map((s) => s.term)).toEqual(['a1', 'p1', 'p2', 'p3', 'p4']);
  });
  it('handles 0 and 5 ratios and empty input', () => {
    expect(composeSuggestions({ featured: feat('a1', 'b2'), popular: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], featuredSlots: 0 })
      .map((s) => s.source + ':' + s.term)).toEqual(['popular:p1', 'popular:p2', 'popular:p3', 'popular:p4', 'popular:p5']);
    expect(composeSuggestions({ featured: feat('a1', 'b2', 'c3', 'd4', 'e5', 'f6'), popular: ['p1'], featuredSlots: 5 })
      .map((s) => s.term)).toEqual(['a1', 'b2', 'c3', 'd4', 'e5']);
    expect(composeSuggestions({ featured: [], popular: [], featuredSlots: 3 })).toEqual([]);
  });
  it('dedupes case-insensitively keeping the featured label', () => {
    const out = composeSuggestions({ featured: ['Fantasy'], popular: ['fantasy', 'p2', 'p3', 'p4'], featuredSlots: 3 });
    expect(out).toEqual([
      { term: 'Fantasy', source: 'featured' }, { term: 'p2', source: 'popular' },
      { term: 'p3', source: 'popular' }, { term: 'p4', source: 'popular' },
    ]);
  });
  it('clamps invalid featuredSlots to 0..5 and defaults to 3', () => {
    const f = ['a1', 'b2', 'c3', 'd4', 'e5'], p = ['p1', 'p2', 'p3', 'p4', 'p5'];
    expect(composeSuggestions({ featured: f, popular: p, featuredSlots: 9 }).filter((s) => s.source === 'featured')).toHaveLength(5);
    expect(composeSuggestions({ featured: f, popular: p, featuredSlots: -1 }).filter((s) => s.source === 'featured')).toHaveLength(0);
    expect(composeSuggestions({ featured: f, popular: p, featuredSlots: Number.NaN }).filter((s) => s.source === 'featured')).toHaveLength(3);
  });
});

describe('getSearchSuggestions', () => {
  const ok = {
    rpc: { list_popular_search_terms: { data: [{ term: 'p1', search_count: '5' }, { term: 'p2', search_count: 4 }], error: null } },
    tables: {
      search_featured_terms: { data: [{ term: 'a1', position: 1 }, { term: 'b2', position: 2 }, { term: 'c3', position: 3 }], error: null },
      search_settings: { data: { featured_slots: 3 }, error: null },
    },
  };
  it('composes from featured terms, settings and popular RPC', async () => {
    const { client, rpc } = fake(ok);
    const res = await getSearchSuggestions(client);
    expect(rpc).toHaveBeenCalledWith('list_popular_search_terms', { p_limit: POPULAR_FETCH_LIMIT });
    expect(res).toEqual({ ok: true, suggestions: [
      { term: 'a1', source: 'featured' }, { term: 'b2', source: 'featured' }, { term: 'c3', source: 'featured' },
      { term: 'p1', source: 'popular' }, { term: 'p2', source: 'popular' },
    ] });
  });
  it('returns a separate failure result instead of throwing', async () => {
    const { client } = fake({ ...ok, rpc: { list_popular_search_terms: { data: null, error: { message: 'x' } } } });
    expect(await getSearchSuggestions(client)).toMatchObject({ ok: false });
    const thrown = { rpc: vi.fn(async () => { throw new Error('x'); }), from: () => { throw new Error('y'); } } as unknown as SupabaseClient;
    expect(await getSearchSuggestions(thrown)).toMatchObject({ ok: false });
  });
  it('falls back to default slots when the settings row is missing', async () => {
    const { client } = fake({ ...ok, tables: { ...ok.tables, search_settings: { data: null, error: null } } });
    const res = await getSearchSuggestions(client);
    expect(res.ok && res.suggestions.filter((s) => s.source === 'featured')).toHaveLength(3);
  });
});
