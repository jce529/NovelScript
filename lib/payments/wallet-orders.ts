import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { WalletContentRefund, WalletOrder } from '@/components/settings/wallet-summary';
import { chapterLabel } from './format';
import { balanceForBundle, quoteRefund, type CreditedBundle } from './refund-policy';

type OrderRow = {
  order_id: string;
  amount_krw: number | string;
  token_amount: number | string;
  credited_at: string | null;
  failed_at: string | null;
  canceled_amount_krw: number | string;
  reclaimed_tokens: number | string;
  reclaim_shortfall_tokens: number | string;
};
type RequestRow = { order_id: string; status: string; response_note: string | null };

const LIMIT = 50;

/**
 * Own payments, newest first (RLS select_own). payment_orders has no created_at, so the dated rows
 * are the ones with a credit or failure time: two reads, merged. null = load failure.
 */
export async function loadWalletOrders(
  supabase: SupabaseClient,
  userId: string,
  balance: number | null,
  now: Date = new Date(),
): Promise<WalletOrder[] | null> {
  try {
    const read = (col: 'credited_at' | 'failed_at') =>
      supabase
        .from('payment_orders')
        .select('order_id, amount_krw, token_amount, credited_at, failed_at, canceled_amount_krw, reclaimed_tokens, reclaim_shortfall_tokens')
        .eq('user_id', userId)
        .not(col, 'is', null)
        .order(col, { ascending: false })
        .limit(LIMIT);
    const [done, failed, requests] = await Promise.all([
      read('credited_at'),
      read('failed_at'),
      supabase
        .from('payment_refund_requests')
        .select('order_id, status, response_note')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(LIMIT * 2),
    ]);
    if (done.error || failed.error || requests.error) return null;

    const latest = new Map<string, RequestRow>();
    for (const r of (requests.data ?? []) as RequestRow[]) if (!latest.has(r.order_id)) latest.set(r.order_id, r);

    // Newest first, so every bundle newer than a listed one is in this read.
    const bundles: CreditedBundle[] = ((done.data ?? []) as OrderRow[]).flatMap((r) =>
      r.credited_at
        ? [{
            orderId: r.order_id,
            tokenAmount: Number(r.token_amount),
            reclaimedTokens: Number(r.reclaimed_tokens),
            shortfallTokens: Number(r.reclaim_shortfall_tokens),
            creditedAt: r.credited_at,
          }]
        : [],
    );

    const rows: WalletOrder[] = [];
    for (const r of (done.data ?? []) as OrderRow[]) {
      if (!r.credited_at) continue;
      const amountKrw = Number(r.amount_krw);
      const tokenAmount = Number(r.token_amount);
      const canceledKrw = Number(r.canceled_amount_krw);
      const reclaimedTokens = Number(r.reclaimed_tokens);
      const request = latest.get(r.order_id);
      const pending = request?.status === 'requested';
      const quote = quoteRefund(
        { tokenAmount, amountKrw, canceledAmountKrw: canceledKrw, reclaimedTokens, shortfallTokens: Number(r.reclaim_shortfall_tokens), creditedAt: r.credited_at },
        balance === null ? null : balanceForBundle(r.order_id, bundles, balance),
        now,
      );
      // Nothing left to give back once the tokens are spent. An unreadable balance (null) keeps the button.
      const refundable = quote && (balance === null || quote.suggestedKrw > 0) ? quote.kind : null;
      rows.push({
        orderId: r.order_id,
        amountKrw,
        tokenAmount,
        at: r.credited_at,
        status: canceledKrw >= amountKrw ? 'canceled' : pending ? 'refund_requested' : canceledKrw > 0 ? 'partial_canceled' : 'done',
        canceledKrw,
        reclaimedTokens,
        refund: pending ? null : refundable,
        rejectedNote: request?.status === 'rejected' ? request.response_note : null,
      });
    }
    for (const r of (failed.data ?? []) as OrderRow[]) {
      if (r.failed_at && !r.credited_at) {
        rows.push({ orderId: r.order_id, amountKrw: Number(r.amount_krw), tokenAmount: Number(r.token_amount), at: r.failed_at, status: 'failed' });
      }
    }
    return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, LIMIT);
  } catch {
    return null;
  }
}

/** Own refunded chapters, newest first (0074, RLS select_own). null = load failure. */
export async function loadContentRefunds(supabase: SupabaseClient, userId: string): Promise<WalletContentRefund[] | null> {
  try {
    const { data, error } = await supabase
      .from('content_refunds')
      .select('id, work_title, chapter_title, chapter_number, tokens, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error) return null;
    return (data ?? []).map((r) => ({
      id: String(r.id),
      title: `${r.work_title} · ${chapterLabel(Number(r.chapter_number), r.chapter_title)}`,
      tokens: Number(r.tokens),
      at: String(r.created_at),
    }));
  } catch {
    return null;
  }
}
