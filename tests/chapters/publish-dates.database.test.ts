import postgres from 'postgres';
import { afterAll, beforeAll, expect, describe, it } from 'vitest';
import { FIRST, ID, as, scenario as runScenario, type Tx } from '../helpers/author-reader-scenario';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/** A-09: the DB decides published_at / unpublished_at; authors cannot forge them. */
const FAKE = '2099-01-01T00:00:00.000Z';
const dates = async (tx: Tx, id: string) => {
  const [r] = await tx`select is_published, published_at, unpublished_at, now() as now from chapters where id = ${id}`;
  const iso = (v: Date | null) => v?.toISOString() ?? null;
  return { live: r.is_published as boolean, published: iso(r.published_at), unpublished: iso(r.unpublished_at), now: iso(r.now)! };
};

describe.skipIf(!disposableRef() || !process.env.SUPABASE_DB_URL)('chapter publish dates (real DB, 0077)', () => {
  let sql: ReturnType<typeof postgres>;
  const scenario = (probe: (tx: Tx) => Promise<void>) => runScenario(sql, probe);

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 1, prepare: false });
    const [r] = await sql`select pg_get_functiondef('public.fill_chapter_published_at()'::regprocedure) like '%old.published_at%' as ok`;
    if (!r.ok) throw new Error('0077_chapter_publish_dates_guard.sql is not applied to the disposable DB');
  });
  afterAll(async () => { await sql?.end(); });

  it('an author cannot change the dates of a published chapter', () => scenario(async (tx) => {
    await as(tx, 'author', (sp) => sp`update chapters set published_at = ${FAKE}, unpublished_at = ${FAKE} where id = ${ID.live}`);
    expect(await dates(tx, ID.live)).toMatchObject({ live: true, published: FIRST, unpublished: null });
    await as(tx, 'author', (sp) => sp`update chapters set published_at = null where id = ${ID.live}`);
    expect((await dates(tx, ID.live)).published).toBe(FIRST);
  }));

  it('unpublish and republish keep the first publish date, whatever the client sends', () => scenario(async (tx) => {
    await as(tx, 'author', (sp) => sp`update chapters set is_published = false, unpublished_at = ${FAKE} where id = ${ID.live}`);
    const off = await dates(tx, ID.live);
    expect(off).toMatchObject({ live: false, published: FIRST, unpublished: off.now });
    await as(tx, 'author', (sp) => sp`update chapters set is_published = true, published_at = ${FAKE} where id = ${ID.live}`);
    expect(await dates(tx, ID.live)).toMatchObject({ live: true, published: FIRST, unpublished: off.now });
  }));

  it('a draft cannot be pre-dated and gets the DB time on its first publish', () => scenario(async (tx) => {
    await as(tx, 'author', (sp) => sp`update chapters set published_at = ${FAKE} where id = ${ID.draft}`);
    expect((await dates(tx, ID.draft)).published).toBeNull();
    await as(tx, 'author', (sp) => sp`update chapters set is_published = true, published_at = ${FAKE} where id = ${ID.draft}`);
    const on = await dates(tx, ID.draft);
    expect(on).toMatchObject({ live: true, published: on.now });
  }));

  it('a new chapter ignores client dates', () => scenario(async (tx) => {
    const insert = (live: boolean) => as(tx, 'author', async (sp) => {
      await sp`insert into chapters (id, work_id, title, order_index, is_published, published_at, unpublished_at)
        values (${ID.fresh}, ${ID.work}, '3화', 2, ${live}, ${FAKE}, ${FAKE})`;
    });
    await insert(false);
    expect(await dates(tx, ID.fresh)).toMatchObject({ live: false, published: null, unpublished: null });
    await tx`delete from chapters where id = ${ID.fresh}`;
    await insert(true);
    const on = await dates(tx, ID.fresh);
    expect(on).toMatchObject({ live: true, published: on.now, unpublished: null });
  }));

  it('another user cannot touch the chapter and the paid gate (0070) still refuses', () => scenario(async (tx) => {
    expect(await as(tx, 'other', (sp) => sp`update chapters set is_published = false where id = ${ID.live} returning 1`)).toHaveLength(0);
    await expect(as(tx, 'author', (sp) => sp`update chapters set is_published = true, price_tier = 30 where id = ${ID.draft}`))
      .rejects.toThrow('verification_required_for_paid');
  }));

  it('service_role may set dates, and missing dates are filled', () => scenario(async (tx) => {
    await as(tx, 'service', (sp) => sp`update chapters set published_at = '2026-02-03T00:00:00Z' where id = ${ID.live}`);
    expect((await dates(tx, ID.live)).published).toBe('2026-02-03T00:00:00.000Z');
    await as(tx, 'service', (sp) => sp`update chapters set is_published = false where id = ${ID.live}`);
    const off = await dates(tx, ID.live);
    expect(off.unpublished).toBe(off.now);
    await as(tx, 'service', (sp) => sp`update chapters set is_published = true where id = ${ID.draft}`);
    expect((await dates(tx, ID.draft)).published).toBe(off.now);
  }));
});
