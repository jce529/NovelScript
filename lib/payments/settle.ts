import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { getPaymentByOrderId } from '@/lib/payments/toss';

/**
 * Brings one top-up order in line with Toss (BUG-02). Shared by the webhook and the admin
 * "토스 취소 확인" button. Toss is always re-queried with the secret key; nothing from a webhook
 * body is trusted beyond the order ID. settle_topup_order (0071) then credits and reclaims under
 * one order lock, so repeated, concurrent or reordered calls converge on the same ledger.
 */

export type SettleResult =
  /** Ledger matches the Toss state that was read. */
  | { kind: 'settled'; canceledAmountKrw: number }
  /** Nothing to do, now or on retry (unknown order, unpaid status, mismatched payment). */
  | { kind: 'ignored'; reason: string }
  /** Transient or unreadable state: the caller should try again. */
  | { kind: 'retry'; reason: string };

type OrderRow = { order_id: string; amount_krw: number | string };

/** Server-side operational log. Never pass secrets, paymentKey or raw bodies here. */
function logIssue(level: 'warn' | 'error', reason: string, details: Record<string, unknown> = {}) {
  console[level]('[payments/toss/settle]', { reason, ...details });
}

/** Cumulative canceled KRW, or null when the payment reports a cancel without a usable balance. */
function readCanceledAmount(payment: Record<string, unknown>, amountKrw: number): number | null {
  if (payment.status === 'DONE') return 0;
  if (payment.status === 'CANCELED') return amountKrw;
  // totalAmount keeps the original price after a cancel; balanceAmount is what is left.
  const left = payment.balanceAmount;
  if (typeof left !== 'number' || !Number.isSafeInteger(left) || left < 0 || left > amountKrw) return null;
  return amountKrw - left;
}

const PAID_STATUSES = ['DONE', 'PARTIAL_CANCELED', 'CANCELED'];

export async function settleTopupOrder(admin: SupabaseClient, orderId: string): Promise<SettleResult> {
  const { data, error } = await admin
    .from('payment_orders')
    .select('order_id,amount_krw')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) {
    logIssue('error', 'order_lookup_failed', { orderId });
    return { kind: 'retry', reason: 'order_lookup_failed' };
  }
  const order = data as OrderRow | null;
  if (!order) {
    logIssue('warn', 'unknown_order', { orderId });
    return { kind: 'ignored', reason: 'unknown_order' };
  }
  const amountKrw = Number(order.amount_krw);

  let lookup: Awaited<ReturnType<typeof getPaymentByOrderId>>;
  try {
    lookup = await getPaymentByOrderId(order.order_id);
  } catch {
    logIssue('error', 'toss_lookup_unreachable', { orderId });
    return { kind: 'retry', reason: 'toss_lookup_unreachable' };
  }
  if (!lookup.ok) {
    if (lookup.code === 'NOT_FOUND_PAYMENT') {
      logIssue('warn', 'toss_payment_not_found', { orderId });
      return { kind: 'ignored', reason: 'toss_payment_not_found' };
    }
    logIssue('error', 'toss_lookup_failed', { orderId, code: lookup.code });
    return { kind: 'retry', reason: 'toss_lookup_failed' };
  }

  const payment = lookup.payment;
  if (payment.orderId !== order.order_id) {
    logIssue('error', 'toss_order_mismatch', { orderId });
    return { kind: 'ignored', reason: 'toss_order_mismatch' };
  }
  if (!PAID_STATUSES.includes(String(payment.status))) return { kind: 'ignored', reason: 'not_paid' };
  if (typeof payment.totalAmount !== 'number' || payment.totalAmount !== amountKrw) {
    logIssue('error', 'amount_mismatch', {
      orderId,
      expected: amountKrw,
      received: typeof payment.totalAmount === 'number' ? payment.totalAmount : null,
    });
    return { kind: 'ignored', reason: 'amount_mismatch' };
  }
  const canceledAmountKrw = readCanceledAmount(payment, amountKrw);
  if (canceledAmountKrw === null) {
    // Retry keeps the failed delivery visible in Toss instead of silently leaving tokens behind.
    logIssue('error', 'invalid_cancel_balance', { orderId });
    return { kind: 'retry', reason: 'invalid_cancel_balance' };
  }

  const { data: settled, error: rpcError } = await admin.rpc('settle_topup_order', {
    p_order_id: order.order_id,
    p_canceled_amount_krw: canceledAmountKrw,
  });
  if (rpcError) {
    logIssue('error', 'settle_failed', { orderId });
    return { kind: 'retry', reason: 'settle_failed' };
  }
  const result = settled as { canceledAmountKrw?: unknown; shortfallNow?: unknown } | null;
  if (Number(result?.shortfallNow) > 0) {
    logIssue('warn', 'reclaim_shortfall', { orderId, tokens: Number(result?.shortfallNow) });
  }
  return { kind: 'settled', canceledAmountKrw: Number(result?.canceledAmountKrw ?? canceledAmountKrw) };
}
