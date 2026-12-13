import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, createTestUser, deleteTestUser, pgPool } from '../helpers/db';
import { assertDisposableRef } from '../helpers/disposable-ref';

/**
 * 22-01 / LIB-02 · LIB-04 (D-02 · D-06) on the disposable Supabase project with 0061 applied.
 * - work_subscriptions keeps its row: toggle flips notify (PK and created_at kept), races end consistent.
 * - set_reading_progress_hidden only flips hidden_at; chapter_id, updated_at and completion stay.
 *   The next progress upsert clears hidden_at (trigger), so a re-read brings the work back.
 * - Anonymous, other, suspended and OAuth-bearer callers are refused.
 * Fixtures are committed through independent connections (races need two sessions); afterAll
 * removes only the rows it created. Runs only against the disposable ref (never the shared one).
 */
const disposableRef = (process.env.MCP_DISPOSABLE_PROJECT_REF || process.env.TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF || '').trim();
const ready = Boolean(disposableRef && process.env.SUPABASE_DB_URL && process.env.NEXT_PUBLIC_SUPABASE_URL
  && process.env.SUPABASE_SERVICE_ROLE_KEY);

type Claims = Record<string, unknown> | null;

describe.skipIf(!ready)('reader library storage contract (0061, disposable DB)', { timeout: 120_000 }, () => {
  const admin = ready ? adminClient() : (null as never);
  const sql = ready ? pgPool(6) : (null as never);
  const users: string[] = [];
  const works: string[] = [];

  beforeAll(() => {
    assertDisposableRef({ ...process.env, MCP_DISPOSABLE_PROJECT_REF: disposableRef });
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      if (works.length) {
        await sql`delete from public.chapter_reading_state where work_id = any(${works}::uuid[])`;
        await sql`delete from public.reading_progress where work_id = any(${works}::uuid[])`;
        await sql`delete from public.work_subscriptions where work_id = any(${works}::uuid[])`;
      }
    } finally {
      await sql.end();
      for (const id of users) await deleteTestUser(id).catch(() => {});
    }
  }, 180_000);

  async function newUser() {
    const user = await createTestUser();
    users.push(user.id);
    return user.id;
  }

  async function createWork() {
    const owner = await newUser();
    const { data, error } = await admin.rpc('create_work', {
      p_owner_id: owner, p_title: 'library 0061', p_synopsis: null, p_cover_image_url: null, p_genre: null,
    });
    if (error) throw error;
    works.push(data as string);
    return data as string;
  }

  async function createChapter(workId: string, order = 1) {
    const rows = await sql`insert into public.chapters (work_id, title, content, order_index, is_published, published_at)
      values (${workId}, 'library chapter', 'body', ${order}, true, now()) returning id`;
    return rows[0].id as string;
  }

  const userClaims = (id: string): Claims => ({ sub: id, role: 'authenticated' });
  const oauthClaims = (id: string): Claims => ({ sub: id, role: 'authenticated', client_id: 'library-0061-test-client' });

  /** Runs one statement as PostgREST would for `claims` (role authenticated) in its own committed transaction. */
  function asCaller<T = Record<string, unknown>>(claims: Claims, text: string, params: unknown[]) {
    return sql.begin(async (tx) => {
      if (claims) {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
        await tx`select set_config('request.jwt.claim.sub', ${String(claims.sub)}, true)`;
      }
      await tx`set local role authenticated`;
      return (await tx.unsafe(text, params as never[])) as unknown as T[];
    });
  }
  const toggle = async (claims: Claims, workId: string) =>
    (await asCaller<{ state: boolean }>(claims, 'select public.toggle_work_subscriptions($1::uuid) as state', [workId]))[0].state;
  const hide = async (claims: Claims, workId: string, hidden: boolean) =>
    (await asCaller<{ ok: boolean }>(claims, 'select public.set_reading_progress_hidden($1::uuid, $2::boolean) as ok', [workId, hidden]))[0].ok;

  async function subscriptionRows(workId: string, userId: string) {
    return sql`select work_id, user_id, notify, created_at from public.work_subscriptions
      where work_id = ${workId} and user_id = ${userId}`;
  }
  async function progressRow(workId: string, userId: string) {
    const rows = await sql`select chapter_id, updated_at, hidden_at from public.reading_progress
      where work_id = ${workId} and user_id = ${userId}`;
    return rows[0] as { chapter_id: string; updated_at: Date; hidden_at: Date | null } | undefined;
  }
  async function suspend(userId: string) {
    await sql.begin(async (tx) => {
      await tx`select set_config('app.sanction_cache_writer', 'on', true)`;
      await tx`update public.profiles set sanction_kind = 'permanent_suspension' where id = ${userId}`;
    });
  }

  /** Reader with a committed reading_progress row on a fresh work (and a completed chapter_reading_state). */
  async function readerWithProgress() {
    const workId = await createWork();
    const chapterId = await createChapter(workId);
    const user = await newUser();
    await sql`insert into public.reading_progress (user_id, work_id, chapter_id, updated_at)
      values (${user}, ${workId}, ${chapterId}, '2026-01-02T03:04:05Z')`;
    await sql`insert into public.chapter_reading_state
        (user_id, chapter_id, work_id, scroll_ratio, max_scroll_ratio, active_ms, completed_at, session_id)
      values (${user}, ${chapterId}, ${workId}, 1, 1, 60000, '2026-01-02T03:04:05Z', gen_random_uuid())`;
    return { workId, chapterId, user };
  }
  async function completion(workId: string, userId: string) {
    return sql`select chapter_id, completed_at, max_scroll_ratio, active_ms from public.chapter_reading_state
      where work_id = ${workId} and user_id = ${userId} order by chapter_id`;
  }

  describe('schema', () => {
    it('notify is not null default true and hidden_at is a nullable timestamptz', async () => {
      const cols = await sql`select table_name, column_name, data_type, is_nullable, column_default
        from information_schema.columns where table_schema = 'public'
          and ((table_name = 'work_subscriptions' and column_name = 'notify')
            or (table_name = 'reading_progress' and column_name = 'hidden_at')) order by table_name`;
      expect(cols.map((c) => ({ ...c }))).toEqual([
        { table_name: 'reading_progress', column_name: 'hidden_at', data_type: 'timestamp with time zone', is_nullable: 'YES', column_default: null },
        { table_name: 'work_subscriptions', column_name: 'notify', data_type: 'boolean', is_nullable: 'NO', column_default: 'true' },
      ]);
    });

    it('replaying 0061 over pre-existing rows keeps them subscribed and visible (rolled back)', async () => {
      const workId = await createWork();
      const chapterId = await createChapter(workId);
      const user = await newUser();
      const migration = readFileSync('supabase/migrations/0061_reader_library.sql', 'utf8')
        .replace(/^﻿/, '').replace(/^begin;|^commit;|^notify pgrst,.*$/gm, '');
      const marker = new Error('rollback');
      await expect(sql.begin(async (tx) => {
        await tx.unsafe(`alter table public.work_subscriptions drop column notify;
          alter table public.reading_progress drop column hidden_at cascade;`);
        await tx`insert into public.work_subscriptions (work_id, user_id) values (${workId}, ${user})`;
        await tx`insert into public.reading_progress (user_id, work_id, chapter_id) values (${user}, ${workId}, ${chapterId})`;
        await tx.unsafe(migration);
        const [sub] = await tx`select notify from public.work_subscriptions where work_id = ${workId} and user_id = ${user}`;
        const [progress] = await tx`select hidden_at from public.reading_progress where work_id = ${workId} and user_id = ${user}`;
        expect(sub.notify).toBe(true);
        expect(progress.hidden_at).toBeNull();
        throw marker;
      })).rejects.toBe(marker);
      expect(await subscriptionRows(workId, user)).toHaveLength(0);
    });
  });

  describe('toggle_work_subscriptions (D-02)', () => {
    it('inserts notify=true, then flips the same row (PK and created_at kept)', async () => {
      const workId = await createWork();
      const user = await newUser();
      expect(await toggle(userClaims(user), workId)).toBe(true);
      const [first] = await subscriptionRows(workId, user);
      expect(first.notify).toBe(true);
      expect(await toggle(userClaims(user), workId)).toBe(false);
      const off = await subscriptionRows(workId, user);
      expect(off).toHaveLength(1);
      expect(off[0]).toMatchObject({ notify: false, created_at: first.created_at });
      expect(await toggle(userClaims(user), workId)).toBe(true);
      const on = await subscriptionRows(workId, user);
      expect(on).toHaveLength(1);
      expect(on[0]).toMatchObject({ notify: true, created_at: first.created_at });
    });

    it('two concurrent toggles from an empty state end off with a single row', async () => {
      const workId = await createWork();
      const user = await newUser();
      const results = await Promise.all([toggle(userClaims(user), workId), toggle(userClaims(user), workId)]);
      expect([...results].sort()).toEqual([false, true]);
      const rows = await subscriptionRows(workId, user);
      expect(rows).toHaveLength(1);
      expect(rows[0].notify).toBe(false);
    });

    it('two concurrent toggles from notify=true end on', async () => {
      const workId = await createWork();
      const user = await newUser();
      expect(await toggle(userClaims(user), workId)).toBe(true);
      const results = await Promise.all([toggle(userClaims(user), workId), toggle(userClaims(user), workId)]);
      expect([...results].sort()).toEqual([false, true]);
      const rows = await subscriptionRows(workId, user);
      expect(rows).toHaveLength(1);
      expect(rows[0].notify).toBe(true);
    });

    it("never touches another user's row", async () => {
      const workId = await createWork();
      const user = await newUser();
      const other = await newUser();
      expect(await toggle(userClaims(other), workId)).toBe(true);
      expect(await toggle(userClaims(user), workId)).toBe(true);
      expect(await toggle(userClaims(user), workId)).toBe(false);
      expect((await subscriptionRows(workId, other))[0].notify).toBe(true);
    });

    it('refuses anonymous, suspended and OAuth-bearer callers without writing', async () => {
      const workId = await createWork();
      await expect(toggle(null, workId)).rejects.toThrow(/write_access_denied/);
      const user = await newUser();
      await expect(toggle(oauthClaims(user), workId)).rejects.toMatchObject({ code: '42501', message: 'browser session required' });
      await suspend(user);
      await expect(toggle(userClaims(user), workId)).rejects.toThrow(/write_access_denied/);
      expect(await subscriptionRows(workId, user)).toHaveLength(0);
    });
  });

  describe('set_reading_progress_hidden (D-06)', () => {
    it('hide and undo flip only hidden_at; progress and completion stay', async () => {
      const { workId, chapterId, user } = await readerWithProgress();
      const before = await progressRow(workId, user);
      const done = await completion(workId, user);
      expect(await hide(userClaims(user), workId, true)).toBe(true);
      const hidden = await progressRow(workId, user);
      expect(hidden?.hidden_at).toBeInstanceOf(Date);
      expect(hidden).toMatchObject({ chapter_id: chapterId, updated_at: before!.updated_at });
      expect(await completion(workId, user)).toEqual(done);

      expect(await hide(userClaims(user), workId, false)).toBe(true);
      expect(await progressRow(workId, user)).toEqual({ chapter_id: chapterId, updated_at: before!.updated_at, hidden_at: null });
      expect(await completion(workId, user)).toEqual(done);
    });

    it('the next progress upsert clears hidden_at (re-read brings the work back)', async () => {
      const { workId, user } = await readerWithProgress();
      const next = await createChapter(workId, 2);
      expect(await hide(userClaims(user), workId, true)).toBe(true);
      // Same payload as upsertReadingProgress before 22-02 (no hidden_at): the trigger unhides.
      await asCaller(userClaims(user), `insert into public.reading_progress (user_id, work_id, chapter_id, updated_at)
        values ($1::uuid, $2::uuid, $3::uuid, now())
        on conflict (user_id, work_id) do update set chapter_id = excluded.chapter_id, updated_at = excluded.updated_at`,
      [user, workId, next]);
      const row = await progressRow(workId, user);
      expect(row).toMatchObject({ chapter_id: next, hidden_at: null });
      // Re-saving the same chapter (only updated_at moves) also unhides.
      expect(await hide(userClaims(user), workId, true)).toBe(true);
      await asCaller(userClaims(user), 'update public.reading_progress set updated_at = now() where user_id = $1::uuid and work_id = $2::uuid',
        [user, workId]);
      expect((await progressRow(workId, user))?.hidden_at).toBeNull();
    });

    it("cannot hide another user's progress", async () => {
      const { workId, user } = await readerWithProgress();
      const other = await newUser();
      expect(await hide(userClaims(other), workId, true)).toBe(false);
      expect((await progressRow(workId, user))?.hidden_at).toBeNull();
    });

    it('refuses anonymous, suspended and OAuth-bearer callers without writing', async () => {
      const { workId, user } = await readerWithProgress();
      await expect(hide(null, workId, true)).rejects.toThrow(/write_access_denied/);
      await expect(hide(oauthClaims(user), workId, true)).rejects.toMatchObject({ code: '42501', message: 'browser session required' });
      await suspend(user);
      await expect(hide(userClaims(user), workId, true)).rejects.toThrow(/write_access_denied/);
      expect((await progressRow(workId, user))?.hidden_at).toBeNull();
    });

    it('anon cannot execute the RPC at all', async () => {
      const { workId } = await readerWithProgress();
      await expect(sql.begin(async (tx) => {
        await tx`set local role anon`;
        await tx`select public.set_reading_progress_hidden(${workId}::uuid, true)`;
      })).rejects.toThrow(/permission denied/);
    });
  });
});
