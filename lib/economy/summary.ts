import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { kstMonthUtcRange } from '@/lib/ai/usage';
import { getAiWalletStatus } from '@/lib/ai/wallet-status';

export type EconomyPeriod = 'this_month' | '7d' | '30d' | 'all';

/** Phase 31 extends this with spendThisPeriod / topUpThisPeriod. Each field is null when its own read failed. */
export type EconomySummary = {
  balance: number | null;
  authorCreditThisPeriod: number | null;
};

export const CONTENT_SALE_REFERENCE_TYPE = 'CONTENT_SALE';
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;

/** Single place for period -> [startUtc, endUtc(now)] so Phase 31 can refine/extend it. */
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

async function readAuthorCredit(supabase: SupabaseClient, userId: string, startUtc: string, endUtc: string): Promise<number | null> {
  try {
    let total = BigInt(0);
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await supabase
        .from('ledger_entries')
        .select('id, delta')
        .eq('wallet_id', userId)
        .eq('reference_type', CONTENT_SALE_REFERENCE_TYPE)
        .gte('created_at', startUtc)
        .lte('created_at', endUtc)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error || !Array.isArray(data)) return null;
      for (const row of data as { delta: unknown }[]) {
        const delta = parseDelta(row?.delta);
        if (delta === null) return null;
        total += delta;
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
 * (refund rows are negative and subtract). Errors null each field independently, never 0.
 */
export async function getEconomySummary(
  supabase: SupabaseClient,
  input: { userId: string; period: EconomyPeriod; now?: Date },
): Promise<EconomySummary> {
  const { startUtc, endUtc } = economyPeriodRange(input.period, input.now);
  const [balance, authorCreditThisPeriod] = await Promise.all([
    readBalance(supabase, input.userId),
    readAuthorCredit(supabase, input.userId, startUtc, endUtc),
  ]);
  return { balance, authorCreditThisPeriod };
}
