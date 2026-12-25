// Provisional refund terms (2026-12-24 decision, pending legal review). Client-safe, no DB imports.
// Classification only: the operator decides and cancels in Toss.

export const REFUND_WINDOW_DAYS = 7;
export const REFUND_REASON_MAX = 500;

export type RefundOrder = {
  tokenAmount: number;
  amountKrw: number;
  canceledAmountKrw: number;
  reclaimedTokens: number;
  shortfallTokens: number;
  creditedAt: string;
};

export type RefundQuote = {
  /** full: within the window and nothing spent. review: the operator looks at it. */
  kind: 'full' | 'review';
  /** KRW that matches the tokens still in the wallet; the most to cancel without a shortfall. */
  suggestedKrw: number;
};

export type CreditedBundle = Pick<RefundOrder, 'tokenAmount' | 'reclaimedTokens' | 'shortfallTokens' | 'creditedAt'> & {
  orderId: string;
};

/**
 * Balance that can belong to one bundle. The wallet has one balance, so bundles are spent oldest first
 * (2026-12-25 decision): what is left belongs to the newer bundles before this one.
 * `bundles` must hold every credited bundle of the same user that is newer than this one.
 */
export function balanceForBundle(orderId: string, bundles: CreditedBundle[], balance: number): number {
  const own = bundles.find((b) => b.orderId === orderId);
  if (!own) return balance;
  const at = Date.parse(own.creditedAt);
  const newer = bundles
    .filter((b) => {
      const other = Date.parse(b.creditedAt);
      return other > at || (other === at && b.orderId > orderId);
    })
    .reduce((sum, b) => sum + Math.max(0, b.tokenAmount - b.reclaimedTokens - b.shortfallTokens), 0);
  return Math.max(0, balance - newer);
}

/** null when nothing is left to refund. `balance` is the part that can belong to this order (balanceForBundle). */
export function quoteRefund(order: RefundOrder, balance: number | null, now: Date = new Date()): RefundQuote | null {
  const leftKrw = order.amountKrw - order.canceledAmountKrw;
  if (leftKrw <= 0) return null;
  const leftTokens = order.tokenAmount - order.reclaimedTokens - order.shortfallTokens;
  const usable = Math.max(0, Math.min(balance ?? 0, leftTokens));
  const unspent = leftTokens > 0 && usable === leftTokens;
  const inWindow = now.getTime() - Date.parse(order.creditedAt) <= REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return {
    kind: unspent && inWindow ? 'full' : 'review',
    suggestedKrw: unspent ? leftKrw : leftTokens > 0 ? Math.floor((leftKrw * usable) / leftTokens) : 0,
  };
}
