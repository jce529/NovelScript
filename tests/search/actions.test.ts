import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const createClient = vi.fn(async () => ({ rpc }));
vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClient() }));

import { executeSearchAction } from '../../lib/search/actions';

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: true, error: null });
  createClient.mockClear();
});

describe('executeSearchAction (SEARCH-01/02 single entry point)', () => {
  it('logs exactly once with the normalized term and returns an encoded URL without tab/page', async () => {
    const res = await executeSearchAction('  #달빛\u3000아카데미 & x ');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('record_search_query', { p_term: '달빛 아카데미 & x' });
    expect(res).toEqual({
      ok: true, term: '달빛 아카데미 & x',
      url: `/search?q=${encodeURIComponent('달빛 아카데미 & x')}`,
    });
    expect((res as { url: string }).url).not.toMatch(/tab=|page=/);
  });
  it('does not log or call the DB for empty, one-character or non-string input', async () => {
    for (const raw of ['', '   ', '#', '가', ' # 가 ', undefined, null, 42, {}]) {
      const res = await executeSearchAction(raw);
      expect(res.ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
    expect(await executeSearchAction('가')).toEqual({ ok: false, reason: 'too_short' });
    expect(await executeSearchAction('  ')).toEqual({ ok: false, reason: 'empty' });
  });
  it('still returns the search URL when logging fails or throws', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'rate' } });
    expect(await executeSearchAction('달빛')).toMatchObject({ ok: true, url: `/search?q=${encodeURIComponent('달빛')}` });
    rpc.mockRejectedValueOnce(new Error('network'));
    expect(await executeSearchAction('달빛')).toMatchObject({ ok: true });
    createClient.mockRejectedValueOnce(new Error('cookies'));
    expect(await executeSearchAction('달빛')).toMatchObject({ ok: true });
  });
  it('does not leak the raw input or errors via console', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockRejectedValueOnce(new Error('secret 홍길동'));
    await executeSearchAction('홍길동 검색');
    expect(JSON.stringify(spy.mock.calls)).not.toContain('홍길동');
    spy.mockRestore();
  });
  it('does not cut the 50-char limit differently from the shared normalizer', async () => {
    const res = await executeSearchAction('가'.repeat(80));
    expect(res.ok && Array.from(res.term)).toHaveLength(50);
    expect(rpc).toHaveBeenCalledWith('record_search_query', { p_term: '가'.repeat(50) });
  });
});

describe('loader isolation', () => {
  it('queries.ts never references the logging RPC', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('lib/search/queries.ts', 'utf8')).not.toContain('record_search_query');
  });
});
