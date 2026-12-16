import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  TRANSACTION_PAGE_SIZE,
  creditBucketItems,
  decodeCursor,
  encodeCursor,
  ledgerKey,
  mergePage,
  normalizeTimestamp,
  parseTransactionFilter,
  type SortItem,
  type TransactionCursor,
  type TransactionRow,
} from '@/lib/economy/transactions';
import {
  DEFAULT_VIEW_PERIOD,
  hrefWithPeriod,
  parsePeriodParam,
  periodQueryValue,
} from '@/lib/economy/period';
import { kstDaysInPeriod } from '@/lib/economy/period-range';
import type { SettlementBreakdown } from '@/lib/economy/settlement';

const W = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';

describe('parsePeriodParam', () => {
  it('maps the URL whitelist to the internal union', () => {
    expect(parsePeriodParam('7d')).toBe('7d');
    expect(parsePeriodParam('month')).toBe('this_month');
    expect(parsePeriodParam('30d')).toBe('30d');
  });

  it("rejects 'all', internal names, unknown values and arrays (UI-SPEC default 30d)", () => {
    expect(DEFAULT_VIEW_PERIOD).toBe('30d');
    for (const bad of ['all', 'this_month', '90d', '', undefined, null, ['7d'], '__proto__', 'constructor']) {
      expect(parsePeriodParam(bad as string)).toBe(DEFAULT_VIEW_PERIOD);
    }
  });

  it('serializes back to the URL value', () => {
    expect(periodQueryValue('this_month')).toBe('month');
    expect(hrefWithPeriod('/studio/earnings', '7d')).toBe('/studio/earnings?period=7d');
    expect(hrefWithPeriod('/studio/earnings', 'this_month', { work: W })).toBe(`/studio/earnings?period=month&work=${W}`);
  });

  it('days run from the KST period start through today only', () => {
    const now = new Date('2026-12-15T03:00:00Z'); // 12:00 KST
    expect(kstDaysInPeriod('7d', now)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']);
    expect(kstDaysInPeriod('30d', now)).toHaveLength(30);
    expect(kstDaysInPeriod('this_month', now)).toHaveLength(15);
    // 00:30 KST on the 1st: the month has exactly one day so far.
    expect(kstDaysInPeriod('this_month', new Date('2026-11-30T15:30:00Z'))).toEqual(['2026-12-01']);
  });
});

describe('parseTransactionFilter', () => {
  it('whitelists all / spend / topup / credit', () => {
    expect(parseTransactionFilter('spend')).toBe('spend');
    expect(parseTransactionFilter('credit')).toBe('credit');
    expect(parseTransactionFilter('other')).toBe('all');
    expect(parseTransactionFilter(undefined)).toBe('all');
  });
});

describe('cursor', () => {
  it('round-trips and rejects tampered values', () => {
    const cursor: TransactionCursor = { t: '2026-12-14T03:00:00.123456Z', k: ledgerKey('42') };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    expect(decodeCursor('not-base64-json')).toBeNull();
    expect(decodeCursor(encodeCursor({ t: '2026-12-14', k: ledgerKey('1') }))).toBeNull();
    expect(decodeCursor(encodeCursor({ t: cursor.t, k: 'ledger:1;drop' }))).toBeNull();
    expect(decodeCursor(encodeCursor({ t: cursor.t, k: `credit:2026-12-14:${W}:${C}` }))).toEqual({ t: cursor.t, k: `credit:2026-12-14:${W}:${C}` });
  });

  it('normalizes Supabase timestamps to microsecond-exact sortable strings', () => {
    expect(normalizeTimestamp('2026-12-14T03:00:00.123456+00:00')).toBe('2026-12-14T03:00:00.123456Z');
    expect(normalizeTimestamp('2026-12-14T03:00:00+00:00')).toBe('2026-12-14T03:00:00.000000Z');
    expect(normalizeTimestamp('2026-12-14T03:00:00.1Z')).toBe('2026-12-14T03:00:00.100000Z');
  });

  it('ledger keys sort numerically', () => {
    expect(ledgerKey('9') < ledgerKey('10')).toBe(true);
  });
});

function breakdown(days: string[]): SettlementBreakdown {
  return {
    rateBps: 9000,
    totalCredit: 0,
    permanentCount: 0,
    permanentCredit: 0,
    refundCredit: -27,
    unattributedCredit: 3,
    distinctBuyers: 0,
    days: [],
    chapters: [],
    dayChapters: days.map((day) => ({
      day, workId: W, workTitle: '달빛', chapterId: C, chapterNumber: 3, chapterTitle: '3화', count: 4, paidTokens: 120, credit: 108,
    })),
    unattributedDays: [{ day: days[0], credit: 3 }],
    refundDays: [{ day: days[1], credit: -27 }],
  };
}

function ledgerItems(n: number): SortItem[] {
  // One ledger row per hour going back from 2026-12-14T23:00Z, several sharing the same instant as credit buckets.
  return Array.from({ length: n }, (_, i) => {
    const t = normalizeTimestamp(new Date(Date.UTC(2026, 11, 14, 23) - Math.floor(i / 2) * 3600_000).toISOString());
    const key = ledgerKey(String(1000 - i));
    const row: TransactionRow = { key, kind: 'spend', category: '소모', at: '', label: 'AI 대화', work: null, model: null, delta: -1, balanceAfter: 0 };
    return { t, k: key, row };
  });
}

describe('mergePage (unified cursor over ledger rows and 0065 credit groups)', () => {
  const days = Array.from({ length: 10 }, (_, i) => `2026-12-${String(5 + i).padStart(2, '0')}`);
  const credit = creditBucketItems(breakdown(days));
  const ledger = ledgerItems(130);

  /** Simulates the DB side: each page re-queries ledger rows after the cursor with limit size + 1. */
  function ledgerAfter(cursor: TransactionCursor | null, limit: number) {
    return ledger
      .filter((item) => cursor === null || item.t < cursor.t || (item.t === cursor.t && item.k < cursor.k))
      .slice(0, limit);
  }

  it('walks all rows across 50-row pages without duplicates or gaps', () => {
    const seen: string[] = [];
    let cursor: TransactionCursor | null = null;
    let pages = 0;
    for (;;) {
      const page = mergePage(ledgerAfter(cursor, TRANSACTION_PAGE_SIZE + 1), credit, cursor, TRANSACTION_PAGE_SIZE);
      pages += 1;
      expect(page.rows.length).toBeLessThanOrEqual(TRANSACTION_PAGE_SIZE);
      seen.push(...page.rows.map((r) => r.key));
      if (!page.nextCursor) break;
      cursor = decodeCursor(page.nextCursor);
      expect(cursor).not.toBeNull();
    }
    const all = [...ledger, ...credit].map((i) => i.k);
    expect(new Set(seen).size).toBe(seen.length);
    expect([...seen].sort()).toEqual([...all].sort());
    expect(pages).toBe(Math.ceil(all.length / TRANSACTION_PAGE_SIZE));
  });

  it('a page boundary exactly at a credit bucket and a ledger row with the same instant is exact', () => {
    const t = normalizeTimestamp('2026-12-13T15:00:00Z'); // KST 12/14 00:00
    const same: SortItem = { t, k: ledgerKey('5'), row: { key: ledgerKey('5'), kind: 'topup', category: '충전', at: '', label: '토큰 충전', work: null, model: null, delta: 10, balanceAfter: 10 } };
    const creditAt = creditBucketItems(breakdown(['2026-12-14', '2026-12-15'])).filter((i) => i.t === t);
    const first = mergePage([same], creditAt, null, 1);
    expect(first.rows.map((r) => r.key)).toEqual([ledgerKey('5')]); // ledger sorts above credit at the same instant
    const second = mergePage([], creditAt, decodeCursor(first.nextCursor), 5);
    expect(second.rows.map((r) => r.key)).toEqual(creditAt.sort((a, b) => (a.k < b.k ? 1 : -1)).map((i) => i.k));
    expect(second.nextCursor).toBeNull();
  });
});

describe('creditBucketItems', () => {
  it('builds day × chapter, 환불 차감 and unattributed groups from 0065 only', () => {
    const items = creditBucketItems(breakdown(['2026-12-14', '2026-12-15']));
    const rows = items.map((i) => i.row);
    expect(rows.find((r) => r.kind === 'refund')).toMatchObject({
      label: '환불 차감 (일별 합계)', work: null, model: null, delta: -27, balanceAfter: null, at: '2026-12-15 00:00',
    });
    expect(rows.find((r) => r.key === `credit:2026-12-14:${W}:${C}`)).toMatchObject({
      label: '작가 크레딧 · 달빛 3화 4건 (일별 합계)', delta: 108, at: '2026-12-14 00:00', category: '작가 크레딧',
    });
    expect(rows.find((r) => r.key === 'credit-unattributed:2026-12-14')).toMatchObject({ delta: 3 });
    // KST 00:00 bucket time in UTC.
    expect(items.find((i) => i.k === 'credit-refund:2026-12-15')!.t).toBe('2026-12-14T15:00:00.000000Z');
  });

  it('never carries order ids, buyer ids or individual sale times', () => {
    const text = JSON.stringify(creditBucketItems(breakdown(['2026-12-14', '2026-12-15'])).map((i) => i.row));
    expect(text).not.toMatch(/order|buyer|user_id|paid_at|reference/i);
    expect(text).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  });
});

describe('CONTENT_SALE exclusion', () => {
  it('the ledger query excludes CONTENT_SALE and the credit filter skips the ledger', async () => {
    const calls: { neq: [string, unknown][]; from: string }[] = [];
    const builder = (table: string) => {
      const call = { neq: [] as [string, unknown][], from: table };
      calls.push(call);
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'lt', 'gte', 'lte', 'or', 'order']) b[m] = () => b;
      b.neq = (c: string, v: unknown) => (call.neq.push([c, v]), b);
      b.limit = () => Promise.resolve({ data: [], error: null });
      return b;
    };
    const rpc = vi.fn().mockResolvedValue({ data: { ...breakdown(['2026-12-14', '2026-12-15']), totalCredit: 192, permanentCredit: 216, days: [{ day: '2026-12-14', credit: 111 }, { day: '2026-12-15', credit: 81 }], chapters: [{ workId: W, workTitle: '달빛', chapterId: C, chapterNumber: 3, chapterTitle: '3화', price: 30, count: 8, credit: 216 }], unattributedCredit: 3, refundCredit: -27 }, error: null });
    const supabase = { from: builder, rpc } as never;
    const { loadTransactionPage } = await import('@/lib/economy/transactions');
    const range = { startUtc: '2026-11-15T15:00:00.000Z', endUtc: '2026-12-15T03:00:00.000Z' };

    const all = await loadTransactionPage(supabase, { userId: 'u1', filter: 'all', range, cursor: null });
    expect(all.ok).toBe(true);
    expect(calls.find((c) => c.from === 'ledger_entries')!.neq).toEqual([['reference_type', 'CONTENT_SALE']]);
    expect(rpc).toHaveBeenCalledWith('author_settlement_breakdown', { p_start_at: range.startUtc, p_end_at: range.endUtc, p_work_id: null });

    calls.length = 0;
    const credit = await loadTransactionPage(supabase, { userId: 'u1', filter: 'credit', range, cursor: null });
    expect(credit.ok && credit.rows.every((r) => r.category === '작가 크레딧')).toBe(true);
    expect(calls.some((c) => c.from === 'ledger_entries')).toBe(false);

    rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000' } });
    expect(await loadTransactionPage(supabase, { userId: 'u1', filter: 'all', range, cursor: null })).toEqual({ ok: false });
  });
});
