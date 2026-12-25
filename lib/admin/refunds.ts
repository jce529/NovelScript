import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { withAdminAction, type AdminAuthDeps } from '@/lib/admin/auth';
import type { AdminResult } from '@/lib/admin/types';
import { balanceForBundle, quoteRefund, REFUND_REASON_MAX, type CreditedBundle, type RefundQuote } from '@/lib/payments/refund-policy';
import { settleTopupOrder } from '@/lib/payments/settle';

/** Refund queue (BUG-02). The operator cancels in the Toss console; nothing here moves money. */

export type RefundQueueItem = {
  id: string;
  orderId: string;
  reason: string | null;
  requestedAt: string;
  paidAt: string | null;
  tokenAmount: number;
  amountKrw: number;
  canceledAmountKrw: number;
  balance: number;
  quote: RefundQuote | null;
};
export type ShortfallOrder = { orderId: string; canceledAmountKrw: number; shortfallTokens: number; canceledAt: string | null };

const LIST_LIMIT = 50;
const PAGE_SIZE = 1000;
const ORDER_COLUMNS =
  'order_id, amount_krw, token_amount, credited_at, canceled_amount_krw, reclaimed_tokens, reclaim_shortfall_tokens';

/** Credited orders of these users since `since`. Paged: a cut list would overstate the refund. */
async function loadBundles(admin: SupabaseClient, userIds: string[], since: string): Promise<Map<string, CreditedBundle[]>> {
  const byUser = new Map<string, CreditedBundle[]>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from('payment_orders')
      .select('order_id, user_id, token_amount, credited_at, reclaimed_tokens, reclaim_shortfall_tokens')
      .in('user_id', userIds)
      .gte('credited_at', since)
      .order('order_id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error('admin_refunds_unavailable');
    for (const o of data ?? []) {
      const list = byUser.get(String(o.user_id)) ?? [];
      list.push({
        orderId: String(o.order_id),
        tokenAmount: Number(o.token_amount),
        reclaimedTokens: Number(o.reclaimed_tokens),
        shortfallTokens: Number(o.reclaim_shortfall_tokens),
        creditedAt: String(o.credited_at),
      });
      byUser.set(String(o.user_id), list);
    }
    if ((data?.length ?? 0) < PAGE_SIZE) return byUser;
  }
}

/** Caller must pass the client returned by requireAdminPage. Throws on a load failure. */
export async function loadRefundQueue(
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<{ requests: RefundQueueItem[]; shortfalls: ShortfallOrder[] }> {
  const [open, short] = await Promise.all([
    admin
      .from('payment_refund_requests')
      .select(`id, user_id, reason, created_at, payment_orders!inner(${ORDER_COLUMNS})`)
      .eq('status', 'requested')
      .order('created_at', { ascending: true })
      .limit(LIST_LIMIT),
    admin
      .from('payment_orders')
      .select('order_id, canceled_amount_krw, reclaim_shortfall_tokens, last_canceled_at')
      .gt('reclaim_shortfall_tokens', 0)
      .order('last_canceled_at', { ascending: false })
      .limit(LIST_LIMIT),
  ]);
  if (open.error || short.error) throw new Error('admin_refunds_unavailable');

  type Order = Record<string, number | string | null>;
  const rows = (open.data ?? []) as unknown as {
    id: string; user_id: string; reason: string | null; created_at: string; payment_orders: Order;
  }[];
  const balances = new Map<string, number>();
  let bundles = new Map<string, CreditedBundle[]>();
  if (rows.length) {
    const userIds = [...new Set(rows.map((r) => r.user_id))];
    const paid = rows.flatMap((r) => (typeof r.payment_orders.credited_at === 'string' ? [r.payment_orders.credited_at] : []));
    const oldest = paid.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
    const [wallets, credited] = await Promise.all([
      admin.from('wallets').select('id, balance').in('id', userIds),
      oldest ? loadBundles(admin, userIds, oldest) : bundles,
    ]);
    bundles = credited;
    if (wallets.error) throw new Error('admin_refunds_unavailable');
    for (const w of wallets.data ?? []) balances.set(String(w.id), Number(w.balance));
  }

  return {
    requests: rows.map((r) => {
      const o = r.payment_orders;
      const tokenAmount = Number(o.token_amount);
      const amountKrw = Number(o.amount_krw);
      const canceledAmountKrw = Number(o.canceled_amount_krw);
      const paidAt = typeof o.credited_at === 'string' ? o.credited_at : null;
      const balance = balances.get(r.user_id) ?? 0;
      return {
        id: r.id,
        orderId: String(o.order_id),
        reason: r.reason,
        requestedAt: r.created_at,
        paidAt,
        tokenAmount,
        amountKrw,
        canceledAmountKrw,
        balance,
        // Judged at request time so a slow review never costs the user the 7-day window.
        quote: paidAt
          ? quoteRefund(
              { tokenAmount, amountKrw, canceledAmountKrw, reclaimedTokens: Number(o.reclaimed_tokens), shortfallTokens: Number(o.reclaim_shortfall_tokens), creditedAt: paidAt },
              balanceForBundle(String(o.order_id), bundles.get(r.user_id) ?? [], balance),
              new Date(Math.min(Date.parse(r.created_at), now.getTime())),
            )
          : null,
      };
    }),
    shortfalls: (short.data ?? []).map((o) => ({
      orderId: String(o.order_id),
      canceledAmountKrw: Number(o.canceled_amount_krw),
      shortfallTokens: Number(o.reclaim_shortfall_tokens),
      canceledAt: o.last_canceled_at as string | null,
    })),
  };
}

const rejectSchema = z.object({ requestId: z.uuid(), note: z.string().trim().min(1).max(REFUND_REASON_MAX) });

export function rejectRefundRequest(input: unknown, deps?: AdminAuthDeps): Promise<AdminResult<null>> {
  return withAdminAction<null>(async ({ actor, admin }) => {
    const parsed = rejectSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: 'validation_failed' };
    const { data, error } = await admin
      .from('payment_refund_requests')
      .update({ status: 'rejected', response_note: parsed.data.note, resolved_at: new Date().toISOString(), resolved_by: actor.userId })
      .eq('id', parsed.data.requestId)
      .eq('status', 'requested')
      .select('id');
    if (error) return { ok: false, error: 'unavailable' };
    return data?.length ? { ok: true, data: null } : { ok: false, error: 'conflict' };
  }, deps);
}

const checkSchema = z.object({ orderId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/) });

/** Re-reads Toss and settles the order, for a cancel whose webhook never arrived. Never cancels anything. */
export function checkTossCancel(input: unknown, deps?: AdminAuthDeps): Promise<AdminResult<{ canceledAmountKrw: number }>> {
  return withAdminAction<{ canceledAmountKrw: number }>(async ({ admin }) => {
    const parsed = checkSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: 'validation_failed' };
    const result = await settleTopupOrder(admin, parsed.data.orderId);
    if (result.kind !== 'settled') return { ok: false, error: 'unavailable' };
    return { ok: true, data: { canceledAmountKrw: result.canceledAmountKrw } };
  }, deps);
}
