import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, createTestUser, deleteTestUserStrict, pgPool, signedInClient } from '../helpers/db';

// Real SQL proof of 0071 (BUG-02). Runs only where 0071 is applied: the disposable DB.
describe.skipIf(!process.env.SUPABASE_DB_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)('settle_topup_order (real DB)', () => {
  const sql = pgPool(8);
  let user: Awaited<ReturnType<typeof createTestUser>>;
  let other: Awaited<ReturnType<typeof createTestUser>>;

  beforeAll(async () => {
    [user, other] = await Promise.all([createTestUser(), createTestUser()]);
  });
  afterAll(async () => {
    const ids = [user?.id, other?.id].filter(Boolean) as string[];
    if (ids.length) {
      await sql`delete from payment_orders where user_id in ${sql(ids)}`;
      await sql`delete from ledger_entries where wallet_id in ${sql(ids)}`;
      for (const id of ids) await deleteTestUserStrict(id);
    }
    await sql.end();
  });

  const settle = async (orderId: string, canceled: number) =>
    (await sql`select settle_topup_order(${orderId}, ${canceled}) as r`)[0].r as Record<string, unknown>;
  const balance = async () => Number((await sql`select balance from wallets where id = ${user.id}`)[0].balance);
  const setBalance = (n: number) => sql`update wallets set balance = ${n} where id = ${user.id}`;
  const order = async (id: string) => (await sql`select * from payment_orders where order_id = ${id}`)[0];
  const deltas = async (id: string) =>
    (await sql`select delta from ledger_entries where wallet_id = ${user.id}
      and (reference_id = ${id} or reference_id like ${id + ':%'}) order by id`).map((r) => Number(r.delta));
  /** 5,000원 = 550토큰, wallet reset to 0. */
  async function newOrder(amount = 5000, tokens = 550) {
    const id = `ns_${randomUUID()}`;
    await setBalance(0);
    await sql`insert into payment_orders(order_id, user_id, tier_id, amount_krw, token_amount)
      values (${id}, ${user.id}, 't550', ${amount}, ${tokens})`;
    return id;
  }

  it('full cancel takes everything back once, however often it is delivered', async () => {
    const id = await newOrder();
    await settle(id, 0);
    expect(await balance()).toBe(550);
    for (let i = 0; i < 3; i += 1) await settle(id, 5000);
    expect(await balance()).toBe(0);
    expect(await deltas(id)).toEqual([550, -550]);
    expect(await order(id)).toMatchObject({ canceled_amount_krw: 5000, reclaimed_tokens: '550', reclaim_shortfall_tokens: '0' });
  });

  it('partial cancels reclaim the canceled share; rounding favors the user until the last won', async () => {
    const id = await newOrder(2850, 100);
    await settle(id, 0);
    await settle(id, 1000); // 35.08 -> 35
    expect(await balance()).toBe(65);
    await settle(id, 2000); // 70.17 -> 70
    expect(await balance()).toBe(30);
    await settle(id, 2850);
    expect(await balance()).toBe(0);
    expect(await deltas(id)).toEqual([100, -35, -35, -30]);
  });

  it('reordered deliveries: an older or DONE read never undoes a cancel or credits again', async () => {
    const id = await newOrder();
    await settle(id, 0);
    await settle(id, 3000);
    await settle(id, 2000);
    await settle(id, 0);
    expect(await balance()).toBe(220);
    expect(await deltas(id)).toEqual([550, -330]);
  });

  it('a full cancel seen before the credit means no credit, even when a stale DONE follows', async () => {
    const id = await newOrder();
    await settle(id, 5000);
    await settle(id, 0);
    expect(await balance()).toBe(0);
    expect(await deltas(id)).toEqual([]);
    expect((await order(id)).credited_at).toBeNull();
  });

  it('a partial cancel seen first credits the bundle and takes the canceled share', async () => {
    const id = await newOrder();
    await settle(id, 2000);
    expect(await balance()).toBe(330);
    expect(await deltas(id)).toEqual([550, -220]);
  });

  it('spent tokens: takes what is left, records the rest, and never touches later balance', async () => {
    const id = await newOrder();
    await settle(id, 0);
    await setBalance(100);
    expect(await settle(id, 5000)).toMatchObject({ reclaimedNow: 100, shortfallNow: 450 });
    expect(await balance()).toBe(0);
    await setBalance(1000);
    await settle(id, 5000);
    expect(await balance()).toBe(1000);
    expect(await order(id)).toMatchObject({ reclaimed_tokens: '100', reclaim_shortfall_tokens: '450' });
  });

  it('nothing left: no ledger row, whole amount recorded as shortfall', async () => {
    const id = await newOrder();
    await settle(id, 0);
    await setBalance(0);
    await settle(id, 5000);
    expect(await deltas(id)).toEqual([550]);
    expect((await order(id)).reclaim_shortfall_tokens).toBe('550');
  });

  it('credit, partial and full cancels racing on separate connections converge', async () => {
    for (let round = 0; round < 5; round += 1) {
      const id = await newOrder();
      await Promise.all([0, 5000, 2000, 0, 5000, 2000].map((c) => settle(id, c)));
      expect(await balance()).toBe(0);
      expect((await deltas(id)).reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it('rejects amounts outside the order and an unknown order', async () => {
    const id = await newOrder();
    await expect(settle(id, 5001)).rejects.toThrow('invalid_canceled_amount');
    await expect(settle(id, -1)).rejects.toThrow('invalid_canceled_amount');
    await expect(settle('ns_missing_order', 0)).rejects.toThrow('topup_order_not_found');
  });

  it('refund request: own credited order only, one open at a time, completed by the cancel', async () => {
    const admin = adminClient();
    const request = (userId: string, orderId: string, reason: string) =>
      admin.rpc('request_topup_refund', { p_user_id: userId, p_order_id: orderId, p_reason: reason });
    const id = await newOrder();
    expect((await request(user.id, id, '')).error?.message).toContain('refund_not_available');
    await settle(id, 0);
    expect((await request(other.id, id, '')).error?.message).toContain('topup_order_not_found');
    const [a, b] = await Promise.all([request(user.id, id, '  잘못 눌렀어요 '), request(user.id, id, 'x')]);
    expect(a.error ?? b.error).toBeNull();
    expect(a.data).toBe(b.data);
    await settle(id, 0);
    const read = async () => await sql`select status from payment_refund_requests where order_id = ${id}`;
    expect((await read()).map((r) => r.status)).toEqual(['requested']);
    await settle(id, 5000);
    expect((await read()).map((r) => r.status)).toEqual(['completed']);
    expect((await request(user.id, id, '')).error?.message).toContain('refund_not_available');
  });

  it('users read only their own request, without the operator id, and cannot call the functions or write', async () => {
    const id = await newOrder();
    await settle(id, 0);
    await adminClient().rpc('request_topup_refund', { p_user_id: user.id, p_order_id: id, p_reason: '' });
    const [mine, theirs] = await Promise.all([signedInClient(user), signedInClient(other)]);
    const read = (c: typeof mine) => c.from('payment_refund_requests').select('order_id, status, response_note').eq('order_id', id);
    expect((await read(mine)).data).toHaveLength(1);
    expect((await read(theirs)).data).toHaveLength(0);
    expect((await mine.from('payment_refund_requests').select('resolved_by')).error).not.toBeNull();
    expect((await mine.from('payment_refund_requests').insert({ order_id: id, user_id: user.id })).error).not.toBeNull();
    expect((await mine.rpc('settle_topup_order', { p_order_id: id, p_canceled_amount_krw: 0 })).error).not.toBeNull();
    expect((await mine.rpc('request_topup_refund', { p_user_id: user.id, p_order_id: id, p_reason: '' })).error).not.toBeNull();
  });
});
