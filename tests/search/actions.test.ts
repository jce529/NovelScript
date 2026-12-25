import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const getClaims = vi.fn();
const countMarks = vi.fn();
const createClient = vi.fn(async () => ({ auth: { getClaims } }));
vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClient() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock('@/lib/activity/count-marks', () => ({ countMarks: (userId: string | null) => countMarks(userId) }));
const MARKS = { p_visitor: 'visitor-hash', p_network: 'network-hash' };

import { executeSearchAction } from '../../lib/search/actions';

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: true, error: null });
  createClient.mockClear();
  getClaims.mockReset().mockResolvedValue({ data: null, error: null });
  countMarks.mockReset().mockResolvedValue({ visitor: 'visitor-hash', network: 'network-hash' });
});

describe('executeSearchAction (SEARCH-01/02 single entry point)', () => {
  it('logs exactly once with the normalized term and returns an encoded URL without tab/page', async () => {
    const res = await executeSearchAction('  #달빛\u3000아카데미 & x ');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('record_search_query', { p_term: '달빛 아카데미 & x', ...MARKS });
    expect(res).toEqual({
      ok: true, term: '달빛 아카데미 & x',
      url: `/search?q=${encodeURIComponent('달빛 아카데미 & x')}`,
    });
    expect((res as { url: string }).url).not.toMatch(/tab=|page=/);
  });
  it('identifies a signed-in reader by the verified session and a guest by none (A-07)', async () => {
    await executeSearchAction('달빛');
    expect(countMarks).toHaveBeenLastCalledWith(null);
    getClaims.mockResolvedValueOnce({ data: { claims: { sub: 'reader-1' } }, error: null });
    await executeSearchAction('달빛');
    expect(countMarks).toHaveBeenLastCalledWith('reader-1');
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('reader-1');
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
    countMarks.mockRejectedValueOnce(new Error('count_marks_unavailable'));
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
    expect(rpc).toHaveBeenCalledWith('record_search_query', { p_term: '가'.repeat(50), ...MARKS });
  });
});

describe('loader isolation', () => {
  it('queries.ts never references the logging RPC', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('lib/search/queries.ts', 'utf8')).not.toContain('record_search_query');
  });
});
