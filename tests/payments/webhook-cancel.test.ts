import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', async () => {
  const { fakeWebhookDb } = await import('@/tests/helpers/toss');
  return { createAdminClient: () => fakeWebhookDb.client() };
});

import { POST } from '@/app/api/payments/toss/webhook/route';
import { quoteRefund, type RefundOrder } from '@/lib/payments/refund-policy';
import { fakeWebhookDb, installTossFetch, tossPayment, webhookBody, webhookRequest } from '@/tests/helpers/toss';

const send = () => POST(webhookRequest(webhookBody()));
const partial = (balanceAmount: unknown) => ({ body: tossPayment({ status: 'PARTIAL_CANCELED', balanceAmount }) });
const canceled = { body: tossPayment({ status: 'CANCELED', balanceAmount: 0 }) };

// What the route sends to settle_topup_order. The SQL itself is proven in topup-cancel.database.test.ts.
describe('Toss webhook cancel handling', () => {
  beforeEach(() => {
    fakeWebhookDb.reset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const sent = () => fakeWebhookDb.state.rpcCalls.map((c) => c.args.p_canceled_amount_krw);

  it('a full cancel of a credited order sends the whole amount and takes the tokens back', async () => {
    const order = fakeWebhookDb.seedOrder();
    installTossFetch({ body: tossPayment() }, canceled);
    await send();
    expect((await send()).status).toBe(200);
    expect(sent()).toEqual([0, 2850]);
    expect(fakeWebhookDb.state.balances.get(order.user_id)).toBe(0);
  });

  it('a partial cancel sends totalAmount - balanceAmount', async () => {
    const order = fakeWebhookDb.seedOrder();
    installTossFetch({ body: tossPayment() }, partial(1900));
    await send();
    await send();
    expect(sent()).toEqual([0, 950]);
    expect(fakeWebhookDb.state.balances.get(order.user_id)).toBe(200);
  });

  it.each([undefined, '1900', -1, 2851, 1.5])('retries a partial cancel with an unusable balance (%s)', async (left) => {
    fakeWebhookDb.seedOrder();
    installTossFetch(partial(left));
    expect((await send()).status).toBe(500);
    expect(sent()).toEqual([]);
  });

  it('does not reclaim when a forged body claims a cancel but Toss says DONE', async () => {
    const order = fakeWebhookDb.seedOrder();
    installTossFetch({ body: tossPayment() });
    await POST(webhookRequest(webhookBody({ status: 'CANCELED', balanceAmount: 0 })));
    expect(sent()).toEqual([0]);
    expect(fakeWebhookDb.state.balances.get(order.user_id)).toBe(300);
  });
});

describe('quoteRefund (provisional terms)', () => {
  const now = new Date('2026-12-24T00:00:00Z');
  const order: RefundOrder = {
    tokenAmount: 300, amountKrw: 2850, canceledAmountKrw: 0, reclaimedTokens: 0, shortfallTokens: 0, creditedAt: '2026-12-20T00:00:00Z',
  };
  it('full within 7 days while the balance still covers the bundle', () => {
    expect(quoteRefund(order, 300, now)).toEqual({ kind: 'full', suggestedKrw: 2850 });
    expect(quoteRefund({ ...order, creditedAt: '2026-12-17T00:00:00Z' }, 300, now)?.kind).toBe('full');
    expect(quoteRefund({ ...order, creditedAt: '2026-12-16T23:59:59Z' }, 300, now)).toEqual({ kind: 'review', suggestedKrw: 2850 });
  });
  it('suggests the share that is still unspent', () => {
    expect(quoteRefund(order, 120, now)).toEqual({ kind: 'review', suggestedKrw: 1140 });
    expect(quoteRefund(order, 0, now)).toEqual({ kind: 'review', suggestedKrw: 0 });
    expect(quoteRefund(order, null, now)?.kind).toBe('review');
  });
  it('counts earlier partial cancels and ends after a full cancel', () => {
    expect(quoteRefund({ ...order, canceledAmountKrw: 950, reclaimedTokens: 100 }, 200, now)?.suggestedKrw).toBe(1900);
    expect(quoteRefund({ ...order, canceledAmountKrw: 2850, reclaimedTokens: 300 }, 0, now)).toBeNull();
  });
});
