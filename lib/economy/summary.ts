import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { kstMonthUtcRange } from '@/lib/ai/usage';
import { getAiWalletStatus } from '@/lib/ai/wallet-status';
import { AI_GENERATION_REFERENCE_TYPE } from '@/lib/ai/paid-generation';
import { TOPUP_REFERENCE_TYPE } from '@/lib/payments/tiers';

export type EconomyPeriod = 'this_month' | '7d' | '30d' | 'all';

/** Each field is null when its own read failed (never 0 on failure). */
export type EconomySummary = {
  balance: number | null;
  authorCreditThisPeriod: number | null;
  /** 31 (HUB-04): wallet spend = -delta of own negative ai_generation / CONTENT_ORDER rows. BYOK has no ledger rows. */
  spendThisPeriod: number | null;
  /** 31 (HUB-04): top-ups = positive toss_topup deltas. */
  topUpThisPeriod: number | null;
};

export const CONTENT_SALE_REFERENCE_TYPE = 'CONTENT_SALE';
export const CONTENT_ORDER_REFERENCE_TYPE = 'CONTENT_ORDER';
/** Tokens returned to a buyer of a blinded chapter (0074). Not netted against spend. */
export const CONTENT_REFUND_REFERENCE_TYPE = 'CONTENT_REFUND';
/** Ledger reference types that count as spend (D-05). Add image generation here when it exists. */
export const SPEND_REFERENCE_TYPES = [AI_GENERATION_REFERENCE_TYPE, CONTENT_ORDER_REFERENCE_TYPE] as const;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;

/** Single place for period -> half-open [startUtc, endUtc(now)) shared by summary, 31 screens and the 0065 RPC. */
export function economyPeriodRange(period: EconomyPeriod, now: Date = new Date()): { startUtc: string; endUtc: string } {
  const endUtc = now.toISOString();
  switch (period) {
    case 'this_month':
      return { startUtc: kstMonthUtcRange(now).startUtc, endUtc };
    case '7d':
    case '30d': {
      const days = period === '7d' ? 7 : 30;
      const kst = new Date(now.getTime() + KST_OFFSET_MS);
      const todayKstMidnightUtc = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), -9);
      return { startUtc: new Date(todayKstMidnightUtc - (days - 1) * DAY_MS).toISOString(), endUtc };
    }
    case 'all':
      return { startUtc: new Date(0).toISOString(), endUtc };
  }
}

function parseDelta(value: unknown): bigint | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? BigInt(value) : null;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return BigInt(value.trim());
  return null;
}

async function readBalance(supabase: SupabaseClient, userId: string): Promise<number | null> {
  try {
    const status = await getAiWalletStatus(supabase, userId);
    return status.ok ? status.balance : null;
  } catch {
    return null;
  }
}

type LedgerSumKind = 'credit' | 'spend' | 'topUp';

/**
 * Paginated BigInt sum over the caller's own ledger rows (RLS ledger_entries_select_own) in [startUtc, endUtc)
 * (half-open, the same bounds the 0065 RPC uses).
 * credit: net CONTENT_SALE (refund rows negative), spend: -delta of negative spend rows, topUp: positive top-ups.
 */
async function sumLedger(
  supabase: SupabaseClient,
  userId: string,
  startUtc: string,
  endUtc: string,
  kind: LedgerSumKind,
): Promise<number | null> {
  try {
    let total = BigInt(0);
    for (let from = 0; ; from += PAGE_SIZE) {
      let query = supabase
        .from('ledger_entries')
        .select('id, delta')
        .eq('wallet_id', userId);
      if (kind === 'credit') query = query.eq('reference_type', CONTENT_SALE_REFERENCE_TYPE);
      if (kind === 'spend') query = query.in('reference_type', [...SPEND_REFERENCE_TYPES]).lt('delta', 0);
      if (kind === 'topUp') query = query.eq('reference_type', TOPUP_REFERENCE_TYPE).gt('delta', 0);
      const { data, error } = await query
        .gte('created_at', startUtc)
        .lt('created_at', endUtc)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error || !Array.isArray(data)) return null;
      for (const row of data as { delta: unknown }[]) {
        const delta = parseDelta(row?.delta);
        if (delta === null) return null;
        total += kind === 'spend' ? -delta : delta;
      }
      if (data.length < PAGE_SIZE) break;
    }
    const result = Number(total);
    return Number.isSafeInteger(result) ? result : null;
  } catch {
    return null;
  }
}

/**
 * Owner economy summary using the caller's RLS session client only (no admin client, no RPC, no order_items).
 * Balance goes through getAiWalletStatus; author credit is the net CONTENT_SALE ledger delta for the period
 * (refund rows are negative and subtract); spend / top-up (31) are ledger sums of the same window. Errors null
 * each field independently, never 0. `period: 'all'` is the cumulative author credit ([1970-01-01, now)) that the
 * 31 earnings `누적` KPI and the 32 wallet use.
 */
export async function getEconomySummary(
  supabase: SupabaseClient,
  input: { userId: string; period: EconomyPeriod; now?: Date },
): Promise<EconomySummary> {
  const { startUtc, endUtc } = economyPeriodRange(input.period, input.now);
  const [balance, authorCreditThisPeriod, spendThisPeriod, topUpThisPeriod] = await Promise.all([
    readBalance(supabase, input.userId),
    sumLedger(supabase, input.userId, startUtc, endUtc, 'credit'),
    sumLedger(supabase, input.userId, startUtc, endUtc, 'spend'),
    sumLedger(supabase, input.userId, startUtc, endUtc, 'topUp'),
  ]);
  return { balance, authorCreditThisPeriod, spendThisPeriod, topUpThisPeriod };
}
