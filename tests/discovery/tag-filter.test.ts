import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listPopularTags } from '@/lib/discovery/tag-filter';
import { listWorkSeries } from '@/lib/discovery/work-list';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
import { GET } from '@/app/api/reader/tags/route';

beforeEach(() => mocks.rpc.mockReset());

describe('listWorkSeries 장르·태그', () => {
  it('장르는 in, 태그는 태그마다 inner join으로 DB에서 거른다', async () => {
    const calls: unknown[][] = [];
    const builder: Record<string, unknown> = { range: async () => ({ data: [], error: null }) };
    for (const name of ['select', 'is', 'eq', 'in', 'order']) {
      builder[name] = (...args: unknown[]) => { calls.push([name, ...args]); return builder; };
    }
    const supabase = { from: () => builder } as unknown as SupabaseClient;
    await listWorkSeries(supabase, { genres: ['무협', 'SF'], tags: ['회귀', '성장'] });
    expect(calls[0][1]).toContain(', tag0:work_tags!inner(tag), tag1:work_tags!inner(tag)');
    expect(calls).toEqual(expect.arrayContaining([
      ['in', 'genre', ['무협', 'SF']], ['eq', 'tag0.tag', '회귀'], ['eq', 'tag1.tag', '성장'],
      ['is', 'deleted_at', null], ['eq', 'admin_blinded', false], ['eq', 'is_branch_draft', false],
    ]));

    calls.length = 0;
    await listWorkSeries(supabase, {});
    expect(calls[0][1]).not.toContain('work_tags');
    expect(calls.some(([name]) => name === 'in')).toBe(false);
  });
});

describe('listPopularTags', () => {
  it('태그 이름만 돌려주고, 실패하면 빈 목록이다', async () => {
    const ok = { rpc: vi.fn(async () => ({ data: [{ tag: '회귀', work_count: 3 }], error: null })) };
    expect(await listPopularTags(ok as unknown as SupabaseClient)).toEqual(['회귀']);
    expect(ok.rpc).toHaveBeenCalledWith('list_popular_public_tags', { p_limit: 15 });
    const bad = { rpc: async () => ({ data: null, error: { message: 'x' } }) };
    expect(await listPopularTags(bad as unknown as SupabaseClient)).toEqual([]);
  });
});

describe('GET /api/reader/tags', () => {
  const get = (q: string) => GET(new Request(`http://localhost/api/reader/tags?q=${encodeURIComponent(q)}`));

  it('두 글자부터 찾고 태그 이름만 준다. 저장하지 않게 한다', async () => {
    mocks.rpc.mockResolvedValue({ data: [{ tag: '회귀', work_count: 3 }], error: null });
    const response = await get(' #회귀 ');
    expect(await response.json()).toEqual({ tags: ['회귀'] });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.rpc).toHaveBeenCalledWith('search_public_tags', { p_query: '회귀', p_limit: 15 });
  });

  it('한 글자는 DB를 부르지 않고, DB 실패는 502다', async () => {
    expect(await (await get('회')).json()).toEqual({ tags: [] });
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect((await get('회귀')).status).toBe(502);
  });
});
