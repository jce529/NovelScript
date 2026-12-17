import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';
import { createTestUser, deleteTestUser, pgPool, signedInClient } from '../helpers/db';
import { economyPeriodRange, getEconomySummary } from '@/lib/economy/summary';

/**
 * Real-DB contract suite for 0065_author_settlement_read.sql (31-01, HUB-06, D-10·D-12·D-13).
 *
 * Requires a disposable Supabase project with 0065 applied (SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY and MCP_DISPOSABLE_PROJECT_REF or TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF).
 * assertDisposableRef refuses the shared project. The suite never applies migrations itself.
 *
 * Fixture (author A, KST days in March 2026):
 *   O1 buyer1: W1 ch1 30 (27) + W1 ch2 10 (9)  -> A ledger +36 at 3/10 23:59:59 KST
 *   O2 buyer2: W1 ch1 30 (27) + B's chapter      -> A ledger +27 at 3/11 00:00:00 KST, B ledger +9
 *   O3 buyer1: W2 ch3 50 (45)                    -> A ledger +45 on 3/12
 *   legacy    : non-UUID reference                -> A ledger +5  on 3/12 (unattributed)
 *   O4 buyer3: W1 ch2 10 (9)                     -> A ledger +12 on 3/13 (residual +3 unattributed)
 *   refund    : negative CONTENT_SALE             -> A ledger -27 on 3/14 (환불 차감)
 *   outside   : +100 before the month start and +100 after the comparison `now` (excluded).
 */
const ready = Boolean(
  process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL
  && process.env.SUPABASE_SERVICE_ROLE_KEY
  && disposableRef()
);

const START = '2026-02-28T15:00:00.000Z'; // 2026-03-01 00:00 KST
const END = '2026-03-31T15:00:00.000Z'; // 2026-04-01 00:00 KST
const NOW = new Date('2026-03-20T00:00:00.000Z'); // comparison `now` for getEconomySummary

type Breakdown = {
  rateBps: number;
  totalCredit: number;
  permanentCount: number;
  permanentCredit: number;
  refundCredit: number;
  unattributedCredit: number;
  distinctBuyers: number;
  days: { day: string; credit: number }[];
  chapters: { workId: string; chapterId: string; chapterNumber: number; price: number; count: number; credit: number }[];
  dayChapters: { day: string; workId: string; chapterId: string; count: number; paidTokens: number; credit: number }[];
  unattributedDays: { day: string; credit: number }[];
  refundDays: { day: string; credit: number }[];
};

describe.skipIf(!ready)('author_settlement_breakdown (real DB, 0065)', () => {
  const sql = pgPool(1);
  const userIds: string[] = [];
  const workIds: string[] = [];
  const orderIds: string[] = [];
  let authorA: { id: string; email?: string };
  let authorB: string;
  let buyers: string[];
  let w1: string;
  let w2: string;
  let wB: string;
  let ch1: string;
  let ch2: string;
  let ch3: string;
  let chB: string;

  async function createWork(ownerId: string, title: string) {
    const id = randomUUID();
    await sql`insert into works (id, owner_id, title) values (${id}, ${ownerId}, ${title})`;
    workIds.push(id);
    return id;
  }

  async function createChapter(workId: string, orderIndex: number) {
    const id = randomUUID();
    await sql`insert into chapters (id, work_id, title, order_index) values (${id}, ${workId}, ${`${orderIndex + 1}화`}, ${orderIndex})`;
    return id;
  }

  /** Inserts a PAID order with its settlement snapshot. items: [workId, chapterId, price, authorId]. */
  async function createOrder(buyer: string, items: [string, string, number, string][]) {
    const id = randomUUID();
    const total = items.reduce((sum, [, , price]) => sum + price, 0);
    await sql`insert into orders (id, user_id, status, total_amount, idempotency_key, paid_at)
      values (${id}, ${buyer}, 'PAID', ${total}, ${randomUUID()}, now())`;
    for (const [workId, chapterId, price, authorId] of items) {
      const author = Math.floor((price * 9000) / 10000);
      await sql`insert into order_items (order_id, work_id, chapter_id, price, author_id, author_rate_bps, author_amount, platform_fee)
        values (${id}, ${workId}, ${chapterId}, ${price}, ${authorId}, 9000, ${author}, ${price - author})`;
    }
    orderIds.push(id);
    return id;
  }

  async function sale(walletId: string, delta: number, referenceId: string, createdAt: string) {
    await sql`insert into wallets (id, balance) values (${walletId}, 0) on conflict (id) do nothing`;
    await sql`insert into ledger_entries (wallet_id, delta, balance_after, reference_type, reference_id, reason, created_at)
      values (${walletId}, ${delta}, 0, 'CONTENT_SALE', ${referenceId}, '31-01 test', ${createdAt})`;
  }

  /** Runs the RPC as PostgREST would for `claims` under `role`, then rolls back. */
  async function callAs(
    role: 'authenticated' | 'anon',
    claims: Record<string, unknown>,
    start: string | null,
    end: string | null,
    workId: string | null = null,
  ): Promise<{ value?: Breakdown; code?: string; message?: string }> {
    const rolledBack = new Error('rollback');
    let value: Breakdown | undefined;
    try {
      await sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
        await tx`select set_config('request.jwt.claim.sub', ${String(claims.sub ?? '')}, true)`;
        await tx.unsafe(`set local role ${role}`);
        const rows = await tx`select public.author_settlement_breakdown(${start}::timestamptz, ${end}::timestamptz, ${workId}::uuid) as value`;
        value = rows[0].value as Breakdown;
        throw rolledBack;
      });
    } catch (error) {
      if (error !== rolledBack) {
        const e = error as { code?: string; message?: string };
        return { code: e.code, message: e.message };
      }
    }
    return { value };
  }

  const browser = (sub: string) => ({ sub, role: 'authenticated', aud: 'authenticated' });
  const oauth = (sub: string) => ({ ...browser(sub), client_id: randomUUID() });
  const sum = (rows: { credit: number }[]) => rows.reduce((total, row) => total + Number(row.credit), 0);

  beforeAll(async () => {
    assertDisposableRef({ ...process.env, MCP_DISPOSABLE_PROJECT_REF: disposableRef() });
    const [fn] = await sql`select to_regprocedure('public.author_settlement_breakdown(timestamptz,timestamptz,uuid)') as oid`;
    if (!fn.oid) throw new Error('0065_author_settlement_read.sql is not applied to the disposable DB');

    const users = await Promise.all(Array.from({ length: 5 }, () => createTestUser()));
    userIds.push(...users.map((u) => u.id));
    authorA = users[0];
    authorB = users[1].id;
    buyers = userIds.slice(2);

    w1 = await createWork(authorA.id, '31-01 A 작품 1');
    w2 = await createWork(authorA.id, '31-01 A 작품 2');
    wB = await createWork(authorB, '31-01 B 작품');
    ch1 = await createChapter(w1, 0);
    ch2 = await createChapter(w1, 1);
    ch3 = await createChapter(w2, 2);
    chB = await createChapter(wB, 0);

    const o1 = await createOrder(buyers[0], [[w1, ch1, 30, authorA.id], [w1, ch2, 10, authorA.id]]);
    const o2 = await createOrder(buyers[1], [[w1, ch1, 30, authorA.id], [wB, chB, 10, authorB]]);
    const o3 = await createOrder(buyers[0], [[w2, ch3, 50, authorA.id]]);
    const o4 = await createOrder(buyers[2], [[w1, ch2, 10, authorA.id]]);

    await sale(authorA.id, 36, o1, '2026-03-10T14:59:59.000Z'); // 3/10 23:59:59 KST
    await sale(authorA.id, 27, o2, '2026-03-10T15:00:00.000Z'); // 3/11 00:00:00 KST
    await sale(authorB, 9, o2, '2026-03-10T15:00:00.000Z');
    await sale(authorA.id, 45, o3, '2026-03-12T03:00:00.000Z');
    await sale(authorA.id, 5, `legacy-${randomUUID()}`, '2026-03-12T04:00:00.000Z');
    await sale(authorA.id, 12, o4, '2026-03-13T03:00:00.000Z');
    await sale(authorA.id, -27, `refund-${o1}`, '2026-03-14T03:00:00.000Z');
    await sale(authorA.id, 100, `before-${randomUUID()}`, '2026-02-28T14:59:59.000Z');
    await sale(authorA.id, 100, `after-${randomUUID()}`, END);
  }, 90_000);

  afterAll(async () => {
    try {
      if (userIds.length) await sql`delete from ledger_entries where wallet_id = any(${userIds}::uuid[]) and reason = '31-01 test'`;
      if (orderIds.length) {
        await sql`delete from order_items where order_id = any(${orderIds}::uuid[])`;
        await sql`delete from orders where id = any(${orderIds}::uuid[])`;
      }
      if (workIds.length) {
        await sql`delete from chapters where work_id = any(${workIds}::uuid[])`;
        await sql`delete from works where id = any(${workIds}::uuid[])`;
      }
    } catch {
      // best effort: some disposable projects keep ledger rows append-only
    }
    await Promise.all(userIds.map((id) => deleteTestUser(id)));
    await sql.end();
  }, 60_000);

  it('unfiltered total equals the direct CONTENT_SALE ledger sum(delta), refunds subtracted', async () => {
    const { value } = await callAs('authenticated', browser(authorA.id), START, END);
    const [direct] = await sql`select coalesce(sum(delta), 0)::bigint as total from ledger_entries
      where wallet_id = ${authorA.id} and reference_type = 'CONTENT_SALE'
        and created_at >= ${START} and created_at < ${END}`;
    expect(Number(direct.total)).toBe(98);
    expect(value!.totalCredit).toBe(98);
    expect(value!.permanentCount).toBe(5);
    expect(value!.permanentCredit).toBe(117);
    expect(value!.unattributedCredit).toBe(8);
    expect(value!.refundCredit).toBe(-27);
    expect(value!.distinctBuyers).toBe(3);
    expect(value!.rateBps).toBe(9000);
    expect(sum(value!.chapters) + value!.unattributedCredit + value!.refundCredit).toBe(value!.totalCredit);
    expect(sum(value!.days)).toBe(value!.totalCredit);
  });

  it('returns 환불 차감 as a chapter-less day group', async () => {
    const { value } = await callAs('authenticated', browser(authorA.id), START, END);
    expect(value!.refundDays).toEqual([{ day: '2026-03-14', credit: -27 }]);
    expect(value!.unattributedDays).toEqual([{ day: '2026-03-13', credit: 3 }, { day: '2026-03-12', credit: 5 }]);
  });

  it('splits days on the KST boundary of the ledger created_at', async () => {
    const { value } = await callAs('authenticated', browser(authorA.id), START, END);
    expect(value!.days).toEqual([
      { day: '2026-03-10', credit: 36 },
      { day: '2026-03-11', credit: 27 },
      { day: '2026-03-12', credit: 50 },
      { day: '2026-03-13', credit: 12 },
      { day: '2026-03-14', credit: -27 },
    ]);
    const day10 = value!.dayChapters.filter((row) => row.day === '2026-03-10');
    expect(day10.map((row) => [row.chapterId, row.count, row.paidTokens, row.credit]).sort()).toEqual(
      [[ch1, 1, 30, 27], [ch2, 1, 10, 9]].sort(),
    );
    expect(value!.dayChapters.find((row) => row.day === '2026-03-11')).toMatchObject({ chapterId: ch1, count: 1, paidTokens: 30, credit: 27 });
  });

  it('builds chapters with count, latest price and credit, sorted by credit', async () => {
    const { value } = await callAs('authenticated', browser(authorA.id), START, END);
    expect(value!.chapters.map((c) => [c.chapterId, c.chapterNumber, c.price, c.count, c.credit])).toEqual([
      [ch1, 1, 30, 2, 54],
      [ch3, 3, 50, 1, 45],
      [ch2, 2, 10, 2, 18],
    ]);
  });

  it('work filter covers only that work\'s attributed rows (no refund / unattributed)', async () => {
    const one = (await callAs('authenticated', browser(authorA.id), START, END, w1)).value!;
    expect(one.totalCredit).toBe(72);
    expect(sum(one.chapters)).toBe(72);
    expect(sum(one.days)).toBe(72);
    expect(one.refundCredit).toBe(0);
    expect(one.unattributedCredit).toBe(0);
    expect(one.refundDays).toEqual([]);
    expect(one.unattributedDays).toEqual([]);
    expect(one.distinctBuyers).toBe(3);
    expect(one.permanentCount).toBe(4);

    const two = (await callAs('authenticated', browser(authorA.id), START, END, w2)).value!;
    expect(two.totalCredit).toBe(45);
    expect(two.distinctBuyers).toBe(1);
  });

  it('only counts the caller\'s own share: author B sees 9, never A\'s rows', async () => {
    const { value } = await callAs('authenticated', browser(authorB), START, END);
    expect(value!.totalCredit).toBe(9);
    expect(value!.chapters.map((c) => c.chapterId)).toEqual([chB]);
    expect(value!.distinctBuyers).toBe(1);
  });

  it('never returns buyer ids, order ids or individual timestamps', async () => {
    const { value } = await callAs('authenticated', browser(authorA.id), START, END);
    const text = JSON.stringify(value);
    for (const id of [...buyers, ...orderIds]) expect(text).not.toContain(id);
    expect(text).not.toMatch(/user_?id|order_?id|paid_?at|created_?at|buyer"/i);
    expect(text).not.toMatch(/T\d{2}:\d{2}/); // only YYYY-MM-DD day keys
  });

  it('rejects another author\'s work, an unknown work, a reader and a missing uid', async () => {
    const cross = await callAs('authenticated', browser(authorA.id), START, END, wB);
    expect(cross.value).toBeUndefined();
    expect(cross.code).toBe('42501');
    expect(await callAs('authenticated', browser(authorA.id), START, END, randomUUID())).toEqual(cross);
    const reader = await callAs('authenticated', browser(buyers[0]), START, END, w1);
    expect(reader).toEqual(cross);
    const noUid = await callAs('authenticated', { role: 'authenticated' }, START, END);
    expect(noUid.value).toBeUndefined();
    expect(noUid.code).toBe('42501');
  });

  it('rejects an empty, inverted or null range', async () => {
    for (const [start, end] of [[START, START], [END, START], [null, END], [START, null]] as const) {
      const result = await callAs('authenticated', browser(authorA.id), start, end);
      expect(result.value).toBeUndefined();
      expect(result.code).toBe('22023');
    }
  });

  it('rejects OAuth bearers with 42501 before anything else', async () => {
    const result = await callAs('authenticated', oauth(authorA.id), START, END);
    expect(result.value).toBeUndefined();
    expect(result.code).toBe('42501');
    expect(result.message).toBe('browser session required');
  });

  it('is executable by authenticated only, security definer with a fixed search_path', async () => {
    const [row] = await sql`
      select has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as authed,
             p.prosecdef, p.proconfig
        from pg_proc p where p.oid = 'public.author_settlement_breakdown(timestamptz,timestamptz,uuid)'::regprocedure`;
    expect(row.anon).toBe(false);
    expect(row.authed).toBe(true);
    expect(row.prosecdef).toBe(true);
    expect(String(row.proconfig)).toContain('search_path');
  });

  it('RPC total == direct SQL == getEconomySummary authorCreditThisPeriod for the same now and bounds', async () => {
    const client = await signedInClient(authorA);
    for (const period of ['this_month', 'all'] as const) {
      const { startUtc, endUtc } = economyPeriodRange(period, NOW);
      // getEconomySummary reads [start, now]; no fixture row sits exactly on `now`, so [start, now) is identical.
      const { value } = await callAs('authenticated', browser(authorA.id), startUtc, endUtc);
      const [direct] = await sql`select coalesce(sum(delta), 0)::bigint as total from ledger_entries
        where wallet_id = ${authorA.id} and reference_type = 'CONTENT_SALE'
          and created_at >= ${startUtc} and created_at < ${endUtc}`;
      const summary = await getEconomySummary(client, { userId: authorA.id, period, now: NOW });
      expect(value!.totalCredit, period).toBe(Number(direct.total));
      expect(summary.authorCreditThisPeriod, period).toBe(Number(direct.total));
    }
    // this_month (March 2026 KST until NOW) = 98; all also has the +100 before March = 198.
    const all = await getEconomySummary(client, { userId: authorA.id, period: 'all', now: NOW });
    expect(all.authorCreditThisPeriod).toBe(198);
  }, 60_000);
});
