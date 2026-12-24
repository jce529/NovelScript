import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminAuthDeps } from '../../lib/admin/auth';
import { loadBlindedRefundGroups, refundBlindedChapter } from '../../lib/admin/blinded-refunds';
import { loadContentRefunds } from '../../lib/payments/wallet-orders';
import { adminClient, createTestUser, deleteTestUserStrict, pgPool, signedInClient } from '../helpers/db';

// Real SQL proof of 0074 (BUG-03): needs 0072. Runs only on the disposable DB.
describe.skipIf(!process.env.SUPABASE_DB_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)('blinded chapter refund (real DB)', () => {
  const sql = pgPool(6);
  type User = Awaited<ReturnType<typeof createTestUser>>;
  let author: User, buyerA: User, buyerB: User, operator: User;
  let a: SupabaseClient, b: SupabaseClient;
  const PRICE = 10; // author share 9

  beforeAll(async () => {
    [author, buyerA, buyerB, operator] = await Promise.all([createTestUser(), createTestUser(), createTestUser(), createTestUser()]);
    [a, b] = await Promise.all([signedInClient(buyerA), signedInClient(buyerB)]);
  }, 60_000);

  afterAll(async () => {
    const ids = [author, buyerA, buyerB, operator].filter(Boolean).map((u) => u.id);
    if (ids.length) {
      await sql`delete from content_refunds where user_id in ${sql(ids)}`;
      await sql`delete from entitlements where user_id in ${sql(ids)}`;
      await sql`delete from order_items where order_id in (select id from orders where user_id in ${sql(ids)})`;
      await sql`delete from orders where user_id in ${sql(ids)}`;
      await sql`delete from ledger_entries where wallet_id in ${sql(ids)}`;
      await sql`delete from chapters where work_id in (select id from works where owner_id = ${author.id})`;
      await sql`delete from works where owner_id = ${author.id}`;
      for (const id of ids) await deleteTestUserStrict(id);
    }
    await sql.end();
  }, 60_000);

  const as = (id: string): AdminAuthDeps => ({
    getSessionClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id } }, error: null }) } }) as never,
    // admin_users history is immutable, so membership is faked instead of inserted.
    getAdminClient: () => {
      const admin = adminClient();
      const from = admin.from.bind(admin);
      const membership = {
        select: () => membership, eq: () => membership, is: () => membership,
        maybeSingle: async () => ({ data: id === operator.id ? { id: 'membership' } : null, error: null }),
      };
      admin.from = ((table: string) => (table === 'admin_users' ? membership : from(table))) as typeof admin.from;
      return admin;
    },
  });
  const balance = async (u: User) => Number((await sql`select balance from wallets where id = ${u.id}`)[0].balance);
  const blind = (chapterId: string, on: boolean) =>
    sql`update chapters set admin_blinded = ${on}, admin_blind_reason = ${on ? '운영 정책 위반' : null},
      admin_blinded_at = ${on ? new Date() : null} where id = ${chapterId}`;
  const canView = async (c: SupabaseClient, workId: string, chapterId: string) =>
    (await c.rpc('can_view', { p_work_id: workId, p_chapter_id: chapterId })).data;

  /** Fresh work with `count` paid chapters; every buyer starts at 100 tokens, the author at 0. */
  async function setup(count = 1) {
    const workId = randomUUID();
    const chapterIds = Array.from({ length: count }, () => randomUUID());
    await sql`insert into works(id, owner_id, title) values (${workId}, ${author.id}, '환불 작품')`;
    for (const [i, id] of chapterIds.entries()) {
      await sql`insert into chapters(id, work_id, title, content, order_index, is_published, price_tier)
        values (${id}, ${workId}, ${'제목' + i}, '본문', ${i}, true, ${PRICE})`;
    }
    await sql`update wallets set balance = 100 where id in ${sql([buyerA.id, buyerB.id])}`;
    await sql`update wallets set balance = 0 where id = ${author.id}`;
    return { workId, chapterIds };
  }
  async function buy(client: SupabaseClient, chapterIds: string[]) {
    const order = await client.rpc('create_purchase_order', {
      p_chapter_ids: chapterIds, p_idempotency_key: randomUUID(),
    });
    expect(order.error).toBeNull();
    const paid = await client.rpc('pay_purchase_order', { p_order_id: order.data });
    expect(paid.error).toBeNull();
  }

  it('returns the full price to every buyer once, takes the author share and ends ownership', async () => {
    const { workId, chapterIds: [target, kept] } = await setup(2);
    await buy(a, [target, kept]); // one order, two chapters: only the blinded one is refunded
    await buy(b, [target]);
    expect(await balance(author)).toBe(27);
    await blind(target, true);

    const group = (await loadBlindedRefundGroups(adminClient())).find((g) => g.chapterId === target);
    expect(group).toMatchObject({
      workTitle: '환불 작품', chapterTitle: '제목0', chapterNumber: 1, blindScope: 'chapter', blindReason: '운영 정책 위반',
      buyers: 2, tokens: 20, authorCredit: 18,
    });

    expect(await refundBlindedChapter({ chapterId: target }, as(buyerA.id))).toEqual({ ok: false, error: 'not_found' });
    expect(await balance(buyerA)).toBe(80);
    const runs = await Promise.all([1, 2, 3].map(() => refundBlindedChapter({ chapterId: target }, as(operator.id))));
    expect(runs.every((r) => r.ok)).toBe(true);
    expect(runs.reduce((n, r) => n + (r.ok ? r.data.refunded : 0), 0)).toBe(2);

    expect([await balance(buyerA), await balance(buyerB), await balance(author)]).toEqual([90, 100, 9]);
    expect((await loadBlindedRefundGroups(adminClient())).some((g) => g.chapterId === target)).toBe(false);
    expect((await loadContentRefunds(a, buyerA.id))?.filter((r) => r.title === '환불 작품 · 1화 제목0')).toEqual([
      expect.objectContaining({ tokens: 10 }),
    ]);

    // Unblinding does not bring the refunded ownership back; the other chapter is untouched.
    await blind(target, false);
    expect(await canView(a, workId, target)).toBe(false);
    expect(await canView(a, workId, kept)).toBe(true);
    // The buyer can buy it again.
    await buy(a, [target]);
    expect(await canView(a, workId, target)).toBe(true);
  });

  it('author already spent the credit: takes what is left and records the rest', async () => {
    const { chapterIds: [target] } = await setup();
    await buy(a, [target]);
    await buy(b, [target]);
    await sql`update wallets set balance = 5 where id = ${author.id}`;
    await blind(target, true);
    expect(await refundBlindedChapter({ chapterId: target }, as(operator.id))).toEqual({
      ok: true, data: { refunded: 2, tokens: 20, authorShortfall: 13, remaining: 0 },
    });
    expect([await balance(buyerA), await balance(buyerB), await balance(author)]).toEqual([100, 100, 0]);
  });

  it('refuses once the blind is lifted, and buyers read again', async () => {
    const { workId, chapterIds: [target] } = await setup();
    await buy(a, [target]);
    await blind(target, true);
    expect(await canView(a, workId, target)).toBe(false);
    await blind(target, false);
    expect(await refundBlindedChapter({ chapterId: target }, as(operator.id))).toEqual({ ok: false, error: 'stale_target' });
    expect(await balance(buyerA)).toBe(90);
    expect(await canView(a, workId, target)).toBe(true);
  });

  it('works through a list larger than one batch', async () => {
    const { chapterIds: [target] } = await setup();
    await buy(a, [target]);
    await buy(b, [target]);
    await blind(target, true);
    const run = async () => (await sql`select refund_blinded_chapter(${operator.id}, ${target}, 1) as r`)[0].r;
    expect(await run()).toMatchObject({ refunded: 1, remaining: 1 });
    expect(await run()).toMatchObject({ refunded: 1, remaining: 0 });
    expect(await run()).toMatchObject({ refunded: 0, remaining: 0 });
  });

  it('readers see only their own refunds, without author or operator columns, and cannot run it', async () => {
    const { chapterIds: [target] } = await setup();
    await buy(a, [target]);
    await blind(target, true);
    await refundBlindedChapter({ chapterId: target }, as(operator.id));
    const rows = await b.from('content_refunds').select('id, user_id');
    expect(rows.error).toBeNull();
    expect((rows.data ?? []).every((r) => r.user_id === buyerB.id)).toBe(true);
    expect((await a.from('content_refunds').select('refunded_by')).error).not.toBeNull();
    expect((await a.from('content_refunds').select('author_shortfall')).error).not.toBeNull();
    expect((await a.rpc('refund_blinded_chapter', { p_admin_id: operator.id, p_chapter_id: target })).error).not.toBeNull();
    expect((await a.rpc('list_blinded_refund_groups')).error).not.toBeNull();
  });
});
