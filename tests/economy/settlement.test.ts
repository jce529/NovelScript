import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));

import { getSettlementBreakdown, parseSettlementBreakdown, rateSplit } from '@/lib/economy/settlement';

const W = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';

function payload(overrides: Record<string, unknown> = {}) {
  return {
    rateBps: 9000,
    totalCredit: 81,
    permanentCount: 4,
    permanentCredit: 108,
    refundCredit: -27,
    unattributedCredit: 0,
    distinctBuyers: 3,
    days: [{ day: '2026-12-14', credit: 108 }, { day: '2026-12-15', credit: -27 }],
    chapters: [{ workId: W, workTitle: '달빛', chapterId: C, chapterNumber: 3, chapterTitle: '3화', price: 30, count: 4, credit: 108 }],
    dayChapters: [{ day: '2026-12-14', workId: W, workTitle: '달빛', chapterId: C, chapterNumber: 3, chapterTitle: '3화', count: 4, paidTokens: 120, credit: 108 }],
    unattributedDays: [],
    refundDays: [{ day: '2026-12-15', credit: -27 }],
    ...overrides,
  };
}

function rpcClient(result: { data?: unknown; error?: { code?: string } | null }, calls: unknown[] = []) {
  return {
    rpc: (name: string, args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve({ data: result.data ?? null, error: result.error ?? null });
    },
  } as unknown as SupabaseClient;
}

describe('parseSettlementBreakdown', () => {
  it('accepts a consistent payload (bigint strings too)', () => {
    const data = parseSettlementBreakdown(payload({ totalCredit: '81' }));
    expect(data.totalCredit).toBe(81);
    expect(data.refundDays).toEqual([{ day: '2026-12-15', credit: -27 }]);
  });

  it.each([
    ['days do not sum to total', { days: [{ day: '2026-12-14', credit: 1 }] }],
    ['chapters + refund + unattributed != total', { totalCredit: 80, days: [{ day: '2026-12-14', credit: 80 }] }],
    ['positive refund', { refundCredit: 5 }],
    ['bad day key (timestamp)', { refundDays: [{ day: '2026-12-15T00:00:00Z', credit: -27 }] }],
    ['non-uuid work id', { chapters: [{ workId: 'x', workTitle: 't', chapterId: C, chapterNumber: 1, chapterTitle: 't', price: 30, count: 4, credit: 108 }] }],
    ['fractional number', { distinctBuyers: 1.5 }],
    ['not an object', null],
  ])('rejects: %s', (_label, override) => {
    expect(() => parseSettlementBreakdown(override === null ? null : payload(override as Record<string, unknown>))).toThrow();
  });
});

describe('getSettlementBreakdown', () => {
  it('calls the 0065 RPC with [start, end) and the work filter', async () => {
    const calls: unknown[] = [];
    const result = await getSettlementBreakdown(rpcClient({ data: payload() }, calls), { startUtc: 'a', endUtc: 'b', workId: W });
    expect(result.ok).toBe(true);
    expect(calls).toEqual([['author_settlement_breakdown', { p_start_at: 'a', p_end_at: 'b', p_work_id: W }]]);
  });

  it('turns an empty window (start == end at KST month start) into a 1 ms window instead of an invalid range', async () => {
    const calls: unknown[] = [];
    const t = '2026-12-31T15:00:00.000Z';
    await getSettlementBreakdown(rpcClient({ data: payload() }, calls), { startUtc: t, endUtc: t });
    expect(calls).toEqual([['author_settlement_breakdown', { p_start_at: t, p_end_at: '2026-12-31T15:00:00.001Z', p_work_id: null }]]);
  });

  it('maps 42501 to forbidden and other errors / bad payloads to error, never zeros', async () => {
    expect(await getSettlementBreakdown(rpcClient({ error: { code: '42501' } }), { startUtc: 'a', endUtc: 'b' }))
      .toEqual({ ok: false, reason: 'forbidden' });
    expect(await getSettlementBreakdown(rpcClient({ error: { code: 'XX000' } }), { startUtc: 'a', endUtc: 'b' }))
      .toEqual({ ok: false, reason: 'error' });
    expect(await getSettlementBreakdown(rpcClient({ data: { nope: true } }), { startUtc: 'a', endUtc: 'b' }))
      .toEqual({ ok: false, reason: 'error' });
  });
});

describe('rateSplit', () => {
  it('derives both percentages from the DB basis points', () => {
    expect(rateSplit(9000)).toEqual({ authorPercent: 90, platformPercent: 10 });
    expect(rateSplit(8500)).toEqual({ authorPercent: 85, platformPercent: 15 });
  });
});
