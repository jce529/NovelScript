import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));

import { loadWalletOrders } from '@/lib/payments/wallet-orders';

const NOW = new Date('2026-12-24T00:00:00Z');
const ORDER = {
  order_id: 'ns_order_1', amount_krw: 1000, token_amount: 100, credited_at: '2026-12-22T00:00:00Z', failed_at: null,
  canceled_amount_krw: 0, reclaimed_tokens: 0, reclaim_shortfall_tokens: 0,
};

function fakeSupabase(orders: object | object[], requests: object[] = []) {
  return {
    from: (table: string) => {
      let failedRead = false;
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        not: (col: string) => { failedRead = col === 'failed_at'; return q; },
        limit: async () => ({ data: table === 'payment_refund_requests' ? requests : failedRead ? [] : [orders].flat(), error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

const refundOf = async (order: object, balance: number | null, requests: object[] = []) =>
  (await loadWalletOrders(fakeSupabase(order, requests), 'user-1', balance, NOW))?.[0].refund;

describe('loadWalletOrders refund button', () => {
  it('offers a refund while tokens are left', async () => {
    expect(await refundOf(ORDER, 100)).toBe('full');
    expect(await refundOf(ORDER, 17)).toBe('review');
  });

  it('hides the button when every token is spent', async () => {
    expect(await refundOf(ORDER, 0)).toBeNull();
  });

  it('hides the button after a partial cancel took back the last tokens', async () => {
    const order = { ...ORDER, canceled_amount_krw: 170, reclaimed_tokens: 17 };
    expect(await refundOf(order, 0)).toBeNull();
  });

  it('keeps the button when the balance could not be read', async () => {
    expect(await refundOf(ORDER, null)).toBe('review');
  });

  it('treats the oldest bundle as spent first', async () => {
    const spent = { ...ORDER, canceled_amount_krw: 170, reclaimed_tokens: 17 };
    const fresh = { ...ORDER, order_id: 'ns_order_2', credited_at: '2026-12-23T00:00:00Z' };
    const refunds = async (balance: number) =>
      (await loadWalletOrders(fakeSupabase([fresh, spent]), 'user-1', balance, NOW))?.map((o) => o.refund);
    // The new purchase must not bring back the button of the spent one.
    expect(await refunds(100)).toEqual(['full', null]);
    expect(await refunds(60)).toEqual(['review', null]);
    expect(await refunds(130)).toEqual(['full', 'review']);
    expect(await refunds(183)).toEqual(['full', 'full']);
  });

  it('hides the button while a request is open', async () => {
    expect(await refundOf(ORDER, 100, [{ order_id: 'ns_order_1', status: 'requested', response_note: null }])).toBeNull();
  });
});
