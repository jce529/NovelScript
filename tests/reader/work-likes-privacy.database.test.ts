import postgres from 'postgres';
import { afterAll, beforeAll, expect, describe, it } from 'vitest';
import { ID, as, scenario as runScenario, type Tx } from '../helpers/author-reader-scenario';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/** A-08: a like row is readable by its owner only; the per-work count stays public. */
const counts = (tx: Tx) => tx`select work_id, like_count::int as n
  from get_work_like_counts(${[ID.work, ID.quiet]}::uuid[])`.then((rows) => rows.map((r) => ({ ...r })));
const likers = (tx: Tx) => tx`select user_id from work_likes where work_id = ${ID.work}`
  .then((rows) => rows.map((r) => r.user_id as string));

describe.skipIf(!disposableRef() || !process.env.SUPABASE_DB_URL)('work_likes privacy (real DB, 0076)', () => {
  let sql: ReturnType<typeof postgres>;
  const scenario = (probe: (tx: Tx) => Promise<void>) => runScenario(sql, probe);

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 1, prepare: false });
    const [r] = await sql`select to_regprocedure('public.get_work_like_counts(uuid[])') is not null as ok`;
    if (!r.ok) throw new Error('0076_work_likes_private.sql is not applied to the disposable DB');
  });
  afterAll(async () => { await sql?.end(); });

  it('only the owner of a like can read the row; the author sees no other likers', () => scenario(async (tx) => {
    expect(await as(tx, 'anon', likers)).toEqual([]);
    expect(await as(tx, 'other', likers)).toEqual([]);
    expect(await as(tx, 'oauth', likers)).toEqual([]);
    expect(await as(tx, 'fan', likers)).toEqual([ID.fan]);
    expect(await as(tx, 'author', likers)).toEqual([ID.author]);
    expect((await as(tx, 'service', likers)).sort()).toEqual([ID.author, ID.fan]);
  }));

  it('everyone in a browser gets the same count, works without likes are absent, OAuth is refused', () => scenario(async (tx) => {
    for (const who of ['anon', 'other', 'fan', 'author', 'service'] as const) {
      expect(await as(tx, who, counts), who).toEqual([{ work_id: ID.work, n: 2 }]);
    }
    await expect(as(tx, 'oauth', counts)).rejects.toMatchObject({ code: '42501' });
    await expect(as(tx, 'anon', (sp) => sp`select * from get_work_like_counts(
      array(select gen_random_uuid() from generate_series(1, 501)))`)).rejects.toMatchObject({ code: '22023' });
  }));

  it('toggling still works and moves the public count; nobody can write a like for someone else', () => scenario(async (tx) => {
    const toggle = (sp: Tx) => sp`select toggle_work_likes(${ID.work}) as on`.then((r) => r[0].on);
    expect(await as(tx, 'other', toggle)).toBe(true);
    expect(await as(tx, 'anon', counts)).toEqual([{ work_id: ID.work, n: 3 }]);
    expect(await as(tx, 'other', toggle)).toBe(false);
    expect(await as(tx, 'anon', counts)).toEqual([{ work_id: ID.work, n: 2 }]);
    await expect(as(tx, 'other', (sp) => sp`insert into work_likes (work_id, user_id)
      values (${ID.quiet}, ${ID.fan})`)).rejects.toMatchObject({ code: '42501' });
    // 0079 (A-20): direct deletes are refused outright, not only filtered by RLS.
    await expect(as(tx, 'other', (sp) => sp`delete from work_likes where work_id = ${ID.work}`)).rejects.toMatchObject({ code: '42501' });
  }));
});
