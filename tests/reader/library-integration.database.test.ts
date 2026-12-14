import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminClient, anonClient, createTestUser, deleteTestUser, pgPool, signedInClient } from '../helpers/db';
import { assertDisposableRef } from '../helpers/disposable-ref';
import { listRecentlyRead, upsertReadingProgress } from '../../lib/reader/progress';
import { getSubscriptionState, toggleSubscription } from '../../lib/reader/subscriptions';
import { listLibraryReading, setLibraryReadingHidden } from '../../lib/reader/library-reading';
import { listLibraryFavorites } from '../../lib/reader/library-favorites';
import { listLibraryOwned } from '../../lib/reader/library-owned';
import { listLibrarySubscriptions } from '../../lib/reader/library-subscriptions';
import { getAuthorSubscriptionState, toggleAuthorSubscription } from '../../lib/author/subscriptions';

/**
 * 22-07 / LIB-01..05 cross-path integration on the disposable Supabase project (0061 applied).
 * The real lib functions run as signed-in sessions (RLS + RPCs), so the home, work detail and
 * library tabs are checked against the same stored rows. Fixtures are committed and removed in afterAll.
 */
const disposableRef = (process.env.MCP_DISPOSABLE_PROJECT_REF || process.env.TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF || '').trim();
const ready = Boolean(disposableRef && process.env.SUPABASE_DB_URL && process.env.NEXT_PUBLIC_SUPABASE_URL
  && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);

type Claims = Record<string, unknown> | null;
type Account = { id: string; email?: string };

describe.skipIf(!ready)('reader library integration (0061, disposable DB)', { timeout: 180_000 }, () => {
  const admin = ready ? adminClient() : (null as never);
  const sql = ready ? pgPool(4) : (null as never);
  const users: string[] = [];
  const works: string[] = [];

  beforeAll(() => {
    assertDisposableRef({ ...process.env, MCP_DISPOSABLE_PROJECT_REF: disposableRef });
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      if (works.length) {
        const w = works;
        await sql`delete from public.entitlements where work_id = any(${w}::uuid[])`.catch(() => {});
        await sql`delete from public.work_bookmarks where work_id = any(${w}::uuid[])`.catch(() => {});
        await sql`delete from public.chapter_reading_state where work_id = any(${w}::uuid[])`.catch(() => {});
        await sql`delete from public.reading_progress where work_id = any(${w}::uuid[])`.catch(() => {});
        await sql`delete from public.work_subscriptions where work_id = any(${w}::uuid[])`.catch(() => {});
      }
      if (users.length) {
        await sql`delete from public.author_subscriptions where user_id = any(${users}::uuid[]) or author_id = any(${users}::uuid[])`.catch(() => {});
      }
      if (works.length) {
        await sql`delete from public.chapters where work_id = any(${works}::uuid[])`.catch(() => {});
        await sql`delete from public.works where id = any(${works}::uuid[])`.catch(() => {});
      }
    } finally {
      await sql.end();
      for (const id of users) await deleteTestUser(id).catch(() => {});
    }
  }, 240_000);

  async function newUser(): Promise<Account> {
    const user = await createTestUser();
    users.push(user.id);
    return { id: user.id, email: user.email };
  }

  async function newAuthor() {
    const author = await newUser();
    await sql`update public.profiles set role = 'writer', pen_name = ${'Lib' + author.id.slice(0, 8)} where id = ${author.id}`;
    return author;
  }

  async function createWork(owner: Account, title = 'library integration') {
    const { data, error } = await admin.rpc('create_work', {
      p_owner_id: owner.id, p_title: title, p_synopsis: null, p_cover_image_url: null, p_genre: null,
    });
    if (error) throw error;
    works.push(data as string);
    return data as string;
  }

  async function createChapter(workId: string, order: number, publishedAt = new Date().toISOString()) {
    const rows = await sql`insert into public.chapters (work_id, title, content, order_index, is_published, published_at)
      values (${workId}, ${'chapter ' + order}, 'body', ${order}, true, ${publishedAt}) returning id`;
    return rows[0].id as string;
  }

  async function suspend(userId: string) {
    await sql.begin(async (tx) => {
      await tx`select set_config('app.sanction_cache_writer', 'on', true)`;
      await tx`update public.profiles set sanction_kind = 'permanent_suspension' where id = ${userId}`;
    });
  }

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
  const oauthClaims = (id: string): Claims => ({ sub: id, role: 'authenticated', client_id: 'library-integration-client' });

  /** A reader session plus a published two-chapter work owned by a fresh author. */
  async function scenario() {
    const author = await newAuthor();
    const workId = await createWork(author);
    const ch1 = await createChapter(workId, 0);
    const ch2 = await createChapter(workId, 1);
    const reader = await newUser();
    const db = await signedInClient(reader);
    return { author, workId, ch1, ch2, reader, db };
  }

  const recentIds = async (db: SupabaseClient, userId: string) =>
    (await listRecentlyRead(db, { userId, limit: 50 })).map((r) => r.workId);
  const libraryIds = async (db: SupabaseClient, userId: string) =>
    (await listLibraryReading(db, { userId })).items.map((r) => r.workId);

  describe('hide -> excluded -> re-read -> returns (LIB-02, D-06)', () => {
    it('excludes a hidden work from home and library, keeps the row, and a re-save brings it back', async () => {
      const { workId, ch1, ch2, reader, db } = await scenario();
      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch1 });
      expect(await recentIds(db, reader.id)).toContain(workId);
      expect(await libraryIds(db, reader.id)).toContain(workId);

      expect(await setLibraryReadingHidden(db, { workId, userId: reader.id, hidden: true })).toEqual({ updated: true });
      expect(await recentIds(db, reader.id)).not.toContain(workId);
      expect(await libraryIds(db, reader.id)).not.toContain(workId);
      const [stored] = await sql`select chapter_id, hidden_at from public.reading_progress where user_id = ${reader.id} and work_id = ${workId}`;
      expect(stored.chapter_id).toBe(ch1);
      expect(stored.hidden_at).toBeInstanceOf(Date);

      // Undo (the 5-second action) restores both lists without any new read.
      expect(await setLibraryReadingHidden(db, { workId, userId: reader.id, hidden: false })).toEqual({ updated: true });
      expect(await recentIds(db, reader.id)).toContain(workId);
      expect(await libraryIds(db, reader.id)).toContain(workId);

      // Hide again, then reading a chapter re-saves progress and clears hidden_at.
      await setLibraryReadingHidden(db, { workId, userId: reader.id, hidden: true });
      expect(await libraryIds(db, reader.id)).not.toContain(workId);
      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch2 });
      const home = (await listRecentlyRead(db, { userId: reader.id })).find((r) => r.workId === workId);
      expect(home?.chapterId).toBe(ch2);
      const lib = (await listLibraryReading(db, { userId: reader.id })).items.find((r) => r.workId === workId);
      expect(lib).toMatchObject({ chapterId: ch2, chapterNumber: 2, totalChapters: 2, unavailable: false });
      expect(lib?.readHref).toBe(`/works/${workId}/chapters/${ch2}`);
    });

    it('a hidden row does not eat the page limit of other works', async () => {
      const { workId, ch1, reader, db } = await scenario();
      const author2 = await newAuthor();
      const work2 = await createWork(author2, 'second read');
      const c2 = await createChapter(work2, 0);
      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch1 });
      await upsertReadingProgress(db, { userId: reader.id, workId: work2, chapterId: c2 });
      await setLibraryReadingHidden(db, { workId: work2, userId: reader.id, hidden: true });
      const recent = await listRecentlyRead(db, { userId: reader.id, limit: 1 });
      expect(recent.map((r) => r.workId)).toEqual([workId]);
      const page = await listLibraryReading(db, { userId: reader.id });
      expect(page.total).toBe(1);
    });
  });

  describe('work subscription on/off -> same notify everywhere (LIB-04, D-02)', () => {
    it('detail state and library row show the same notify value; the row survives off', async () => {
      const { workId, reader, db } = await scenario();
      const row = async () => (await listLibrarySubscriptions(db, { userId: reader.id })).works.items.find((i) => i.workId === workId);

      expect(await getSubscriptionState(db, { workId, userId: reader.id })).toBe(false);
      expect(await row()).toBeUndefined();

      expect(await toggleSubscription(db, { workId, userId: reader.id })).toEqual({ subscribed: true });
      expect(await getSubscriptionState(db, { workId, userId: reader.id })).toBe(true);
      expect((await row())?.notify).toBe(true);
      const subscribedAt = (await row())?.subscribedAt;

      expect(await toggleSubscription(db, { workId, userId: reader.id })).toEqual({ subscribed: false });
      expect(await getSubscriptionState(db, { workId, userId: reader.id })).toBe(false);
      const off = await row();
      expect(off).toBeDefined();
      expect(off?.notify).toBe(false);
      expect(off?.subscribedAt).toBe(subscribedAt);

      expect(await toggleSubscription(db, { workId, userId: reader.id })).toEqual({ subscribed: true });
      expect((await row())?.notify).toBe(true);
      expect(await getSubscriptionState(db, { workId, userId: reader.id })).toBe(true);
    });
  });

  describe('author subscription on/off keeps the library row (LIB-04, D-01)', () => {
    it('toggling off keeps the author row with notify=false and does not touch the work section', async () => {
      const { author, workId, reader, db } = await scenario();
      await toggleSubscription(db, { workId, userId: reader.id });

      const on = await toggleAuthorSubscription(db, author.id);
      expect(on).toMatchObject({ ok: true, notify: true });
      let subs = await listLibrarySubscriptions(db, { userId: reader.id });
      expect(subs.authorsError).toBeNull();
      expect(subs.authors?.items.find((a) => a.authorId === author.id)).toMatchObject({ notify: true, linkable: true });

      const off = await toggleAuthorSubscription(db, author.id);
      expect(off).toMatchObject({ ok: true, notify: false });
      expect(await getAuthorSubscriptionState(db, author.id)).toEqual({ ok: true, notify: false });
      subs = await listLibrarySubscriptions(db, { userId: reader.id });
      const kept = subs.authors?.items.find((a) => a.authorId === author.id);
      expect(kept).toBeDefined();
      expect(kept?.notify).toBe(false);
      expect(subs.works.items.find((w) => w.workId === workId)?.notify).toBe(true);
    });
  });

  describe('favorites new-chapter badge (LIB-03, D-03)', () => {
    it('is on until the reader catches up, and returns when a newer public chapter appears', async () => {
      const { workId, ch1, ch2, reader, db } = await scenario();
      await sql`insert into public.work_bookmarks (work_id, user_id, created_at)
        values (${workId}, ${reader.id}, now() - interval '1 day')`;
      const item = async () => (await listLibraryFavorites(db, { userId: reader.id })).items.find((i) => i.workId === workId);

      // No progress: a chapter published after the bookmark counts as new.
      expect(await item()).toMatchObject({ newChapter: true, hasProgress: false, publicChapterCount: 2 });

      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch1 });
      expect(await item()).toMatchObject({ newChapter: true, hasProgress: true });

      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch2 });
      const caughtUp = await item();
      expect(caughtUp).toMatchObject({ newChapter: false, hasProgress: true });
      expect(caughtUp?.readHref).toBe(`/works/${workId}/chapters/${ch2}`);

      // Hiding the work from "continue reading" does not change the favorites badge or progress link.
      await setLibraryReadingHidden(db, { workId, userId: reader.id, hidden: true });
      expect(await item()).toMatchObject({ newChapter: false, hasProgress: true });

      const ch3 = await createChapter(workId, 2);
      const fresh = await item();
      expect(fresh).toMatchObject({ newChapter: true, publicChapterCount: 3 });
      expect(ch3).toBeTruthy();
    });
  });

  describe('owned tab state (LIB-05, D-07)', () => {
    it('shows owned, rented and expired by state and the owned filter keeps only owned chapters', async () => {
      const { workId: ownedWork, reader, db } = await scenario();
      const rentedWork = await createWork(await newAuthor(), 'rented');
      await createChapter(rentedWork, 0);
      const expiredWork = await createWork(await newAuthor(), 'expired');
      await createChapter(expiredWork, 0);

      const ent = (work: string, type: string, startsAt: string, expiresAt: string | null, tag: string) =>
        sql`insert into public.entitlements (user_id, work_id, chapter_id, entitlement_type, starts_at, expires_at, source_type, source_id)
          values (${reader.id}, ${work}, null, ${type}, ${startsAt}, ${expiresAt}, 'TEST_FIXTURE', ${tag + reader.id})`;
      await ent(ownedWork, 'PERMANENT', new Date(Date.now() - 86_400_000).toISOString(), null, 'o-');
      await ent(rentedWork, 'RENTAL', new Date(Date.now() - 86_400_000).toISOString(), new Date(Date.now() + 86_400_000).toISOString(), 'r-');
      await ent(expiredWork, 'RENTAL', new Date(Date.now() - 3 * 86_400_000).toISOString(), new Date(Date.now() - 86_400_000).toISOString(), 'e-');

      const all = await listLibraryOwned(db, { userId: reader.id, own: 'all' });
      const states = Object.fromEntries(all.items.map((i) => [i.workId, i.state]));
      expect(states).toEqual({ [ownedWork]: 'owned', [rentedWork]: 'rented', [expiredWork]: 'expired' });
      expect(all.items.find((i) => i.workId === ownedWork)).toMatchObject({ ownedChapterCount: 2, publicChapterCount: 2 });

      const onlyOwned = await listLibraryOwned(db, { userId: reader.id, own: 'owned' });
      expect(onlyOwned.items.map((i) => i.workId)).toEqual([ownedWork]);
    });
  });

  describe('callers that must be blocked', () => {
    it('anonymous callers cannot hide, toggle or subscribe', async () => {
      const { workId, reader } = await scenario();
      const anon = anonClient();
      const hide = await setLibraryReadingHidden(anon, { workId, userId: reader.id, hidden: true });
      expect(hide.denied).toBeDefined();
      expect(hide.updated).toBeUndefined();
      const toggled = await toggleSubscription(anon, { workId, userId: reader.id });
      expect(toggled.denied).toBeDefined();
      const rows = await sql`select 1 from public.work_subscriptions where work_id = ${workId}`;
      expect(rows).toHaveLength(0);
    });

    it("another user cannot hide or read someone else's progress and subscription rows", async () => {
      const { author, workId, ch1, reader, db } = await scenario();
      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch1 });
      await toggleSubscription(db, { workId, userId: reader.id });

      const other = await newUser();
      const otherDb = await signedInClient(other);
      expect(await setLibraryReadingHidden(otherDb, { workId, userId: other.id, hidden: true })).toEqual({ updated: false });
      // A forged userId (the reader's) fails closed at the write-access check.
      const forged = await setLibraryReadingHidden(otherDb, { workId, userId: reader.id, hidden: true });
      expect(forged.denied).toBeDefined();
      expect((await listLibraryReading(otherDb, { userId: reader.id })).items).toEqual([]);
      expect((await listLibrarySubscriptions(otherDb, { userId: reader.id })).works.items).toEqual([]);
      const [row] = await sql`select hidden_at from public.reading_progress where user_id = ${reader.id} and work_id = ${workId}`;
      expect(row.hidden_at).toBeNull();
      expect(await recentIds(db, reader.id)).toContain(workId);
      expect(author.id).not.toBe(other.id);
    });

    it('suspended accounts are refused for hide, work and author toggles, and progress saves are skipped', async () => {
      const { author, workId, ch1, ch2, reader, db } = await scenario();
      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch1 });
      await toggleSubscription(db, { workId, userId: reader.id });
      await suspend(reader.id);

      const hide = await setLibraryReadingHidden(db, { workId, userId: reader.id, hidden: true });
      expect(hide.denied).toBeDefined();
      const toggled = await toggleSubscription(db, { workId, userId: reader.id });
      expect(toggled.denied).toBeDefined();
      expect(toggled.subscribed).toBe(true);
      const authorToggle = await toggleAuthorSubscription(db, author.id);
      expect(authorToggle.ok).toBe(false);

      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch2 });
      const [row] = await sql`select chapter_id, hidden_at from public.reading_progress where user_id = ${reader.id} and work_id = ${workId}`;
      expect(row).toMatchObject({ chapter_id: ch1, hidden_at: null });
      const [sub] = await sql`select notify from public.work_subscriptions where user_id = ${reader.id} and work_id = ${workId}`;
      expect(sub.notify).toBe(true);
      // Reads are never blocked by suspension.
      expect(await libraryIds(db, reader.id)).toContain(workId);
    });

    it('OAuth bearer callers are rejected by every library write and author-list RPC', async () => {
      const { author, workId, ch1, reader, db } = await scenario();
      await upsertReadingProgress(db, { userId: reader.id, workId, chapterId: ch1 });
      const claims = oauthClaims(reader.id);
      const denied = { code: '42501', message: 'browser session required' };
      await expect(asCaller(claims, 'select public.set_reading_progress_hidden($1::uuid, true)', [workId])).rejects.toMatchObject(denied);
      await expect(asCaller(claims, 'select public.toggle_work_subscriptions($1::uuid)', [workId])).rejects.toMatchObject(denied);
      await expect(asCaller(claims, 'select public.toggle_author_subscriptions($1::uuid)', [author.id])).rejects.toMatchObject(denied);
      await expect(asCaller(claims, 'select * from public.list_my_author_subscriptions()', [])).rejects.toMatchObject(denied);
      const [row] = await sql`select hidden_at from public.reading_progress where user_id = ${reader.id} and work_id = ${workId}`;
      expect(row.hidden_at).toBeNull();
      expect(await sql`select 1 from public.work_subscriptions where user_id = ${reader.id}`).toHaveLength(0);
      expect(await sql`select 1 from public.author_subscriptions where user_id = ${reader.id}`).toHaveLength(0);
    });
  });
});
