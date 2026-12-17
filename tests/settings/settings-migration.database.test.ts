import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser } from '../helpers/db';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/**
 * 32-01 (0066_settings_hub_defaults_pen_name_guard.sql) on a disposable Supabase project.
 * Users are real Auth users (handle_new_user runs). Calls run on direct Postgres connections as
 * `authenticated` with PostgREST-style JWT claims, one transaction each.
 * Requires SUPABASE_DB_URL + NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY and a disposable ref.
 * A skip is not a pass.
 */
const ready = Boolean(disposableRef() && process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

describe.skipIf(!ready)('settings hub migration (0066, disposable DB)', () => {
  let sql: ReturnType<typeof postgres>;
  const users: Record<'writer' | 'reader' | 'other', string> = { writer: '', reader: '', other: '' };
  const workIds: string[] = [];
  const tag = crypto.randomUUID().slice(0, 6);
  const owner = (text: string, params: unknown[] = []) =>
    sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);

  async function as<T>(id: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return sql.begin(async (tx) => {
      await tx.unsafe("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
        [JSON.stringify({ sub: id, role: 'authenticated' }), id]);
      await tx.unsafe('set local role authenticated');
      return fn(tx);
    }) as Promise<T>;
  }
  const run = (id: string, text: string, params: unknown[] = []) =>
    as(id, (tx) => tx.unsafe(text, params as postgres.ParameterOrJSON<never>[]));

  async function profile(id: string) {
    const [row] = await owner(
      'select pen_name, pen_name_bio, pen_name_set_at, default_comments_enabled from public.profiles where id = $1', [id]);
    return row as unknown as { pen_name: string | null; pen_name_bio: string | null; pen_name_set_at: Date | null; default_comments_enabled: boolean };
  }
  /** Backdates pen_name_set_at with the guard trigger off (test-only, owner connection). */
  async function backdate(id: string, interval: string) {
    await sql.begin(async (tx) => {
      await tx.unsafe('set local session_replication_role = replica');
      await tx.unsafe(`update public.profiles set pen_name_set_at = now() - $2::interval where id = $1`, [id, interval]);
    });
  }
  async function createWorkRpc(id: string, title: string): Promise<string> {
    const rows = await run(id, 'select public.create_work($1::uuid, $2::text, null, null, null) as id', [id, title]);
    const workId = (rows[0] as unknown as { id: string }).id;
    workIds.push(workId);
    return workId;
  }
  async function commentsEnabled(workId: string): Promise<boolean> {
    const [row] = await owner('select comments_enabled from public.works where id = $1', [workId]);
    return (row as unknown as { comments_enabled: boolean }).comments_enabled;
  }
  async function errorOf(p: Promise<unknown>): Promise<{ code?: string; message: string; hint?: string }> {
    try {
      await p;
    } catch (e) {
      return e as { code?: string; message: string; hint?: string };
    }
    throw new Error('expected an error');
  }

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 5, prepare: false });
    const applied = await owner(`select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'default_comments_enabled'`);
    if (!applied.length) throw new Error('0066_settings_hub_defaults_pen_name_guard.sql is not applied to the disposable DB');
    for (const key of Object.keys(users) as (keyof typeof users)[]) users[key] = (await createTestUser()).id;
    await owner("update public.profiles set role = 'writer', pen_name = $2 where id = $1", [users.writer, `설정${tag}`]);
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      if (workIds.length) {
        // Locked fixture folders from create_work cannot be hard-deleted through the guard triggers.
        await sql.begin(async (tx) => {
          await tx.unsafe('set local session_replication_role = replica');
          await tx.unsafe('delete from public.kb_nodes where work_id = any($1::uuid[])', [workIds]);
          await tx.unsafe('delete from public.works where id = any($1::uuid[])', [workIds]);
        });
      }
    } finally {
      await sql.end();
      for (const id of Object.values(users)) if (id) await deleteTestUser(id);
    }
  }, 120_000);

  describe('new-work comment default (D-11)', () => {
    it('defaults to true for new profiles', async () => {
      expect((await profile(users.writer)).default_comments_enabled).toBe(true);
    });

    it('applies the saved default to works created afterwards and never touches existing works', async () => {
      const before = await createWorkRpc(users.writer, '기본값 전');
      expect(await commentsEnabled(before)).toBe(true);

      await run(users.writer, 'update public.profiles set default_comments_enabled = false where id = $1', [users.writer]);
      expect((await profile(users.writer)).default_comments_enabled).toBe(false);

      const off = await createWorkRpc(users.writer, '기본값 꺼짐');
      expect(await commentsEnabled(off)).toBe(false);
      expect(await commentsEnabled(before)).toBe(true);

      await run(users.writer, 'update public.profiles set default_comments_enabled = true where id = $1', [users.writer]);
      const on = await createWorkRpc(users.writer, '기본값 켜짐');
      expect(await commentsEnabled(on)).toBe(true);
      expect(await commentsEnabled(off)).toBe(false);
    });

    it('overrides an explicit comments_enabled on direct inserts with the profile default', async () => {
      await owner('update public.profiles set default_comments_enabled = false where id = $1', [users.writer]);
      const id = crypto.randomUUID();
      workIds.push(id);
      await owner('insert into public.works (id, owner_id, title, comments_enabled) values ($1, $2, $3, true)',
        [id, users.writer, '명시값']);
      expect(await commentsEnabled(id)).toBe(false);
      await owner('update public.profiles set default_comments_enabled = true where id = $1', [users.writer]);
    });

    it('keeps true when the owner profile is deleted', async () => {
      await owner('update public.profiles set default_comments_enabled = false where id = $1', [users.other]);
      await owner('update public.profiles set deleted_at = now() where id = $1', [users.other]);
      const id = crypto.randomUUID();
      workIds.push(id);
      await owner('insert into public.works (id, owner_id, title, comments_enabled) values ($1, $2, $3, false)',
        [id, users.other, '삭제 소유자']);
      expect(await commentsEnabled(id)).toBe(true);
    });

    it('does not let an authenticated client choose comments_enabled on insert', async () => {
      const err = await errorOf(run(users.writer,
        'insert into public.works (id, owner_id, title, comments_enabled) values ($1, $2, $3, true)',
        [crypto.randomUUID(), users.writer, '권한 없음']));
      expect(err.code).toBe('42501');
    });

    it('lets a user change only their own default', async () => {
      await run(users.reader, 'update public.profiles set default_comments_enabled = false where id = $1', [users.writer]);
      expect((await profile(users.writer)).default_comments_enabled).toBe(true);
    });
  });

  describe('pen name 14-day guard (D-06)', () => {
    it('lets a reader become a writer without a prior timestamp and records the DB time', async () => {
      expect((await profile(users.reader)).pen_name_set_at).toBeNull();
      await run(users.reader, "update public.profiles set role = 'writer', pen_name = $2, pen_name_bio = '소개' where id = $1",
        [users.reader, `전환Ab${tag}`]);
      const p = await profile(users.reader);
      expect(p.pen_name).toBe(`전환Ab${tag}`);
      expect(p.pen_name_set_at).not.toBeNull();
      expect(Math.abs(Date.now() - p.pen_name_set_at!.getTime())).toBeLessThan(5 * 60_000);
    });

    it('rejects a change within 14 days with the next allowed time as the hint', async () => {
      await backdate(users.writer, '13 days 23 hours');
      const err = await errorOf(run(users.writer, 'update public.profiles set pen_name = $2 where id = $1',
        [users.writer, `새이름${tag}`]));
      expect(err.message).toContain('pen_name_change_too_soon');
      expect(err.hint).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      // The hint is the next allowed time (set_at + 336h) rounded up to the second.
      const setAt = (await profile(users.writer)).pen_name_set_at!.getTime();
      const hinted = new Date(err.hint!).getTime();
      expect(hinted).toBeGreaterThanOrEqual(setAt + 336 * 3_600_000);
      expect(hinted - (setAt + 336 * 3_600_000)).toBeLessThan(1_000);
      expect((await profile(users.writer)).pen_name).toBe(`설정${tag}`);
    });

    it('treats a case-only change as a change (rejected within 14 days)', async () => {
      await backdate(users.writer, '1 day');
      const current = (await profile(users.writer)).pen_name!;
      const err = await errorOf(run(users.writer, 'update public.profiles set pen_name = $2 where id = $1',
        [users.writer, `${current}X`.toLowerCase()]));
      expect(err.message).toContain('pen_name_change_too_soon');
    });

    it('trims surrounding whitespace (incl. tab and full-width space) so a padded same name is not a change', async () => {
      await backdate(users.writer, '2 days');
      const before = await profile(users.writer);
      await run(users.writer, 'update public.profiles set pen_name = $2 where id = $1',
        [users.writer, `\t${before.pen_name}\u3000 `]);
      const after = await profile(users.writer);
      expect(after.pen_name).toBe(before.pen_name);
      expect(after.pen_name_set_at!.getTime()).toBe(before.pen_name_set_at!.getTime());
    });

    it('allows a change after the 14-day boundary and resets the timestamp', async () => {
      await backdate(users.writer, '14 days 1 second');
      const before = (await profile(users.writer)).pen_name_set_at!;
      await run(users.writer, 'update public.profiles set pen_name = $2 where id = $1', [users.writer, `바뀐${tag}`]);
      const p = await profile(users.writer);
      expect(p.pen_name).toBe(`바뀐${tag}`);
      expect(p.pen_name_set_at!.getTime()).toBeGreaterThan(before.getTime());
    });

    it('keeps the timestamp when saving the same name or only the bio', async () => {
      await backdate(users.writer, '3 days');
      const before = (await profile(users.writer)).pen_name_set_at!.getTime();
      await run(users.writer, 'update public.profiles set pen_name = pen_name, pen_name_bio = $2 where id = $1',
        [users.writer, '소개만 바꿈']);
      const p = await profile(users.writer);
      expect(p.pen_name_bio).toBe('소개만 바꿈');
      expect(p.pen_name_set_at!.getTime()).toBe(before);
    });

    it('blocks direct pen_name_set_at updates (grant revoked, trigger keeps OLD)', async () => {
      const err = await errorOf(run(users.writer,
        "update public.profiles set pen_name_set_at = now() - interval '30 days' where id = $1", [users.writer]));
      expect(err.code).toBe('42501');
      const before = (await profile(users.writer)).pen_name_set_at!.getTime();
      await owner("update public.profiles set pen_name_set_at = now() - interval '30 days' where id = $1", [users.writer]);
      expect((await profile(users.writer)).pen_name_set_at!.getTime()).toBe(before);
    });

    it('rejects names outside 2~20 characters', async () => {
      await backdate(users.writer, '20 days');
      for (const name of ['가', 'a'.repeat(21), '  b  ', '\t\t', '\u3000\u3000', `${' '.repeat(50)}ab${'c'.repeat(19)}`]) {
        const err = await errorOf(run(users.writer, 'update public.profiles set pen_name = $2 where id = $1', [users.writer, name]));
        expect(err.message).toContain('pen_name_invalid_length');
      }
    });

    it('rejects a case-insensitive duplicate with 23505', async () => {
      await backdate(users.writer, '20 days');
      const taken = (await profile(users.reader)).pen_name!;
      const err = await errorOf(run(users.writer, 'update public.profiles set pen_name = $2 where id = $1',
        [users.writer, taken.toUpperCase()]));
      expect(taken.toUpperCase()).not.toBe(taken);
      expect(err.code).toBe('23505');
      const padded = await errorOf(run(users.writer, 'update public.profiles set pen_name = $2 where id = $1',
        [users.writer, ` ${taken} `]));
      expect(padded.code).toBe('23505');
    });

    it('rejects clearing the name outside account deletion', async () => {
      const err = await errorOf(run(users.writer, 'update public.profiles set pen_name = null where id = $1', [users.writer]));
      expect(err.message).toContain('pen_name_required');
    });

    it('lets purge_account_data null the pen name fields', async () => {
      await owner('select public.purge_account_data($1::uuid)', [users.reader]);
      const p = await profile(users.reader);
      expect(p.pen_name).toBeNull();
      expect(p.pen_name_bio).toBeNull();
      expect(p.pen_name_set_at).toBeNull();
    });
  });

  describe('grants', () => {
    it('authenticated may update default_comments_enabled and pen_name but not pen_name_set_at', async () => {
      const rows = await owner(`select column_name, privilege_type from information_schema.column_privileges
        where table_schema = 'public' and table_name = 'profiles' and grantee = 'authenticated'
          and privilege_type = 'UPDATE'
          and column_name in ('default_comments_enabled', 'pen_name', 'pen_name_set_at')`);
      const cols = rows.map((r) => (r as unknown as { column_name: string }).column_name).sort();
      expect(cols).toEqual(['default_comments_enabled', 'pen_name']);
    });

    it('trigger functions are invoker and not executable by API roles', async () => {
      const rows = await owner(`select p.proname, p.prosecdef,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('apply_work_comment_default', 'guard_profile_pen_name_change')`);
      expect(rows).toHaveLength(2);
      for (const r of rows as unknown as { prosecdef: boolean; auth_exec: boolean; anon_exec: boolean }[]) {
        expect(r.prosecdef).toBe(false);
        expect(r.auth_exec).toBe(false);
        expect(r.anon_exec).toBe(false);
      }
    });
  });
});
