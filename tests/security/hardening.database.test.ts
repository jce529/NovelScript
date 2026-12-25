import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isRecentMailLinkSession, checkCurrentPassword, passwordChangeMode } from '@/lib/auth/password-check';
import { ID, as, scenario as runScenario, type Tx } from '../helpers/author-reader-scenario';
import { adminClient, anonClient, deleteTestUser } from '../helpers/db';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/** A-20 (0079): leftover API write grants, unpinned search_path, current-password check. */

/**
 * Every table-level write privilege anon/authenticated may hold. A new table gets Supabase's default
 * full grants, so it fails here until its migration revokes them or the table is added on purpose.
 */
const ALLOWED_TABLE_WRITES = [
  'authenticated kb_nodes INSERT', 'authenticated kb_nodes UPDATE',
  'authenticated reading_progress INSERT', 'authenticated reading_progress UPDATE',
  'authenticated reports INSERT',
  'authenticated work_ai_instructions DELETE', 'authenticated work_ai_instructions INSERT',
  'authenticated work_ai_instructions UPDATE',
];
/** Column-level writes (0006 and later) that 0079 must leave alone. */
const COLUMN_WRITES = [
  'authenticated chapters INSERT', 'authenticated chapters UPDATE', 'authenticated moderation_review_requests INSERT',
  'authenticated profiles UPDATE', 'authenticated works INSERT', 'authenticated works UPDATE',
];

describe.skipIf(!disposableRef() || !process.env.SUPABASE_DB_URL)('security hardening (real DB, 0079)', () => {
  let sql: ReturnType<typeof postgres>;
  const userIds: string[] = [];
  const scenario = (probe: (tx: Tx) => Promise<void>) => runScenario(sql, probe);

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 1, prepare: false });
    const [r] = await sql`select to_regprocedure('public.claim_password_check(uuid)') is not null as ok`;
    if (!r.ok) throw new Error('0079_security_hardening.sql is not applied to the disposable DB');
  });
  afterAll(async () => {
    await Promise.all(userIds.map((id) => deleteTestUser(id)));
    await sql?.end();
  });

  it('anon and authenticated hold only the writes the app uses', async () => {
    const rows = await sql`
      select g.grantee::regrole::text || ' ' || c.relname || ' ' || g.privilege_type as grant
        from pg_class c, aclexplode(c.relacl) g
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
         and (g.grantee = 0 or g.grantee in ('anon'::regrole, 'authenticated'::regrole))
         and g.privilege_type <> 'SELECT'`;
    expect(rows.map((r) => r.grant as string).sort()).toEqual(ALLOWED_TABLE_WRITES);
    const columns = await sql`
      select distinct g.grantee::regrole::text || ' ' || c.relname || ' ' || g.privilege_type as grant
        from pg_attribute a join pg_class c on c.oid = a.attrelid, aclexplode(a.attacl) g
       where c.relnamespace = 'public'::regnamespace and g.privilege_type <> 'SELECT'
         and (g.grantee = 0 or g.grantee in ('anon'::regrole, 'authenticated'::regrole))`;
    expect(columns.map((r) => r.grant as string).sort()).toEqual(COLUMN_WRITES);
  });

  it('every public function has a pinned search_path', async () => {
    const rows = await sql`
      select p.oid::regprocedure::text as fn from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
         and not exists (select 1 from unnest(p.proconfig) x where x like 'search_path=%')
         and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`;
    expect(rows.map((r) => r.fn)).toEqual([]);
  });

  it('refuses direct writes but keeps the app paths working', () => scenario(async (tx) => {
    for (const who of ['anon', 'fan'] as const) {
      for (const statement of [
        `update wallets set balance = 999 where id = '${ID.fan}'`,
        `insert into ledger_entries (wallet_id, delta, balance_after, reference_type, reference_id, reason)
         values ('${ID.fan}', 1, 1, 'x', 'x', 'x')`,
        `delete from work_likes where user_id = '${ID.fan}'`,
        'truncate reports',
        `select apply_wallet_delta('${ID.fan}', 5, 'x', 'x', 'x')`,
        `select account_has_password('${ID.fan}')`,
        `select claim_password_check('${ID.fan}')`,
        'select * from password_check_attempts',
      ]) {
        await expect(as(tx, who, (sp) => sp.unsafe(statement)), `${who}: ${statement}`).rejects.toMatchObject({ code: '42501' });
      }
    }

    const [created] = await as(tx, 'author', (sp) => sp`select create_work(${ID.author}, '새 작품', null, null, null) as id`);
    const nodes = await as(tx, 'author', (sp) => sp`select count(*)::int as n from kb_nodes where work_id = ${created.id}`);
    expect(nodes[0].n).toBeGreaterThanOrEqual(12);
    await as(tx, 'author', (sp) => sp`select ensure_account_template_root(${ID.author})`);
    await as(tx, 'author', (sp) => sp`select reorder_chapters(${ID.work}, ${[ID.draft, ID.live]}::uuid[])`);
    expect((await tx`select id from chapters where work_id = ${ID.work} order by order_index`).map((r) => r.id)).toEqual([ID.draft, ID.live]);

    await as(tx, 'fan', async (sp) => {
      for (let i = 0; i < 2; i++) {
        await sp`insert into reading_progress (user_id, work_id, chapter_id) values (${ID.fan}, ${ID.work}, ${ID.live})
          on conflict (user_id, work_id) do update set chapter_id = excluded.chapter_id`;
      }
      await sp`insert into reports (reporter_id, work_id, reason_category) values (${ID.fan}, ${ID.work}, '스팸/광고')`;
      expect((await sp`select toggle_work_likes(${ID.work}) as on`)[0].on).toBe(false);
      expect((await sp`select toggle_work_bookmarks(${ID.work}) as on`)[0].on).toBe(true);
      await sp`select toggle_work_subscriptions(${ID.work})`;
    });
    const [{ balance }] = await as(tx, 'service', (sp) => sp`select apply_wallet_delta(${ID.fan}, 7, 'a20', 'one', 'test') as balance`);
    const [again] = await as(tx, 'service', (sp) => sp`select apply_wallet_delta(${ID.fan}, 7, 'a20', 'one', 'test') as balance`);
    expect(again.balance).toBe(balance);
  }));

  it('a temp table cannot stand in for a public table', () => scenario(async (tx) => {
    const before = await tx`select balance from wallets where id = ${ID.fan}`;
    await tx`create temp table wallets (id uuid, balance bigint, updated_at timestamptz) on commit drop`;
    await tx`insert into pg_temp.wallets values (${ID.fan}, 100000, now())`;
    const [r] = await tx`select apply_wallet_delta(${ID.fan}, 1, 'a20', 'temp', 'test') as balance`;
    expect(Number(r.balance)).toBe(Number(before[0].balance) + 1);
  }));

  async function user(password?: string) {
    const email = `a20-${crypto.randomUUID()}@novelscript.test`;
    const { data, error } = await adminClient().auth.admin.createUser({ email, email_confirm: true, ...(password ? { password } : {}) });
    if (error) throw error;
    userIds.push(data.user.id);
    return { id: data.user.id, email };
  }

  it('real Auth: a password login must prove the current password, a reset link need not', async () => {
    const [first, second, third] = Array.from({ length: 3 }, () => `Pw1!${crypto.randomUUID()}`);
    const account = await user(first);
    const client = anonClient();
    expect((await client.auth.signInWithPassword({ email: account.email, password: first })).error).toBeNull();
    expect(await passwordChangeMode(client, account.id)).toBe('current');

    expect(await checkCurrentPassword(account, 'wrong-password')).toBe('wrong');
    expect(await checkCurrentPassword(account, first)).toBe('ok');
    // The check must not end the session it protects.
    expect((await client.auth.getUser()).data.user?.id).toBe(account.id);
    expect((await client.auth.updateUser({ password: second, current_password: first })).error).toBeNull();
    expect(await checkCurrentPassword(account, first)).toBe('wrong');

    const { data: link, error } = await adminClient().auth.admin.generateLink({ type: 'recovery', email: account.email });
    if (error) throw error;
    const recovery = anonClient();
    expect((await recovery.auth.verifyOtp({ type: 'recovery', token_hash: link.properties.hashed_token })).error).toBeNull();
    expect(await passwordChangeMode(recovery, account.id)).toBe('recovery');
    const { data: claims } = await recovery.auth.getClaims();
    expect(isRecentMailLinkSession(claims!.claims.amr, Date.now() / 1000 + 31 * 60)).toBe(false);
    // Refreshing must not restart the window.
    await sql`update auth.mfa_amr_claims set updated_at = updated_at - interval '40 minutes', created_at = created_at - interval '40 minutes'
      where session_id = ${claims!.claims.session_id}`;
    expect((await recovery.auth.refreshSession()).error).toBeNull();
    expect(await passwordChangeMode(recovery, account.id)).toBe('current');
    expect((await recovery.auth.updateUser({ password: third })).error).toBeNull();
    expect(await checkCurrentPassword(account, third)).toBe('ok');
  });

  it('an account without a password is not asked for one, and an unknown account is', async () => {
    const account = await user();
    // The admin API fills in a random password; a Kakao/Google sign-up leaves it empty.
    await sql`update auth.users set encrypted_password = '' where id = ${account.id}`;
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    expect(await passwordChangeMode(client, account.id)).toBe('set');
    expect(await passwordChangeMode(client, crypto.randomUUID())).toBe('current');
  });

  it('allows 10 checks an hour per account, also when they arrive together', async () => {
    const [a, b] = [await user(), await user()];
    const claim = (id: string) => adminClient().rpc('claim_password_check', { p_user_id: id }).then(({ data, error }) => {
      if (error) throw error;
      return data as boolean;
    });
    const results = await Promise.all(Array.from({ length: 13 }, () => claim(a.id)));
    expect(results.filter(Boolean)).toHaveLength(10);
    expect(await checkCurrentPassword(a, 'anything')).toBe('limited');
    expect(await claim(b.id)).toBe(true);
    await sql`update password_check_attempts set created_at = now() - interval '61 minutes' where user_id = ${a.id}`;
    expect(await claim(a.id)).toBe(true);
    expect((await sql`select count(*)::int as n from password_check_attempts where user_id = ${a.id}`)[0].n).toBe(1);
  });
});
