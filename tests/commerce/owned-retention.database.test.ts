import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/**
 * 06 BUG-02: 0072_owned_chapter_retention.sql on a disposable project with 0072 applied.
 * Every case seeds and probes inside one transaction that is rolled back, so nothing is left behind.
 */
class Rollback extends Error {}
type Tx = postgres.TransactionSql;
type Who = 'buyer' | 'other' | 'author' | 'anon' | 'oauth';

const ID = {
  author: '72000000-0000-4000-8000-000000000001', buyer: '72000000-0000-4000-8000-000000000002',
  other: '72000000-0000-4000-8000-000000000003', work: '72000000-0000-4000-8000-000000000010',
  sold: '72000000-0000-4000-8000-000000000011', open: '72000000-0000-4000-8000-000000000012',
  draft: '72000000-0000-4000-8000-000000000013', order: '72000000-0000-4000-8000-000000000020',
  item: '72000000-0000-4000-8000-000000000021', ent: '72000000-0000-4000-8000-000000000022',
};

const SEED = `
  insert into auth.users (id, instance_id, aud, role, email)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u || '@novelscript.test'
    from unnest(array['${ID.author}', '${ID.buyer}', '${ID.other}']::uuid[]) u;
  insert into works (id, owner_id, title) values ('${ID.work}', '${ID.author}', '비밀 작품');
  insert into chapters (id, work_id, title, content, order_index, is_published, price_tier) values
    ('${ID.sold}', '${ID.work}', '비밀 유료 회차', '유료 본문', 0, true, 30),
    ('${ID.open}', '${ID.work}', '무료 회차', '무료 본문', 1, true, null),
    ('${ID.draft}', '${ID.work}', '비밀 초고', '초고 본문', 2, false, 30);
  insert into orders (id, user_id, status, total_amount, idempotency_key, paid_at)
    values ('${ID.order}', '${ID.buyer}', 'PAID', 30, gen_random_uuid(), now());
  insert into order_items (id, order_id, work_id, chapter_id, price)
    values ('${ID.item}', '${ID.order}', '${ID.work}', '${ID.sold}', 30);
  insert into entitlements (id, user_id, work_id, chapter_id, entitlement_type, source_type, source_id, order_item_id)
    values ('${ID.ent}', '${ID.buyer}', '${ID.work}', '${ID.sold}', 'PERMANENT', 'ORDER_ITEM', '${ID.item}', '${ID.item}');
`;

describe.skipIf(!disposableRef() || !process.env.SUPABASE_DB_URL)('owned chapter retention (real DB, 0072)', () => {
  let sql: ReturnType<typeof postgres>;

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 1, prepare: false });
    const [r] = await sql`select to_regprocedure('public.list_retained_chapters(uuid,uuid)') is not null as ok`;
    if (!r.ok) throw new Error('0072_owned_chapter_retention.sql is not applied to the disposable DB');
  });
  afterAll(async () => { await sql?.end(); });

  /** Seeds a work with a sold paid chapter, a public free chapter and a never-published draft. */
  async function scenario(change: (tx: Tx) => Promise<unknown>, probe: (tx: Tx) => Promise<void>) {
    await sql.begin(async (tx) => {
      await tx.unsafe(SEED); // one round trip; every value is a constant above
      await change(tx);
      await probe(tx);
      throw new Rollback();
    }).catch((error) => { if (!(error instanceof Rollback)) throw error; });
  }

  async function as<T>(tx: Tx, who: Who, fn: () => Promise<T>): Promise<T> {
    const sub = who === 'anon' ? null : who === 'oauth' ? ID.buyer : ID[who];
    const role = sub ? 'authenticated' : 'anon';
    const claims = { role, ...(sub ? { sub } : {}), ...(who === 'oauth' ? { client_id: 'mcp-test-client' } : {}) };
    // Constants only (fixed ids and roles), sent as one simple query.
    await tx.unsafe(`select set_config('request.jwt.claims', '${JSON.stringify(claims)}', true),
      set_config('request.jwt.claim.sub', '${sub ?? ''}', true); set local role ${role}`);
    const result = await fn();
    await tx.unsafe('reset role');
    return result;
  }

  async function look(tx: Tx, who: Who, chapter: string = ID.sold) {
    return as(tx, who, async () => {
      const [r] = await tx`select read_chapter_content(${chapter}) as body, can_view(${ID.work}, ${chapter}) as view,
        get_chapter_access_state(${ID.work}, ${chapter}) as access`;
      const kept = await tx`select chapter_id, title, work_title, blinded, work_hidden from list_retained_chapters(${ID.work}, null)`;
      return { body: r.body as string | null, view: r.view as boolean, state: r.access.state as string,
        entitled: r.access.entitled as boolean, kept: kept.map((k) => ({ ...k })) };
    });
  }

  const HIDDEN: [string, (tx: Tx) => Promise<unknown>, boolean][] = [
    ['unpublish', (tx) => tx`update chapters set is_published = false, unpublished_at = now() where id = ${ID.sold}`, false],
    ['chapter delete', (tx) => tx`update chapters set deleted_at = now() where id = ${ID.sold}`, false],
    ['work delete', (tx) => tx`update works set deleted_at = now() where id = ${ID.work}`, true],
    ['last public chapter unpublished', (tx) => tx`update chapters set is_published = false where work_id = ${ID.work}`, true],
  ];

  it.each(HIDDEN)('%s: the buyer keeps reading; nobody else sees title or body', async (_name, change, workHidden) => {
    await scenario(change, async (tx) => {
      expect(await look(tx, 'buyer')).toEqual({
        body: '유료 본문', view: true, state: 'readable', entitled: true,
        kept: [{ chapter_id: ID.sold, title: '비밀 유료 회차', work_title: '비밀 작품', blinded: false, work_hidden: workHidden }],
      });
      for (const who of ['other', 'anon'] as const) {
        expect(await look(tx, who), who).toEqual({ body: null, view: false, state: 'unavailable', entitled: false, kept: [] });
        const rows = await as(tx, who, () => tx`select title from chapters where id = ${ID.sold} and is_published and deleted_at is null
          and exists (select 1 from works w where w.id = work_id)`);
        expect(rows, who).toHaveLength(0);
      }
    });
  });

  it.each(HIDDEN)('%s: OAuth (MCP) callers are refused', async (_name, change) => {
    for (const call of ['read_chapter_content($1)', 'list_retained_chapters(null, $1)', 'count_chapter_holders($1)']) {
      await scenario(change, async (tx) => {
        await expect(as(tx, 'oauth', () => tx.unsafe(`select ${call}`, [ID.sold]))).rejects.toMatchObject({ code: '42501' });
        throw new Rollback(); // the failed statement aborted this transaction
      });
    }
  });

  it('author: keeps the body after unpublish, loses it after delete, and never gets a retained row', async () => {
    await scenario(HIDDEN[0][1], async (tx) => {
      expect(await look(tx, 'author')).toMatchObject({ body: '유료 본문', state: 'unavailable', kept: [] });
    });
    await scenario(HIDDEN[1][1], async (tx) => {
      expect(await look(tx, 'author')).toMatchObject({ body: null, state: 'unavailable', kept: [] });
    });
  });

  it('author withdrawal keeps the buyer reading', async () => {
    await scenario((tx) => tx`select purge_account_data(${ID.author})`, async (tx) => {
      expect(await look(tx, 'buyer')).toMatchObject({ body: '유료 본문', state: 'readable' });
    });
    await scenario(async (tx) => { await tx`select purge_account_data(${ID.author})`; await HIDDEN[0][1](tx); }, async (tx) => {
      expect(await look(tx, 'buyer')).toMatchObject({ body: '유료 본문', state: 'readable' });
    });
  });

  it.each([
    ['chapter', (tx: Tx) => tx`update chapters set admin_blinded = true, admin_blind_reason = '검토', admin_blinded_at = now() where id = ${ID.sold}`],
    ['work', (tx: Tx) => tx`update works set admin_blinded = true, admin_blind_reason = '검토', admin_blinded_at = now() where id = ${ID.work}`],
  ])('%s blind beats ownership, alone and combined with unpublish or delete', async (scope, blind) => {
    for (const hide of [null, HIDDEN[0][1], HIDDEN[1][1]]) {
      await scenario(async (tx) => { await blind(tx); if (hide) await hide(tx); }, async (tx) => {
        const buyer = await look(tx, 'buyer');
        expect(buyer).toMatchObject({ body: null, view: false, state: 'blinded', entitled: true });
        expect(buyer.kept.every((k) => k.blinded)).toBe(true);
        for (const who of ['other', 'anon'] as const) {
          expect(await look(tx, who), who).toMatchObject({ body: null, view: false, state: hide ? 'unavailable' : 'blinded', kept: [] });
        }
        const due = await tx`select entitlement_id, user_id, order_item_id, price::int as price, blind_scope from list_blinded_chapter_purchases(${ID.work}, null)`;
        expect(due.map((d) => ({ ...d }))).toEqual([
          { entitlement_id: ID.ent, user_id: ID.buyer, order_item_id: ID.item, price: 30, blind_scope: scope },
        ]);
      });
    }
  });

  it('a refunded (revoked) entitlement ends access and leaves the refund list', async () => {
    await scenario(async (tx) => {
      await HIDDEN[0][1](tx);
      await tx`update chapters set admin_blinded = true, admin_blind_reason = '검토', admin_blinded_at = now() where id = ${ID.sold}`;
      await tx`update entitlements set revoked_at = now() where id = ${ID.ent}`;
    }, async (tx) => {
      expect(await look(tx, 'buyer')).toMatchObject({ body: null, state: 'unavailable', kept: [] });
      expect(await tx`select * from list_blinded_chapter_purchases(${ID.work}, null)`).toHaveLength(0);
    });
  });

  // A-04 refunds a blinded chapter by filling revoked_at: no later state change may reopen it.
  it.each<[string, (tx: Tx) => Promise<unknown>, string]>([
    ['blind lifted, still published', async () => {}, 'purchase_required'],
    ...HIDDEN.map(([name, change]) => [`blind lifted, then ${name}`, change, 'unavailable'] as [string, typeof change, string]),
  ])('a refunded entitlement stays closed: %s', async (_name, change, state) => {
    await scenario(async (tx) => {
      await tx`update chapters set admin_blinded = true, admin_blind_reason = '검토', admin_blinded_at = now() where id = ${ID.sold}`;
      await tx`update entitlements set revoked_at = now() where id = ${ID.ent}`;
      await tx`update chapters set admin_blinded = false, admin_blind_reason = null, admin_blinded_at = null where id = ${ID.sold}`;
      await change(tx);
    }, async (tx) => {
      const closed = { body: null, view: false, state, entitled: false, kept: [] };
      expect(await look(tx, 'buyer')).toEqual(closed);
      // Replaying the settled order is idempotent and must not grant again.
      await as(tx, 'buyer', () => tx`select pay_purchase_order(${ID.order})`);
      expect(await look(tx, 'buyer')).toEqual(closed);
      expect(await tx`select 1 from entitlements where user_id = ${ID.buyer} and revoked_at is null`).toHaveLength(0);
    });
  });

  it('nothing is due while the chapter is not blinded, and browsers cannot call the refund list', async () => {
    await scenario(HIDDEN[0][1], async (tx) => {
      expect(await tx`select * from list_blinded_chapter_purchases(${ID.work}, null)`).toHaveLength(0);
      await expect(as(tx, 'buyer', () => tx`select * from list_blinded_chapter_purchases(null, null)`)).rejects.toMatchObject({ code: '42501' });
      throw new Rollback();
    });
  });

  it('a work-wide grant keeps once-published chapters but never opens a draft', async () => {
    await scenario(async (tx) => {
      await tx`update entitlements set chapter_id = null, source_type = 'GIFT', source_id = 'x', order_item_id = null where id = ${ID.ent}`;
      await HIDDEN[0][1](tx);
    }, async (tx) => {
      expect(await look(tx, 'buyer')).toMatchObject({ body: '유료 본문', state: 'readable' });
      expect(await look(tx, 'buyer', ID.draft)).toMatchObject({ body: null, view: false, state: 'unavailable' });
    });
  });

  it('reading progress works on a retained chapter; comments stay closed', async () => {
    await scenario(HIDDEN[0][1], async (tx) => {
      await as(tx, 'buyer', () => tx`select open_chapter_reading(${ID.work}, ${ID.sold}, gen_random_uuid())`);
      expect(await tx`select 1 from reading_progress where user_id = ${ID.buyer} and chapter_id = ${ID.sold}`).toHaveLength(1);
      await expect(as(tx, 'buyer', () => tx`select get_chapter_comments(${ID.work}, ${ID.sold})`)).rejects.toThrow('chapter_unavailable');
      throw new Rollback();
    });
  });

  it('tells only the author how many readers own the chapter', async () => {
    await scenario(async () => {}, async (tx) => {
      const count = (who: Who) => as(tx, who, async () => (await tx`select count_chapter_holders(${ID.sold}) as n`)[0].n);
      expect(await count('author')).toBe(1);
      expect(await count('buyer')).toBeNull();
      expect(await count('other')).toBeNull();
    });
  });
});
