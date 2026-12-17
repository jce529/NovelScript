import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));

const walletStatus = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ai/wallet-status', () => ({ getAiWalletStatus: walletStatus }));

import { economyPeriodRange, getEconomySummary, type EconomySummary } from '@/lib/economy/summary';

/** reference_type defaults to CONTENT_SALE so the Phase 30 credit cases keep their shape. */
type Row = { delta: unknown; reference_type?: string };
type Call = {
  table: string;
  eq: [string, unknown][];
  in: [string, unknown[]][];
  lt: [string, unknown][];
  gt: [string, unknown][];
  gte: [string, string][];
  lte: [string, string][];
  ranges: [number, number][];
};

function matches(call: Call, row: Row): boolean {
  const type = row.reference_type ?? 'CONTENT_SALE';
  for (const [c, v] of call.eq) if (c === 'reference_type' && type !== v) return false;
  for (const [c, vs] of call.in) if (c === 'reference_type' && !vs.includes(type)) return false;
  const n = Number(row.delta);
  for (const [c] of call.lt) if (c === 'delta' && !(n < 0)) return false;
  for (const [c] of call.gt) if (c === 'delta' && !(n > 0)) return false;
  return true;
}

function ledgerClient(rows: Row[] | { error: true } | ((call: Call) => unknown), calls: Call[] = []) {
  return {
    from(table: string) {
      const call: Call = { table, eq: [], in: [], lt: [], gt: [], gte: [], lte: [], ranges: [] };
      calls.push(call);
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (c: string, v: unknown) => (call.eq.push([c, v]), builder),
        in: (c: string, v: unknown[]) => (call.in.push([c, v]), builder),
        lt: (c: string, v: unknown) => (call.lt.push([c, v]), builder),
        gt: (c: string, v: unknown) => (call.gt.push([c, v]), builder),
        gte: (c: string, v: string) => (call.gte.push([c, v]), builder),
        lte: (c: string, v: string) => (call.lte.push([c, v]), builder),
        order: () => builder,
        range(from: number, to: number) {
          call.ranges.push([from, to]);
          if (typeof rows === 'function') return Promise.resolve(rows(call));
          if (!Array.isArray(rows)) return Promise.resolve({ data: null, error: { message: 'boom' } });
          return Promise.resolve({ data: rows.filter((row) => matches(call, row)).slice(from, to + 1), error: null });
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
}

const isCredit = (c: Call) => c.eq.some(([col, v]) => col === 'reference_type' && v === 'CONTENT_SALE');
const isSpend = (c: Call) => c.in.length > 0;
const isTopUp = (c: Call) => c.eq.some(([col, v]) => col === 'reference_type' && v === 'toss_topup');

const NOW = new Date('2026-12-15T03:00:00Z'); // 12:00 KST

beforeEach(() => {
  walletStatus.mockReset();
  walletStatus.mockResolvedValue({ ok: true, balance: 500, recentDebit: 0 });
});

describe('economyPeriodRange', () => {
  it('this_month starts at KST month start and ends at now', () => {
    expect(economyPeriodRange('this_month', NOW)).toEqual({ startUtc: '2026-11-30T15:00:00.000Z', endUtc: NOW.toISOString() });
  });
  it('KST month boundary: 23:59:59 KST on last day belongs to the old month, 00:00 KST to the new', () => {
    expect(economyPeriodRange('this_month', new Date('2026-12-31T14:59:59Z')).startUtc).toBe('2026-11-30T15:00:00.000Z');
    expect(economyPeriodRange('this_month', new Date('2026-12-31T15:00:00Z')).startUtc).toBe('2026-12-31T15:00:00.000Z');
  });
  it('7d / 30d start at KST midnight minus 6 / 29 days', () => {
    expect(economyPeriodRange('7d', NOW).startUtc).toBe('2026-12-08T15:00:00.000Z');
    expect(economyPeriodRange('30d', NOW).startUtc).toBe('2026-11-15T15:00:00.000Z');
  });
  it('all starts at epoch', () => {
    expect(economyPeriodRange('all', NOW)).toEqual({ startUtc: '1970-01-01T00:00:00.000Z', endUtc: NOW.toISOString() });
  });
});

describe('getEconomySummary', () => {
  it('returns balance and net credit with refunds subtracted', async () => {
    const calls: Call[] = [];
    const client = ledgerClient([{ delta: 100 }, { delta: '250' }, { delta: -40 }, { delta: '-10' }], calls);
    const result: EconomySummary = await getEconomySummary(client, { userId: 'u1', period: 'this_month', now: NOW });
    expect(result).toEqual({ balance: 500, authorCreditThisPeriod: 300, spendThisPeriod: 0, topUpThisPeriod: 0 });
    expect(walletStatus).toHaveBeenCalledWith(client, 'u1');
  });

  it('queries only own CONTENT_SALE ledger rows within [month start, now) and never wallets', async () => {
    const calls: Call[] = [];
    await getEconomySummary(ledgerClient([], calls), { userId: 'u1', period: 'this_month', now: NOW });
    expect(calls.map((c) => c.table)).toEqual(['ledger_entries', 'ledger_entries', 'ledger_entries']);
    const credit = calls.find(isCredit)!;
    expect(credit.eq).toEqual([['wallet_id', 'u1'], ['reference_type', 'CONTENT_SALE']]);
    expect(credit.gte).toEqual([['created_at', '2026-11-30T15:00:00.000Z']]);
    expect(credit.lt).toEqual([['created_at', NOW.toISOString()]]);
    expect(credit.lte).toEqual([]);
    for (const c of calls) expect(c.eq[0]).toEqual(['wallet_id', 'u1']);
  });

  it('empty set is 0, not null', async () => {
    const r = await getEconomySummary(ledgerClient([]), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r.authorCreditThisPeriod).toBe(0);
  });

  it('net negative credit is preserved', async () => {
    const r = await getEconomySummary(ledgerClient([{ delta: -30 }, { delta: 10 }]), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r.authorCreditThisPeriod).toBe(-20);
  });

  it('paginates explicitly past the default page size', async () => {
    const rows = Array.from({ length: 2500 }, () => ({ delta: 1 }));
    const calls: Call[] = [];
    const r = await getEconomySummary(ledgerClient(rows, calls), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r.authorCreditThisPeriod).toBe(2500);
    expect(calls.filter(isCredit).flatMap((c) => c.ranges)).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('sums large bigint strings exactly via BigInt, and nulls when the result is not a safe integer', async () => {
    const ok = await getEconomySummary(
      ledgerClient([{ delta: '9007199254740990' }, { delta: '-9007199254740000' }, { delta: '5' }]),
      { userId: 'u1', period: 'this_month', now: NOW },
    );
    expect(ok.authorCreditThisPeriod).toBe(995);
    const big = await getEconomySummary(
      ledgerClient([{ delta: '9007199254740990' }, { delta: '9007199254740990' }]),
      { userId: 'u1', period: 'this_month', now: NOW },
    );
    expect(big.authorCreditThisPeriod).toBeNull();
  });

  it('invalid delta values yield null credit', async () => {
    for (const bad of ['abc', 1.5, null, {}]) {
      const r = await getEconomySummary(ledgerClient([{ delta: 1 }, { delta: bad }]), { userId: 'u1', period: 'this_month', now: NOW });
      expect(r.authorCreditThisPeriod).toBeNull();
    }
  });

  it('ledger error nulls only credit; balance stays', async () => {
    const r = await getEconomySummary(ledgerClient({ error: true }), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r).toEqual({ balance: 500, authorCreditThisPeriod: null, spendThisPeriod: null, topUpThisPeriod: null });
  });

  it('wallet failure nulls only balance; credit stays', async () => {
    walletStatus.mockResolvedValue({ ok: false, error: 'x' });
    const r = await getEconomySummary(ledgerClient([{ delta: 7 }]), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r).toEqual({ balance: null, authorCreditThisPeriod: 7, spendThisPeriod: 0, topUpThisPeriod: 0 });
  });

  it('thrown errors become null per field', async () => {
    walletStatus.mockRejectedValue(new Error('x'));
    const thrower = { from() { throw new Error('y'); } } as unknown as SupabaseClient;
    const r = await getEconomySummary(thrower, { userId: 'u1', period: 'this_month', now: NOW });
    expect(r).toEqual({ balance: null, authorCreditThisPeriod: null, spendThisPeriod: null, topUpThisPeriod: null });
  });

  it('spend sums -delta of negative ai_generation and CONTENT_ORDER rows only', async () => {
    const calls: Call[] = [];
    const rows: Row[] = [
      { delta: -12, reference_type: 'ai_generation' },
      { delta: '-30', reference_type: 'CONTENT_ORDER' },
      { delta: 5, reference_type: 'ai_generation' }, // positive correction row is not spend
      { delta: -99, reference_type: 'admin_adjust' }, // other types never count
      { delta: 1000, reference_type: 'toss_topup' },
      { delta: 3, reference_type: 'toss_topup' },
      { delta: -4, reference_type: 'toss_topup' }, // negative top-up row is not a top-up
      { delta: 90 }, // CONTENT_SALE
      { delta: -27 }, // CONTENT_SALE refund
    ];
    const r = await getEconomySummary(ledgerClient(rows, calls), { userId: 'u1', period: '7d', now: NOW });
    expect(r).toEqual({ balance: 500, authorCreditThisPeriod: 63, spendThisPeriod: 42, topUpThisPeriod: 1003 });
    const spend = calls.find(isSpend)!;
    expect(spend.in).toEqual([['reference_type', ['ai_generation', 'CONTENT_ORDER']]]);
    expect(spend.lt).toEqual([['delta', 0], ['created_at', NOW.toISOString()]]);
    const topUp = calls.find(isTopUp)!;
    expect(topUp.gt).toEqual([['delta', 0]]);
    for (const c of calls) expect(c.gte).toEqual([['created_at', '2026-12-08T15:00:00.000Z']]);
  });

  it('30d and all use the same KST boundaries for every field', async () => {
    const calls: Call[] = [];
    await getEconomySummary(ledgerClient([], calls), { userId: 'u1', period: '30d', now: NOW });
    for (const c of calls) expect(c.gte).toEqual([['created_at', '2026-11-15T15:00:00.000Z']]);
    const all: Call[] = [];
    await getEconomySummary(ledgerClient([], all), { userId: 'u1', period: 'all', now: NOW });
    for (const c of all) expect(c.gte).toEqual([['created_at', '1970-01-01T00:00:00.000Z']]);
  });

  it("period 'all' authorCreditThisPeriod is the cumulative net CONTENT_SALE from 1970-01-01 to now", async () => {
    const calls: Call[] = [];
    const r = await getEconomySummary(ledgerClient([{ delta: 100 }, { delta: 50 }, { delta: -20 }], calls), { userId: 'u1', period: 'all', now: NOW });
    expect(r.authorCreditThisPeriod).toBe(130);
    const credit = calls.find(isCredit)!;
    expect(credit.gte).toEqual([['created_at', '1970-01-01T00:00:00.000Z']]);
    expect(credit.lt).toEqual([['created_at', NOW.toISOString()]]);
    expect(credit.lte).toEqual([]);
  });

  it('spend and top-up paginate explicitly too', async () => {
    const rows: Row[] = [
      ...Array.from({ length: 1500 }, () => ({ delta: -1, reference_type: 'ai_generation' })),
      ...Array.from({ length: 1200 }, () => ({ delta: 2, reference_type: 'toss_topup' })),
    ];
    const calls: Call[] = [];
    const r = await getEconomySummary(ledgerClient(rows, calls), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r.spendThisPeriod).toBe(1500);
    expect(r.topUpThisPeriod).toBe(2400);
    expect(calls.filter(isSpend).flatMap((c) => c.ranges)).toEqual([[0, 999], [1000, 1999]]);
    expect(calls.filter(isTopUp).flatMap((c) => c.ranges)).toEqual([[0, 999], [1000, 1999]]);
  });

  it('a failing spend read nulls only spend; a failing top-up read nulls only top-up', async () => {
    const spendFails = ledgerClient((call) => (isSpend(call)
      ? { data: null, error: { message: 'x' } }
      : { data: isCredit(call) ? [{ delta: 4 }] : [], error: null }));
    expect(await getEconomySummary(spendFails, { userId: 'u1', period: 'this_month', now: NOW }))
      .toEqual({ balance: 500, authorCreditThisPeriod: 4, spendThisPeriod: null, topUpThisPeriod: 0 });
    const topUpFails = ledgerClient((call) => (isTopUp(call)
      ? { data: null, error: { message: 'x' } }
      : { data: [], error: null }));
    expect(await getEconomySummary(topUpFails, { userId: 'u1', period: 'this_month', now: NOW }))
      .toEqual({ balance: 500, authorCreditThisPeriod: 0, spendThisPeriod: 0, topUpThisPeriod: null });
  });

  it('invalid spend delta nulls spend only', async () => {
    const r = await getEconomySummary(ledgerClient([{ delta: '-1.5', reference_type: 'ai_generation' }]), { userId: 'u1', period: 'this_month', now: NOW });
    expect(r.spendThisPeriod).toBeNull();
    expect(r.authorCreditThisPeriod).toBe(0);
  });
});
