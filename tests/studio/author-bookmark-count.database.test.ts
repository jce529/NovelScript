import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertDisposableRef } from '../helpers/disposable-ref';
import { createTestUser, deleteTestUser, pgPool } from '../helpers/db';

/**
 * Real-DB regression suite for 0064_author_bookmark_count.sql (30-01, HUB-02, D-10).
 *
 * Requires a disposable Supabase project with 0064 applied: SUPABASE_DB_URL,
 * NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must point at it. assertDisposableRef
 * checks the ref against both URLs and refuses the shared project. The suite never applies migrations itself.
 * Skipped only when the disposable DB env is absent.
 *
 * Covers threat T-30-01 (definer RPC bypasses the bookmark RLS: owner-only, count-only) and
 * T-30-02 (OAuth bearer gets 42501 from the first-statement guard; anon cannot EXECUTE).
 */
const ready = Boolean(
  process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL
  && process.env.SUPABASE_SERVICE_ROLE_KEY
);

/** The disposable ref: MCP_DISPOSABLE_PROJECT_REF, else the template-migration ref, else the API host. */
function disposableEnv(): NodeJS.ProcessEnv {
  const apiRef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0];
  const ref = process.env.MCP_DISPOSABLE_PROJECT_REF?.trim()
    || process.env.TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF?.trim()
    || apiRef;
  return { ...process.env, MCP_DISPOSABLE_PROJECT_REF: ref };
}

describe.skipIf(!ready)('author_work_bookmark_count (real DB, 0064)', () => {
  const sql = pgPool(1);
  const userIds: string[] = [];
  const workIds: string[] = [];
  let authorA: string;
  let authorB: string;
  let readers: string[];
  let wA1: string;
  let wA2: string;
  let wB: string;

  async function createWork(ownerId: string, title: string) {
    const id = randomUUID();
    await sql`insert into works (id, owner_id, title) values (${id}, ${ownerId}, ${title})`;
    workIds.push(id);
    return id;
  }

  /** Runs one call as PostgREST would for `claims` under `role`, then rolls back. */
  async function callAs(
    role: 'authenticated' | 'anon',
    claims: Record<string, unknown>,
    workId: string | null,
  ): Promise<{ value?: unknown; row?: Record<string, unknown>; code?: string; message?: string }> {
    const rolledBack = new Error('rollback');
    let value: Record<string, unknown> | undefined;
    try {
      await sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
        await tx`select set_config('request.jwt.claim.sub', ${String(claims.sub ?? '')}, true)`;
        await tx.unsafe(`set local role ${role}`);
        const rows = await tx`select public.author_work_bookmark_count(${workId}::uuid) as value`;
        value = rows[0] as Record<string, unknown>;
        throw rolledBack; // never keep anything from the probe
      });
    } catch (error) {
      if (error !== rolledBack) {
        const e = error as { code?: string; message?: string };
        return { code: e.code, message: e.message };
      }
    }
    return { value: value?.value, row: value };
  }

  const browser = (sub: string) => ({ sub, role: 'authenticated', aud: 'authenticated' });
  const oauth = (sub: string) => ({ ...browser(sub), client_id: randomUUID() });

  beforeAll(async () => {
    assertDisposableRef(disposableEnv()); // checks the ref against both URLs, refuses the shared project
    const [fn] = await sql`select to_regprocedure('public.author_work_bookmark_count(uuid)') as oid`;
    if (!fn.oid) throw new Error('0064_author_bookmark_count.sql is not applied to the disposable DB');

    const users = await Promise.all(Array.from({ length: 5 }, () => createTestUser()));
    userIds.push(...users.map((u) => u.id));
    [authorA, authorB, ...readers] = userIds;

    wA1 = await createWork(authorA, '30-01 A 작품 1');
    wA2 = await createWork(authorA, '30-01 A 작품 2');
    wB = await createWork(authorB, '30-01 B 작품');

    // wA1: 3 readers, wA2: none, wB: 2 readers (one also bookmarks wA1).
    for (const reader of readers) {
      await sql`insert into work_bookmarks (work_id, user_id) values (${wA1}, ${reader})`;
    }
    await sql`insert into work_bookmarks (work_id, user_id) values (${wB}, ${readers[0]}), (${wB}, ${readers[1]})`;
  }, 60_000);

  afterAll(async () => {
    if (workIds.length) {
      await sql`delete from work_bookmarks where work_id = any(${workIds}::uuid[])`;
      await sql`delete from works where id = any(${workIds}::uuid[])`;
    }
    await Promise.all(userIds.map((id) => deleteTestUser(id)));
    await sql.end();
  }, 60_000);

  it('returns the exact count for each of the owner\'s works, including 0', async () => {
    expect(await callAs('authenticated', browser(authorA), wA1)).toMatchObject({ value: '3' });
    expect(await callAs('authenticated', browser(authorA), wA2)).toMatchObject({ value: '0' });
    expect(await callAs('authenticated', browser(authorB), wB)).toMatchObject({ value: '2' });
  });

  it('returns a bare count with no reader identifiers', async () => {
    const result = await callAs('authenticated', browser(authorA), wA1);
    expect(Object.keys(result.row ?? {})).toEqual(['value']);
    expect(String(result.value)).toMatch(/^\d+$/);
    const [ret] = await sql`
      select pg_get_function_result('public.author_work_bookmark_count(uuid)'::regprocedure) as type`;
    expect(ret.type).toBe('bigint');
  });

  it('rejects another author\'s work and an unknown work the same way', async () => {
    const crossOwner = await callAs('authenticated', browser(authorA), wB);
    const unknown = await callAs('authenticated', browser(authorA), randomUUID());
    expect(crossOwner.value).toBeUndefined();
    expect(crossOwner.code).toBe('42501');
    expect(unknown).toEqual(crossOwner);
    const reader = await callAs('authenticated', browser(readers[0]), wA1);
    expect(reader).toEqual(crossOwner);
  });

  it('rejects a null work id without leaking anything', async () => {
    const result = await callAs('authenticated', browser(authorA), null);
    expect(result.value).toBeUndefined();
    expect(result.code).toBeDefined();
  });

  it('rejects OAuth bearers (client_id JWT) with 42501 before the owner check', async () => {
    const result = await callAs('authenticated', oauth(authorA), wA1);
    expect(result.value).toBeUndefined();
    expect(result.code).toBe('42501');
    expect(result.message).toBe('browser session required');
  });

  it('is not executable by anon or PUBLIC, only authenticated', async () => {
    const [priv] = await sql`
      select has_function_privilege('anon', 'public.author_work_bookmark_count(uuid)', 'execute') as anon,
             has_function_privilege('authenticated', 'public.author_work_bookmark_count(uuid)', 'execute') as authed,
             exists (
               select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where p.oid = 'public.author_work_bookmark_count(uuid)'::regprocedure
                  and a.grantee = 0 and a.privilege_type = 'EXECUTE'
             ) as public_exec,
             (select prosecdef from pg_proc where oid = 'public.author_work_bookmark_count(uuid)'::regprocedure) as secdef,
             (select proconfig from pg_proc where oid = 'public.author_work_bookmark_count(uuid)'::regprocedure) as config`;
    expect(priv.anon).toBe(false);
    expect(priv.authed).toBe(true);
    expect(priv.public_exec).toBe(false);
    expect(priv.secdef).toBe(true);
    expect((priv.config as string[]).some((c) => c.startsWith('search_path='))).toBe(true);

    const anon = await callAs('anon', { role: 'anon' }, wA1);
    expect(anon.value).toBeUndefined();
    expect(anon.code).toBe('42501');
  });
});
