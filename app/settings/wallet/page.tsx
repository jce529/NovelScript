import { WalletSummary, type WalletOrder } from '@/components/settings/wallet-summary';
import { getEconomySummary } from '@/lib/economy/summary';
import { getSettingsViewer } from '@/lib/settings/viewer';
import type { SupabaseClient } from '@supabase/supabase-js';

export const metadata = { title: '지갑 · 설정' };

type OrderRow = { order_id: string; amount_krw: number | string; token_amount: number | string; credited_at: string | null; failed_at: string | null };

/**
 * payment_orders has no created_at, so the dated rows are the ones with a credit or failure time.
 * Two own-row reads (RLS select_own) merged and cut to 3.
 */
async function loadRecentOrders(supabase: SupabaseClient, userId: string): Promise<WalletOrder[] | null> {
  try {
    const read = (col: 'credited_at' | 'failed_at') =>
      supabase
        .from('payment_orders')
        .select('order_id, amount_krw, token_amount, credited_at, failed_at')
        .eq('user_id', userId)
        .not(col, 'is', null)
        .order(col, { ascending: false })
        .limit(3);
    const [done, failed] = await Promise.all([read('credited_at'), read('failed_at')]);
    if (done.error || failed.error) return null;
    const rows: WalletOrder[] = [];
    for (const r of (done.data ?? []) as OrderRow[]) {
      if (r.credited_at) rows.push({ orderId: r.order_id, amountKrw: Number(r.amount_krw), tokenAmount: Number(r.token_amount), at: r.credited_at, status: 'done' });
    }
    for (const r of (failed.data ?? []) as OrderRow[]) {
      if (r.failed_at && !r.credited_at) rows.push({ orderId: r.order_id, amountKrw: Number(r.amount_krw), tokenAmount: Number(r.token_amount), at: r.failed_at, status: 'failed' });
    }
    rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return rows.slice(0, 3);
  } catch {
    return null;
  }
}

/** 32-05 (D-09): wallet summary under the settings shell (h2 cards only). */
export default async function SettingsWalletPage() {
  const { supabase, user, role } = await getSettingsViewer();
  const empty = { balance: null, authorCreditThisPeriod: null, spendThisPeriod: null, topUpThisPeriod: null };
  const [month, all, orders] = await Promise.all([
    getEconomySummary(supabase, { userId: user.id, period: 'this_month' }).catch(() => empty),
    role === 'writer'
      ? getEconomySummary(supabase, { userId: user.id, period: 'all' }).catch(() => empty)
      : Promise.resolve(empty),
    loadRecentOrders(supabase, user.id),
  ]);

  return (
    <WalletSummary
      role={role}
      balance={month.balance}
      spendThisMonth={month.spendThisPeriod}
      authorCreditTotal={all.authorCreditThisPeriod}
      orders={orders}
    />
  );
}
