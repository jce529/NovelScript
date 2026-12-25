import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser } from '../helpers/db';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/**
 * 29-01 (0059_comments_foundation.sql) on a disposable Supabase project.
 * Users are real Auth users (so handle_new_user runs); RPC calls run on direct Postgres
 * connections as `authenticated` / `anon` with PostgREST-style JWT claims, one transaction each,
 * so concurrent requests are real concurrent transactions.
 * Requires SUPABASE_DB_URL + NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY and
 * a disposable ref (MCP_DISPOSABLE_PROJECT_REF or TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF). A skip is not a pass.
 */
const ready = Boolean(disposableRef() && process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

type Who = { id: string | null; oauth?: boolean };
type Item = {
  id: string; parent_id: string | null; state: 'visible' | 'deleted' | 'hidden'; body: string | null;
  author_name: string | null; author_role: 'writer' | 'reader' | null; is_work_author: boolean; is_mine: boolean;
  like_count: number | null; liked: boolean; edited: boolean; created_at: string;
  replies?: Item[]; reply_count?: number;
};
type Page = {
  total: number; comments_enabled: boolean; viewer_blocker: string | null; items: Item[];
  next_cursor: { id: string; like_count: number } | null;
};

describe.skipIf(!ready)('comments foundation (0059, disposable DB)', () => {
  let sql: ReturnType<typeof postgres>;
  const users: Record<'writer' | 'vA' | 'vB' | 'unverified' | 'suspended' | 'burst', string> = {
    writer: '', vA: '', vB: '', unverified: '', suspended: '', burst: '',
  };
  const workIds: string[] = [];
  let wOpen: string; let wClosed: string; let wOther: string;
  let c1: string; let c2: string; let cDraft: string; let cClosed: string; let cOther: string;
  const uuid = () => crypto.randomUUID();
  const owner = (text: string, params: unknown[] = []) =>
    sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);

  /** One transaction as the given caller (anon when id is null); commits unless fn throws. */
  async function as<T>(who: Who, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return sql.begin(async (tx) => {
      const claims = who.id
        ? { sub: who.id, role: 'authenticated', ...(who.oauth ? { client_id: 'mcp-test-client' } : {}) }
        : { role: 'anon' };
      await tx.unsafe("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
        [JSON.stringify(claims), who.id ?? '']);
      await tx.unsafe(`set local role ${who.id ? 'authenticated' : 'anon'}`);
      return fn(tx);
    }) as Promise<T>;
  }
  async function call<T>(who: Who, text: string, params: unknown[] = []): Promise<T> {
    return as(who, async (tx) => {
      const rows = await tx.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
      return Object.values(rows[0] as object)[0] as T;
    });
  }
  const create = (who: Who, work: string, chapter: string, body: string, parent: string | null = null) =>
    call<{ id: string; parent_id: string | null }>(who,
      'select public.create_comment($1::uuid, $2::uuid, $3::text, $4::uuid) as r', [work, chapter, body, parent]);
  const edit = (who: Who, id: string, body: string) =>
    call<{ id: string; edited_at: string }>(who, 'select public.edit_comment($1::uuid, $2::text) as r', [id, body]);
  const remove = (who: Who, id: string) =>
    call<{ id: string; deleted_at: string }>(who, 'select public.delete_comment($1::uuid) as r', [id]);
  const like = (who: Who, id: string) =>
    call<{ liked: boolean; like_count: number }>(who, 'select public.toggle_comment_like($1::uuid) as r', [id]);
  const page = (who: Who, work: string, chapter: string, sort = 'latest', limit = 20,
    cursor: Page['next_cursor'] = null) =>
    call<Page>(who, 'select public.get_chapter_comments($1::uuid, $2::uuid, $3::text, $4::int, $5::uuid, $6::int) as r',
      [work, chapter, sort, limit, cursor?.id ?? null, cursor?.like_count ?? null]);
  const replies = (who: Who, parent: string, limit = 20, cursor: { id: string } | null = null) =>
    call<{ items: Item[]; next_cursor: { id: string } | null }>(who,
      'select public.get_comment_replies($1::uuid, $2::int, $3::uuid) as r', [parent, limit, cursor?.id ?? null]);
  const me = (id: string): Who => ({ id });
  const anon: Who = { id: null };

  async function createWork(title: string, enabled = true) {
    const id = uuid();
    await owner('insert into public.works (id, owner_id, title) values ($1, $2, $3)', [id, users.writer, title]);
    if (!enabled) await owner('update public.works set comments_enabled = false where id = $1', [id]);
    workIds.push(id);
    return id;
  }
  async function createChapter(work: string, order: number, published = true) {
    const id = uuid();
    await owner(`insert into public.chapters (id, work_id, title, content, order_index, is_published)
      values ($1, $2, $3, 'body', $4, $5)`, [id, work, `회차 ${order}`, order, published]);
    return id;
  }

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 10, prepare: false });
    const applied = await owner(`select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'reader_nickname'`);
    if (!applied.length) throw new Error('0059_comments_foundation.sql is not applied to the disposable DB');

    for (const key of Object.keys(users) as (keyof typeof users)[]) users[key] = (await createTestUser()).id;
    const verified = [users.writer, users.vA, users.vB, users.suspended, users.burst];
    await owner('update auth.users set phone_confirmed_at = now() where id = any($1::uuid[])', [verified]);
    await owner("update public.profiles set role = 'writer', pen_name = $2 where id = $1",
      [users.writer, `필명${users.writer.slice(0, 6)}`]);
    await sql.begin(async (tx) => {
      await tx.unsafe("select set_config('app.sanction_cache_writer', 'on', true)");
      await tx.unsafe("update public.profiles set sanction_kind = 'permanent_suspension' where id = $1", [users.suspended]);
    });

    wOpen = await createWork('댓글 열린 작품');
    wClosed = await createWork('댓글 닫힌 작품', false);
    wOther = await createWork('다른 작품');
    c1 = await createChapter(wOpen, 1);
    c2 = await createChapter(wOpen, 2);
    cDraft = await createChapter(wOpen, 3, false);
    cClosed = await createChapter(wClosed, 1);
    cOther = await createChapter(wOther, 1);
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      if (workIds.length) {
        await owner('delete from public.comment_likes where comment_id in (select id from public.comments where work_id = any($1::uuid[]))', [workIds]).catch(() => undefined);
        await owner('delete from public.comments where work_id = any($1::uuid[])', [workIds]).catch(() => undefined);
        await owner('delete from public.chapters where work_id = any($1::uuid[])', [workIds]);
        await owner('delete from public.works where id = any($1::uuid[])', [workIds]);
      }
    } finally {
      await sql.end();
      for (const id of Object.values(users)) if (id) await deleteTestUser(id);
    }
  }, 120_000);

  // The 5-per-minute window is exercised on purpose in one test; elsewhere age earlier rows out of it.
  beforeEach(async () => {
    if (workIds.length) {
      await owner(`update public.comments set created_at = created_at - interval '2 minutes'
        where work_id = any($1::uuid[])`, [workIds]).catch(() => undefined);
    }
  });

  describe('01-01 comments, replies, likes', () => {
    it('rejects anonymous, OAuth, unverified and suspended authors; verified accounts write trimmed bodies', async () => {
      await expect(create(anon, wOpen, c1, '익명')).rejects.toThrow('permission denied');
      await expect(create({ id: users.vA, oauth: true }, wOpen, c1, 'oauth')).rejects.toThrow('browser session required');
      await expect(create(me(users.unverified), wOpen, c1, '미인증')).rejects.toThrow('verification_required');
      await expect(create(me(users.suspended), wOpen, c1, '정지')).rejects.toThrow('write_suspended');

      const created = await create(me(users.vA), wOpen, c1, '  첫 댓글  ');
      expect(created.parent_id).toBeNull();
      const [row] = await owner('select body, author_id, work_id, chapter_id from public.comments where id = $1', [created.id]);
      expect(row).toMatchObject({ body: '첫 댓글', author_id: users.vA, work_id: wOpen, chapter_id: c1 });
    });

    it('enforces trimmed 1..800 characters on create and edit', async () => {
      await expect(create(me(users.vA), wOpen, c1, '   \n  ')).rejects.toThrow('invalid_comment_body');
      await expect(create(me(users.vA), wOpen, c1, '가'.repeat(801))).rejects.toThrow('invalid_comment_body');
      const max = await create(me(users.vA), wOpen, c1, ` ${'가'.repeat(800)} `);
      await expect(edit(me(users.vA), max.id, '나'.repeat(801))).rejects.toThrow('invalid_comment_body');
      await expect(edit(me(users.vA), max.id, '  ')).rejects.toThrow('invalid_comment_body');
      const edited = await edit(me(users.vA), max.id, '  고친 댓글 ');
      expect(edited.edited_at).toBeTruthy();
      const [row] = await owner('select body, edited_at from public.comments where id = $1', [max.id]);
      expect(row.body).toBe('고친 댓글');
      expect(row.edited_at).not.toBeNull();
    });

    it('rejects drafts, chapter/work mismatches, closed works and unknown chapters', async () => {
      await expect(create(me(users.vA), wOpen, cDraft, '초안')).rejects.toThrow('chapter_unavailable');
      await expect(create(me(users.vA), wOpen, cClosed, '불일치')).rejects.toThrow('chapter_unavailable');
      await expect(create(me(users.vA), wOpen, uuid(), '없음')).rejects.toThrow('chapter_unavailable');
      await expect(create(me(users.vA), wClosed, cClosed, '닫힘')).rejects.toThrow('comments_closed');
    });

    it('keeps replies one level deep: a reply to a reply joins the top-level thread', async () => {
      const top = await create(me(users.vA), wOpen, c2, '부모');
      const reply = await create(me(users.vB), wOpen, c2, '답글', top.id);
      expect(reply.parent_id).toBe(top.id);
      const nested = await create(me(users.writer), wOpen, c2, '답글의 답글', reply.id);
      expect(nested.parent_id).toBe(top.id);
      const [row] = await owner('select parent_id from public.comments where id = $1', [nested.id]);
      expect(row.parent_id).toBe(top.id);
      // Parent from another chapter is refused.
      await expect(create(me(users.vB), wOpen, c1, '다른 회차', top.id)).rejects.toThrow('parent_unavailable');
      await expect(create(me(users.vB), wOpen, c2, '없는 부모', uuid())).rejects.toThrow('parent_unavailable');
    });

    it('lets only the author edit or soft-delete; deleted parents keep their replies and hide the body', async () => {
      const parent = await create(me(users.vA), wOpen, c1, '지울 부모 본문-SECRET1');
      const reply = await create(me(users.vB), wOpen, c1, '남는 답글', parent.id);
      await expect(edit(me(users.vB), parent.id, '남의 글')).rejects.toThrow('not_comment_author');
      await expect(remove(me(users.vB), parent.id)).rejects.toThrow('not_comment_author');
      await expect(remove(me(users.writer), parent.id)).rejects.toThrow('not_comment_author');
      await expect(edit(me(users.vA), uuid(), '없음')).rejects.toThrow('comment_not_found');

      const deleted = await remove(me(users.vA), parent.id);
      expect(deleted.deleted_at).toBeTruthy();
      expect((await remove(me(users.vA), parent.id)).deleted_at).toBe(deleted.deleted_at); // idempotent
      await expect(edit(me(users.vA), parent.id, '되살리기')).rejects.toThrow('comment_unavailable');
      await expect(like(me(users.vB), parent.id)).rejects.toThrow('comment_unavailable');
      await expect(create(me(users.vB), wOpen, c1, '삭제된 부모에 답글', parent.id)).rejects.toThrow('parent_unavailable');
      const [row] = await owner('select deleted_at, body from public.comments where id = $1', [parent.id]);
      expect(row.deleted_at).not.toBeNull(); // soft delete, the row stays

      const result = await page(anon, wOpen, c1);
      const shown = result.items.find((item) => item.id === parent.id)!;
      expect(shown).toMatchObject({ state: 'deleted', body: null, author_name: null, like_count: null, reply_count: 1 });
      expect(shown.replies!.map((r) => [r.id, r.state, r.body])).toEqual([[reply.id, 'visible', '남는 답글']]);
      expect(JSON.stringify(result)).not.toContain('SECRET1');
    });

    it('admin-hidden comments read as placeholders and browsers cannot flip admin_hidden or read raw rows', async () => {
      const target = await create(me(users.vB), wOpen, c1, '숨길 본문-SECRET2');
      for (const who of [me(users.vB), anon]) {
        await expect(as(who, (tx) => tx.unsafe('select body from public.comments limit 1'))).rejects.toThrow('permission denied');
        await expect(as(who, (tx) => tx.unsafe('update public.comments set admin_hidden = false where id = $1', [target.id])))
          .rejects.toThrow('permission denied');
        await expect(as(who, (tx) => tx.unsafe('delete from public.comments where id = $1', [target.id]))).rejects.toThrow('permission denied');
        await expect(as(who, (tx) => tx.unsafe('select * from public.comment_likes limit 1'))).rejects.toThrow('permission denied');
      }
      await expect(as(me(users.vB), (tx) => tx.unsafe(
        `insert into public.comments (work_id, chapter_id, author_id, body) values ($1, $2, $3, 'direct')`,
        [wOpen, c1, users.vB]))).rejects.toThrow('permission denied');
      await expect(as(me(users.vB), (tx) => tx.unsafe(
        'insert into public.comment_likes (comment_id, user_id) values ($1, $2)', [target.id, users.vB])))
        .rejects.toThrow('permission denied');

      await owner('update public.comments set admin_hidden = true, admin_hidden_at = now() where id = $1', [target.id]);
      const result = await page(me(users.vB), wOpen, c1);
      expect(result.items.find((item) => item.id === target.id)).toMatchObject({ state: 'hidden', body: null, is_mine: false });
      expect(JSON.stringify(result)).not.toContain('SECRET2');
      await expect(edit(me(users.vB), target.id, '수정')).rejects.toThrow('comment_unavailable');
    });

    it('likes: any signed-in account (unverified, own comment) toggles; closed works and suspended accounts cannot', async () => {
      const target = await create(me(users.vA), wOpen, c2, '좋아요 대상');
      await expect(like(anon, target.id)).rejects.toThrow('permission denied');
      expect(await like(me(users.unverified), target.id)).toEqual({ liked: true, like_count: 1 });
      expect(await like(me(users.vA), target.id)).toEqual({ liked: true, like_count: 2 });
      expect(await like(me(users.vA), target.id)).toEqual({ liked: false, like_count: 1 });
      await expect(like(me(users.suspended), target.id)).rejects.toThrow('write_suspended');
      const [count] = await owner('select count(*)::int as n from public.comment_likes where comment_id = $1', [target.id]);
      expect(count.n).toBe(1);
      const shown = (await page(me(users.unverified), wOpen, c2)).items.find((item) => item.id === target.id)!;
      expect(shown).toMatchObject({ like_count: 1, liked: true });

      // A comment written while open stays readable after the writer closes the work, but takes no likes.
      await owner('update public.works set comments_enabled = true where id = $1', [wClosed]);
      const closedTarget = await create(me(users.vA), wClosed, cClosed, '닫히기 전 댓글');
      await owner('update public.works set comments_enabled = false where id = $1', [wClosed]);
      await expect(like(me(users.vB), closedTarget.id)).rejects.toThrow('comments_closed');
      await expect(create(me(users.vB), wClosed, cClosed, '답글', closedTarget.id)).rejects.toThrow('comments_closed');
      const closedPage = await page(anon, wClosed, cClosed);
      expect(closedPage.comments_enabled).toBe(false);
      expect(closedPage.items.map((item) => item.body)).toEqual(['닫히기 전 댓글']);
    });

    it('allows at most 5 comments per user per 60 seconds even when 6 arrive concurrently', async () => {
      const results = await Promise.allSettled(Array.from({ length: 6 }, (_, i) =>
        create(me(users.burst), wOpen, c2, `동시 ${i}`)));
      const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      expect(rejected).toHaveLength(1);
      expect(String(rejected[0].reason?.message)).toContain('comment_rate_limited');
      const [count] = await owner('select count(*)::int as n from public.comments where author_id = $1', [users.burst]);
      expect(count.n).toBe(5);
      // Soft-deleting does not free a slot inside the window.
      const [first] = await owner('select id from public.comments where author_id = $1 limit 1', [users.burst]);
      await remove(me(users.burst), first.id);
      await expect(create(me(users.burst), wOpen, c2, '일곱 번째')).rejects.toThrow('comment_rate_limited');
    });

    it('reads: stable latest / likes ordering with cursors, author display from current profiles, replies paging', async () => {
      const chapter = await createChapter(wOpen, 10);
      const a = await create(me(users.vA), wOpen, chapter, 'A');
      const b = await create(me(users.vB), wOpen, chapter, 'B');
      const w = await create(me(users.writer), wOpen, chapter, 'W');
      await like(me(users.vB), a.id);
      await like(me(users.vA), a.id);
      await like(me(users.vA), w.id);

      const first = await page(me(users.vA), wOpen, chapter, 'latest', 2);
      expect(first.items.map((i) => i.id)).toEqual([w.id, b.id]);
      expect(first.next_cursor).not.toBeNull();
      const second = await page(me(users.vA), wOpen, chapter, 'latest', 2, first.next_cursor);
      expect(second.items.map((i) => i.id)).toEqual([a.id]);
      expect(second.next_cursor).toBeNull();
      expect(first.total).toBe(3);
      expect(first.viewer_blocker).toBeNull();

      const byLikes = await page(anon, wOpen, chapter, 'likes', 20);
      expect(byLikes.items.map((i) => i.id)).toEqual([a.id, w.id, b.id]);
      expect(byLikes.viewer_blocker).toBe('auth_required');
      const likes1 = await page(anon, wOpen, chapter, 'likes', 1);
      const likes2 = await page(anon, wOpen, chapter, 'likes', 1, likes1.next_cursor);
      const likes3 = await page(anon, wOpen, chapter, 'likes', 1, likes2.next_cursor);
      expect([...likes1.items, ...likes2.items, ...likes3.items].map((i) => i.id)).toEqual([a.id, w.id, b.id]);
      await expect(page(anon, wOpen, chapter, 'random')).rejects.toThrow('invalid_sort');
      await expect(page(anon, wOpen, c1, 'latest', 2, first.next_cursor)).rejects.toThrow('invalid_cursor');
      await expect(page(anon, wOpen, cDraft)).rejects.toThrow('chapter_unavailable');
      expect((await page(me(users.unverified), wOpen, chapter)).viewer_blocker).toBe('verification_required');

      const writerItem = byLikes.items.find((i) => i.id === w.id)!;
      expect(writerItem).toMatchObject({ author_role: 'writer', author_name: `필명${users.writer.slice(0, 6)}`, is_work_author: true });
      const [{ reader_nickname: nickA }] = await owner('select reader_nickname from public.profiles where id = $1', [users.vA]);
      expect(byLikes.items.find((i) => i.id === a.id)).toMatchObject({ author_role: 'reader', author_name: nickA, is_mine: false });
      expect((await page(me(users.vA), wOpen, chapter)).items.find((i) => i.id === a.id)!.is_mine).toBe(true);
      // CMT-06: renaming the reader shows the new name on earlier comments.
      const renamed = `독자${Math.floor(Math.random() * 1e8)}`;
      await owner('update public.profiles set reader_nickname = $2 where id = $1', [users.vA, renamed]);
      expect((await page(anon, wOpen, chapter)).items.find((i) => i.id === a.id)!.author_name).toBe(renamed);

      // Replies: the first 3 inline (oldest first), the rest via get_comment_replies.
      const replyIds: string[] = [];
      for (const [i, who] of [users.vB, users.writer, users.vB, users.writer, users.vB].entries()) {
        replyIds.push((await create(me(who), wOpen, chapter, `답글 ${i}`, a.id)).id);
        await owner("update public.comments set created_at = created_at - interval '2 minutes' where work_id = $1", [wOpen]);
      }
      const withReplies = (await page(anon, wOpen, chapter)).items.find((i) => i.id === a.id)!;
      expect(withReplies.reply_count).toBe(5);
      expect(withReplies.replies!.map((r) => r.id)).toEqual(replyIds.slice(0, 3));
      const more1 = await replies(anon, a.id, 2);
      const more2 = await replies(anon, a.id, 2, more1.next_cursor);
      const more3 = await replies(anon, a.id, 2, more2.next_cursor);
      expect([...more1.items, ...more2.items, ...more3.items].map((r) => r.id)).toEqual(replyIds);
      expect(more3.next_cursor).toBeNull();
      await expect(replies(anon, a.id, 2, { id: b.id })).rejects.toThrow('invalid_cursor');
      expect((await page(anon, wOpen, chapter)).total).toBe(8);
    });
  });

  describe('01-02 work comment switch and reader nicknames', () => {
    it('every profile has a unique non-null reader nickname, new accounts get 독자 + 4 digits', async () => {
      const [{ n }] = await owner('select count(*)::int as n from public.profiles where reader_nickname is null');
      expect(n).toBe(0);
      const [column] = await owner(`select is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'profiles' and column_name = 'reader_nickname'`);
      expect(column.is_nullable).toBe('NO');
      const rows = await owner('select reader_nickname from public.profiles where id = any($1::uuid[])',
        [[users.vB, users.unverified, users.burst]]);
      for (const row of rows) expect(row.reader_nickname).toMatch(/^독자\d{4,}$/);
      const [{ dupes }] = await owner(`select count(*)::int as dupes from (select lower(reader_nickname)
        from public.profiles group by 1 having count(*) > 1) d`);
      expect(dupes).toBe(0);
      const [{ reader_nickname: other }] = await owner('select reader_nickname from public.profiles where id = $1', [users.vB]);
      await expect(owner('update public.profiles set reader_nickname = $2 where id = $1', [users.unverified, other]))
        .rejects.toMatchObject({ code: '23505' });
    });

    it('retries a colliding random candidate', async () => {
      await sql.begin(async (tx) => {
        await tx.unsafe('select setseed(0.4242)');
        const [{ c }] = await tx.unsafe("select '독자' || lpad((floor(random() * (10 ^ 4)))::bigint::text, 4, '0') as c");
        // 고정 seed라 후보가 늘 같다. 쌓인 시험 계정이 이미 쓰고 있으면 비켜 둔다(끝에서 롤백).
        await tx.unsafe("update public.profiles set reader_nickname = '시험' || left(replace(id::text, '-', ''), 10) where reader_nickname = $1 and id <> $2", [c, users.burst]);
        await tx.unsafe('update public.profiles set reader_nickname = $2 where id = $1', [users.burst, c]);
        await tx.unsafe('select setseed(0.4242)');
        const [{ next }] = await tx.unsafe('select public.next_reader_nickname() as next');
        expect(next).not.toBe(c);
        expect(next).toMatch(/^독자\d{4,}$/);
        throw new Error('rollback');
      }).catch((error: Error) => { if (error.message !== 'rollback') throw error; });
    });

    it('a new account through handle_new_user gets profile, wallet and nickname; browsers cannot set nicknames', async () => {
      const fresh = (await createTestUser()).id;
      try {
        const [row] = await owner(`select p.reader_nickname, w.balance from public.profiles p
          join public.wallets w on w.id = p.id where p.id = $1`, [fresh]);
        expect(row.reader_nickname).toMatch(/^독자\d{4,}$/);
        expect(Number(row.balance)).toBe(0);
        await expect(as(me(fresh), (tx) => tx.unsafe(
          "update public.profiles set reader_nickname = '내맘대로' where id = $1", [fresh]))).rejects.toThrow('permission denied');
      } finally {
        await deleteTestUser(fresh);
      }
      const [fn] = await owner(`select p.prosecdef, p.prosrc,
          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'handle_new_user'`);
      expect(fn).toMatchObject({ prosecdef: true, anon_exec: false, auth_exec: false });
      expect(String(fn.prosrc)).toContain('wallets');
      // 0051/0052 verified gates are untouched.
      const [gate] = await owner(`select
          (select count(*)::int from pg_trigger where tgname = 'chapters_verified_paid_gate') as trig,
          has_function_privilege('authenticated', 'public.user_is_verified(uuid)', 'execute') as verified_exec`);
      expect(gate).toEqual({ trig: 1, verified_exec: false });
    });

    it('works.comments_enabled defaults to true and only the owner toggles it, per work', async () => {
      const fresh = await createWork('기본값 확인');
      const [row] = await owner('select comments_enabled from public.works where id = $1', [fresh]);
      expect(row.comments_enabled).toBe(true);
      const updated = await as(me(users.writer), (tx) => tx.unsafe(
        'update public.works set comments_enabled = false where id = $1 returning comments_enabled', [fresh]));
      expect(updated).toHaveLength(1);
      const stranger = await as(me(users.vA), (tx) => tx.unsafe(
        'update public.works set comments_enabled = true where id = $1 returning id', [fresh]));
      expect(stranger).toHaveLength(0);
      await expect(as(anon, (tx) => tx.unsafe('update public.works set comments_enabled = true where id = $1', [fresh])))
        .rejects.toThrow('permission denied');
      const states = await owner('select id, comments_enabled from public.works where id = any($1::uuid[])', [[fresh, wOther, wOpen]]);
      expect(Object.fromEntries(states.map((s) => [s.id, s.comments_enabled])))
        .toEqual({ [fresh]: false, [wOther]: true, [wOpen]: true });
      expect((await create(me(users.vB), wOther, cOther, '다른 작품은 열림')).id).toBeTruthy();
      await expect(as({ id: users.writer, oauth: true }, (tx) => tx.unsafe(
        'update public.works set comments_enabled = true where id = $1 returning id', [fresh])))
        .resolves.toHaveLength(0);
    });
  });
});
