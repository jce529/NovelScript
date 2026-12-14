import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser } from '../helpers/db';
import { assertDisposableRef } from '../helpers/disposable-ref';

/**
 * 29-02 (0060_comment_moderation.sql) on a disposable Supabase project, on top of 0059.
 * Same harness as tests/comments/foundation.database.test.ts: real Auth users, direct Postgres
 * connections running one transaction per call as `authenticated` / `anon` / `service_role` with
 * PostgREST-style JWT claims, so concurrent administrator submissions are real concurrent
 * transactions. A skip is not a pass.
 */
const ready = Boolean(process.env.MCP_DISPOSABLE_PROJECT_REF?.trim() && process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

const CATEGORIES = ['욕설·비하·혐오', '스포일러', '광고·도배', '기타'];

type Who = { id: string | null; oauth?: boolean; service?: boolean };
type Group = {
  comment_id: string; work_id: string; chapter_id: string; work_title: string; chapter_title: string;
  chapter_order_index: number; is_reply: boolean; comment_state: string; body_excerpt: string;
  author_id: string; author_name: string; author_role: string; report_count: number; categories: string[];
  statuses: string[]; oldest_reported_at: string; anchor_report_id: string; total_groups: number;
};
type Detail = {
  comment: { id: string; body: string; state: string; is_reply: boolean; author_id: string; author_name: string };
  parent: { id: string; body: string; state: string } | null;
  reason_counts: { reason_category: string; count: number; open_count: number }[];
  report_count: number; open_report_count: number;
  reviewed_report_ids: string[]; target_version: string;
  author_history: { warnings: number; comment_suspensions: number; account_suspensions: number };
  author_current: { account_kind: string; account_until: string | null; comment_kind: string; comment_until: string | null };
  actions: { action_type: string; public_reason: string | null; created_at: string }[];
};
type Outcome = { action_id: string; action_type: string; command: string; status: string; ends_at: string | null };
type Notice = { id: string; kind: string; public_reason: string; ends_at: string | null; created_at: string };

describe.skipIf(!ready)('comment moderation (0060, disposable DB)', { timeout: 180_000 }, () => {
  let sql: ReturnType<typeof postgres>;
  const users = {
    writer: '', reader: '', unverified: '', suspended: '', admin1: '', admin2: '',
    tHide: '', tWarn: '', tCs1: '', tCs7: '', tCs30: '', tCsPerm: '', tAs7: '', tAs30: '', tAsPerm: '', tMisc: '',
  };
  const workIds: string[] = [];
  let wOpen: string; let wClose: string;
  let c1: string; let c2: string; let cClose: string;
  const uuid = () => crypto.randomUUID();
  const owner = (text: string, params: unknown[] = []) =>
    sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);

  async function as<T>(who: Who, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return sql.begin(async (tx) => {
      const role = who.service ? 'service_role' : who.id ? 'authenticated' : 'anon';
      const claims = who.service
        ? { role: 'service_role' }
        : who.id ? { sub: who.id, role, ...(who.oauth ? { client_id: 'mcp-test-client' } : {}) } : { role };
      await tx.unsafe("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
        [JSON.stringify(claims), who.service ? '' : who.id ?? '']);
      await tx.unsafe(`set local role ${role}`);
      return fn(tx);
    }) as Promise<T>;
  }
  async function call<T>(who: Who, text: string, params: unknown[] = []): Promise<T> {
    return as(who, async (tx) => {
      const rows = await tx.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
      return Object.values(rows[0] as object)[0] as T;
    });
  }
  const me = (id: string): Who => ({ id });
  const service: Who = { id: null, service: true };
  const anon: Who = { id: null };

  const create = (who: Who, work: string, chapter: string, body: string, parent: string | null = null) =>
    call<{ id: string }>(who, 'select public.create_comment($1::uuid, $2::uuid, $3::text, $4::uuid) as r',
      [work, chapter, body, parent]);
  const edit = (who: Who, id: string, body: string) =>
    call<{ id: string }>(who, 'select public.edit_comment($1::uuid, $2::text) as r', [id, body]);
  const like = (who: Who, id: string) =>
    call<{ liked: boolean }>(who, 'select public.toggle_comment_like($1::uuid) as r', [id]);
  const report = (who: Who, comment: string, category = '스포일러') =>
    call<{ id: string; created_at: string }>(who, 'select public.report_comment($1::uuid, $2::text) as r', [comment, category]);
  const blocker = async (who: Who, work: string, chapter: string) =>
    (await call<{ viewer_blocker: string | null }>(who,
      'select public.get_chapter_comments($1::uuid, $2::uuid) as r', [work, chapter])).viewer_blocker;
  const groups = (actor: string, status: string, limit = 25, offset = 0) =>
    as(service, (tx) => tx.unsafe('select * from public.list_comment_report_groups($1::uuid, $2::text, $3::int, $4::int)',
      [actor, status, limit, offset])) as unknown as Promise<Group[]>;
  const detail = (actor: string, anchor: string) =>
    call<Detail | null>(service, 'select public.get_comment_report_detail($1::uuid, $2::uuid) as r', [actor, anchor]);
  type Cmd = {
    actor?: string; key?: string; comment: string; ids: string[]; version?: string; action: string;
    reason?: string | null; pub?: string | null; days?: number | null;
  };
  async function moderate(cmd: Cmd): Promise<Outcome> {
    const actor = cmd.actor ?? users.admin1;
    const version = cmd.version ?? (await detail(actor, cmd.ids[0]))!.target_version;
    return call<Outcome>(service,
      `select public.moderate_comment_reports($1::uuid, $2::uuid, $3::uuid, $4::uuid[], $5::text, $6::text,
        $7::text, $8::text, $9::int) as r`,
      [actor, cmd.key ?? uuid(), cmd.comment, cmd.ids, version, cmd.action,
        cmd.reason === undefined ? '내부 사유' : cmd.reason, cmd.pub === undefined ? '공개 사유' : cmd.pub,
        cmd.days ?? null]);
  }
  const notices = (who: Who) => call<Notice[]>(who, 'select public.list_my_comment_notices() as r');
  const restriction = (who: Who) =>
    call<{ kind: string; ends_at: string | null }>(who, 'select public.get_my_comment_restriction() as r');

  async function createWork(title: string) {
    const id = uuid();
    await owner('insert into public.works (id, owner_id, title) values ($1, $2, $3)', [id, users.writer, title]);
    workIds.push(id);
    return id;
  }
  async function createChapter(work: string, order: number) {
    const id = uuid();
    await owner(`insert into public.chapters (id, work_id, title, content, order_index, is_published)
      values ($1, $2, $3, 'body', $4, true)`, [id, work, `회차 ${order}`, order]);
    return id;
  }
  /** A fresh top-level comment by `author` on c1 plus `n` reports from distinct reporters. */
  async function reported(author: string, body: string, reporters: string[] = [users.reader]) {
    const comment = await create(me(author), wOpen, c1, body);
    const ids: string[] = [];
    for (const r of reporters) ids.push((await report(me(r), comment.id)).id);
    return { comment: comment.id, ids };
  }
  const profile = async (id: string) => (await owner(`select sanction_kind, sanctioned_until, comment_sanction_kind,
    comment_sanctioned_until from public.profiles where id = $1`, [id]))[0];
  const daysFromNow = (iso: string) => (new Date(iso).getTime() - Date.now()) / 86_400_000;

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 10, prepare: false });
    const applied = await owner(`select 1 from information_schema.tables
      where table_schema = 'public' and table_name = 'comment_reports'`);
    if (!applied.length) throw new Error('0060_comment_moderation.sql is not applied to the disposable DB');

    for (const key of Object.keys(users) as (keyof typeof users)[]) users[key] = (await createTestUser()).id;
    const verified = Object.entries(users).filter(([k]) => k !== 'unverified').map(([, id]) => id);
    await owner('update auth.users set phone_confirmed_at = now() where id = any($1::uuid[])', [verified]);
    await owner("update public.profiles set role = 'writer', pen_name = $2 where id = $1",
      [users.writer, `필명${users.writer.slice(0, 6)}`]);
    await sql.begin(async (tx) => {
      await tx.unsafe("select set_config('app.sanction_cache_writer', 'on', true)");
      await tx.unsafe("update public.profiles set sanction_kind = 'permanent_suspension' where id = $1", [users.suspended]);
    });
    await owner("select public.grant_admin($1, '29-02 test', 'vitest')", [users.admin1]);
    await owner("select public.grant_admin($1, '29-02 test', 'vitest')", [users.admin2]);

    wOpen = await createWork('댓글 신고 작품');
    wClose = await createWork('나중에 닫을 작품');
    c1 = await createChapter(wOpen, 1);
    c2 = await createChapter(wOpen, 2);
    cClose = await createChapter(wClose, 1);
  }, 180_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      // Audit rows are append-only and reference comments/profiles; leftovers are expected on the disposable DB.
      await owner("select public.revoke_admin($1, '29-02 test end', 'vitest')", [users.admin1]).catch(() => undefined);
      await owner("select public.revoke_admin($1, '29-02 test end', 'vitest')", [users.admin2]).catch(() => undefined);
    } finally {
      await sql.end();
      for (const id of Object.values(users)) if (id) await deleteTestUser(id);
    }
  }, 120_000);

  beforeEach(async () => {
    if (workIds.length) {
      await owner(`update public.comments set created_at = created_at - interval '2 minutes'
        where work_id = any($1::uuid[])`, [workIds]).catch(() => undefined);
    }
  });

  describe('02-01 comment reports and the comment suspension cache', () => {
    it('keeps comment reports in their own locked table with the four comment categories', async () => {
      const tables = await owner(`select c.relname, c.relrowsecurity,
          has_table_privilege('anon', c.oid, 'select') as anon_sel,
          has_table_privilege('authenticated', c.oid, 'select') as auth_sel,
          has_table_privilege('authenticated', c.oid, 'insert') as auth_ins,
          has_table_privilege('service_role', c.oid, 'select') as svc_sel,
          (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
             and p.policyname = 'oauth_browser_only' and p.permissive = 'RESTRICTIVE') as oauth_policy
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname in ('comment_reports', 'comment_moderation_notices')
        order by c.relname`);
      expect(tables).toHaveLength(2);
      for (const t of tables) {
        expect(t).toMatchObject({ relrowsecurity: true, anon_sel: false, auth_sel: false, auth_ins: false,
          svc_sel: false, oauth_policy: 1 });
      }
      const [check] = await owner(`select pg_get_constraintdef(oid) as d from pg_constraint
        where conrelid = 'public.comment_reports'::regclass and conname = 'comment_reports_reason_category_check'`);
      for (const c of CATEGORIES) expect(check.d).toContain(c);
      expect(check.d).not.toContain('표절');
      // The work/chapter report queue keeps its own categories.
      const [legacy] = await owner(`select string_agg(pg_get_constraintdef(oid), ' ') as d from pg_constraint
        where conrelid = 'public.reports'::regclass and contype = 'c'`);
      expect(legacy.d).toContain('내용 불일치/표절');
      expect(legacy.d).not.toContain('스포일러');
    });

    it('lets any signed-in account (unverified included) report once; refuses self, closed, gone and suspended cases', async () => {
      const target = await create(me(users.tMisc), wOpen, c1, '신고 대상 댓글');
      const [{ before }] = await owner('select count(*)::int as before from public.reports');
      await expect(report(anon, target.id)).rejects.toThrow('permission denied');
      await expect(report({ id: users.reader, oauth: true }, target.id)).rejects.toThrow('browser session required');

      const ok = await report(me(users.unverified), target.id, '광고·도배');
      expect(ok.id).toBeTruthy();
      await expect(report(me(users.unverified), target.id, '기타')).rejects.toThrow('already_reported');
      await expect(report(me(users.tMisc), target.id)).rejects.toThrow('own_comment');
      await expect(report(me(users.reader), target.id, '내용 불일치/표절')).rejects.toThrow('invalid_report_reason');
      await expect(report(me(users.reader), target.id, '')).rejects.toThrow('invalid_report_reason');
      await expect(report(me(users.suspended), target.id)).rejects.toThrow('write_suspended');
      await expect(report(me(users.reader), uuid())).rejects.toThrow('comment_not_found');

      const [row] = await owner('select reporter_id, reason_category, status from public.comment_reports where id = $1', [ok.id]);
      expect(row).toMatchObject({ reporter_id: users.unverified, reason_category: '광고·도배', status: 'open' });

      const deleted = await create(me(users.tMisc), wOpen, c1, '지운 댓글');
      await call(me(users.tMisc), 'select public.delete_comment($1::uuid) as r', [deleted.id]);
      await expect(report(me(users.reader), deleted.id)).rejects.toThrow('comment_unavailable');

      const closing = await create(me(users.tMisc), wClose, cClose, '닫힐 작품의 댓글');
      await owner('update public.works set comments_enabled = false where id = $1', [wClose]);
      await expect(report(me(users.reader), closing.id)).rejects.toThrow('comments_closed');

      const [{ after }] = await owner('select count(*)::int as after from public.reports');
      expect(after).toBe(before);
    });

    it('comment suspension blocks only writing comments, until DB now() passes the expiry', async () => {
      const own = await create(me(users.tCs1), wOpen, c1, '정지 전 댓글');
      const other = await create(me(users.reader), wOpen, c1, '다른 사람 댓글');
      const { comment, ids } = await reported(users.tCs1, '1일 정지 대상');
      const outcome = await moderate({ comment, ids, action: 'comment_suspend', days: 1 });
      expect(outcome.ends_at).toBeTruthy();
      expect(daysFromNow(outcome.ends_at!)).toBeGreaterThan(0.99);
      expect(daysFromNow(outcome.ends_at!)).toBeLessThan(1.01);

      const who = me(users.tCs1);
      await expect(create(who, wOpen, c1, '정지 중 작성')).rejects.toThrow('comment_suspended');
      await expect(create(who, wOpen, c1, '정지 중 답글', other.id)).rejects.toThrow('comment_suspended');
      await expect(edit(who, own.id, '정지 중 수정')).rejects.toThrow('comment_suspended');
      expect(await blocker(who, wOpen, c1)).toBe('comment_suspended');
      expect(await restriction(who)).toMatchObject({ kind: 'comment_suspension' });
      // Everything else stays: likes, reports, the general write gate (writing, purchases).
      expect((await like(who, other.id)).liked).toBe(true);
      expect((await report(who, other.id)).id).toBeTruthy();
      expect(await call<{ can_write: boolean }>(who, 'select public.get_write_access($1::uuid) as r', [users.tCs1]))
        .toMatchObject({ can_write: true });
      expect((await profile(users.tCs1)).sanction_kind).toBe('none');

      // Expiry is read at access time: once the cached end is in the past, writing works at once.
      await sql.begin(async (tx) => {
        await tx.unsafe("select set_config('app.sanction_cache_writer', 'on', true)");
        await tx.unsafe("update public.profiles set comment_sanctioned_until = now() - interval '1 second' where id = $1",
          [users.tCs1]);
      });
      expect((await create(who, wOpen, c1, '만료 후 작성')).id).toBeTruthy();
      expect(await blocker(who, wOpen, c1)).toBeNull();
      expect(await restriction(who)).toEqual({ kind: 'none', ends_at: null });
    });

    it('account suspension still blocks comments, and the unverified gate is unchanged', async () => {
      await expect(create(me(users.suspended), wOpen, c1, '계정 정지')).rejects.toThrow('write_suspended');
      expect(await blocker(me(users.suspended), wOpen, c1)).toBe('write_suspended');
      await expect(create(me(users.unverified), wOpen, c1, '미인증')).rejects.toThrow('verification_required');
      const [row] = await owner(`select
          (select count(*)::int from pg_trigger where tgname = 'chapters_verified_paid_gate') as trig,
          has_function_privilege('authenticated', 'public.user_is_verified(uuid)', 'execute') as verified_exec,
          has_function_privilege('authenticated', 'public.user_can_comment(uuid)', 'execute') as can_comment_exec,
          has_function_privilege('service_role', 'public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)', 'execute') as apply_svc,
          has_function_privilege('authenticated', 'public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)', 'execute') as apply_auth`);
      expect(row).toEqual({ trig: 1, verified_exec: false, can_comment_exec: false, apply_svc: true, apply_auth: false });
    });

    it('protects the comment sanction cache from direct writes', async () => {
      await expect(owner("update public.profiles set comment_sanction_kind = 'comment_permanent_suspension' where id = $1",
        [users.tMisc])).rejects.toThrow('sanction_cache_protected');
      await expect(owner("update public.profiles set comment_sanctioned_until = now() + interval '1 day' where id = $1",
        [users.tMisc])).rejects.toThrow('sanction_cache_protected');
      await expect(as(me(users.tMisc), (tx) => tx.unsafe(
        "update public.profiles set comment_sanction_kind = 'none' where id = $1", [users.tMisc])))
        .rejects.toThrow('permission denied');
      // A comment kind cannot be written to user_sanctions without its matching audit row.
      await expect(as(service, (tx) => tx.unsafe(
        `select public.apply_user_sanction($1, $2, 'comment_permanent_suspension', '사유', null, null, $3)`,
        [users.admin1, users.tMisc, uuid()]))).rejects.toThrow('audit_action_mismatch');
      await expect(owner(`insert into public.user_sanctions (user_id, kind, public_reason, created_by, admin_action_id)
        values ($1, 'comment_suspension', 'x', $2, $3)`, [users.tMisc, users.admin1, uuid()])).rejects.toThrow();
    });
  });

  describe('02-02 service-role atomic comment moderation', () => {
    it('is service_role only and re-checks administrator membership', async () => {
      const { comment, ids } = await reported(users.tMisc, '권한 확인 대상');
      const args = [users.admin1, uuid(), comment, ids, 'v', 'dismiss', null, null, null];
      const text = `select public.moderate_comment_reports($1::uuid, $2::uuid, $3::uuid, $4::uuid[], $5::text, $6::text,
        $7::text, $8::text, $9::int) as r`;
      await expect(call(me(users.admin1), text, args)).rejects.toThrow('permission denied');
      await expect(call(anon, text, args)).rejects.toThrow('permission denied');
      await expect(call(me(users.admin1), 'select public.get_comment_report_detail($1::uuid, $2::uuid) as r',
        [users.admin1, ids[0]])).rejects.toThrow('permission denied');
      await expect(as(me(users.admin1), (tx) => tx.unsafe(
        'select * from public.list_comment_report_groups($1::uuid, $2::text, 25, 0)', [users.admin1, 'open'])))
        .rejects.toThrow('permission denied');
      await expect(moderate({ actor: users.reader, comment, ids, version: 'v', action: 'dismiss' }))
        .rejects.toThrow('actor_not_admin');
      await expect(detail(users.reader, ids[0])).rejects.toThrow('actor_not_admin');
      await expect(groups(users.reader, 'open')).rejects.toThrow('actor_not_admin');
      const [{ open }] = await owner("select count(*)::int as open from public.comment_reports where id = any($1::uuid[]) and status = 'open'", [ids]);
      expect(open).toBe(1);
    });

    it('lists one group per comment oldest first and shows detail without reporter identities', async () => {
      const parent = await create(me(users.writer), wOpen, c2, '원 댓글 본문');
      const reply = await create(me(users.tMisc), wOpen, c2, '신고된 답글 본문', parent.id);
      const r1 = await report(me(users.reader), reply.id, '스포일러');
      const r2 = await report(me(users.unverified), reply.id, '스포일러');
      const r3 = await report(me(users.tHide), reply.id, '기타');

      const all: Group[] = [];
      for (let offset = 0; ; offset += 25) {
        const page = await groups(users.admin1, 'open', 25, offset);
        all.push(...page);
        if (page.length < 25) break;
      }
      const mine = all.filter((g) => g.comment_id === reply.id);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({
        work_id: wOpen, chapter_id: c2, is_reply: true, comment_state: 'visible', report_count: 3,
        author_id: users.tMisc, author_role: 'reader', anchor_report_id: r1.id, statuses: ['open'],
      });
      expect([...mine[0].categories].sort()).toEqual(['기타', '스포일러']);
      const order = all.map((g) => new Date(g.oldest_reported_at).getTime());
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(all.every((g) => g.total_groups === all.length)).toBe(true);
      await expect(groups(users.admin1, 'bogus')).rejects.toThrow('invalid_status');
      await expect(groups(users.admin1, 'open', 0)).rejects.toThrow('invalid_page');

      const d = (await detail(users.admin1, r2.id))!;
      expect(d.comment).toMatchObject({ id: reply.id, body: '신고된 답글 본문', state: 'visible', is_reply: true });
      expect(d.parent).toMatchObject({ id: parent.id, body: '원 댓글 본문', state: 'visible' });
      expect(d.reason_counts).toEqual(expect.arrayContaining([
        { reason_category: '스포일러', count: 2, open_count: 2 },
        { reason_category: '기타', count: 1, open_count: 1 },
      ]));
      expect(d.reviewed_report_ids).toEqual([r1.id, r2.id, r3.id].sort());
      expect(d.author_history).toEqual({ warnings: 0, comment_suspensions: 0, account_suspensions: 0 });
      const text = JSON.stringify(d);
      for (const id of [users.reader, users.unverified, users.tHide]) expect(text).not.toContain(id);
      expect(text).not.toContain('reporter');
      expect(await detail(users.admin1, uuid())).toBeNull();
    });

    it('hides a comment atomically: flag, audit, resolved reports and an author notice', async () => {
      const { comment, ids } = await reported(users.tHide, '숨길 댓글', [users.reader, users.unverified]);
      const [{ v: chapterVersion }] = await owner('select public.moderation_target_version($1, $2) as v', [wOpen, c1]);
      const out = await moderate({ comment, ids, action: 'hide', reason: '  내부 메모 ', pub: ' 공개 안내 ' });
      expect(out).toMatchObject({ action_type: 'comment_hide', command: 'hide', status: 'resolved', ends_at: null });

      const [c] = await owner('select admin_hidden, admin_hidden_at from public.comments where id = $1', [comment]);
      expect(c.admin_hidden).toBe(true);
      expect(c.admin_hidden_at).not.toBeNull();
      const reps = await owner('select status, resolved_by, resolution_note from public.comment_reports where id = any($1::uuid[])', [ids]);
      expect(reps.every((r) => r.status === 'resolved' && r.resolved_by === users.admin1 && r.resolution_note === '내부 메모')).toBe(true);
      const [a] = await owner(`select action_type, target_comment_id, target_work_id, target_chapter_id, target_user_id,
        report_ids, reason, public_reason from public.admin_actions where id = $1`, [out.action_id]);
      expect(a).toMatchObject({ action_type: 'comment_hide', target_comment_id: comment, target_work_id: null,
        target_chapter_id: null, target_user_id: users.tHide, reason: '내부 메모', public_reason: '공개 안내' });
      expect([...a.report_ids].sort()).toEqual([...ids].sort());
      // The work/chapter queue version of that chapter is not touched by comment actions.
      const [{ v: after }] = await owner('select public.moderation_target_version($1, $2) as v', [wOpen, c1]);
      expect(after).toBe(chapterVersion);

      const page = await call<{ items: { id: string; state: string; body: string | null }[] }>(me(users.reader),
        'select public.get_chapter_comments($1::uuid, $2::uuid, $3::text, 50) as r', [wOpen, c1, 'latest']);
      expect(page.items.find((i) => i.id === comment)).toMatchObject({ state: 'hidden', body: null });

      const list = await notices(me(users.tHide));
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ kind: 'comment_hidden', public_reason: '공개 안내', ends_at: null });
      expect(Object.keys(list[0]).sort()).toEqual(['created_at', 'ends_at', 'id', 'kind', 'public_reason']);
      expect(JSON.stringify(list)).not.toContain('내부 메모');
      await expect(call(me(users.reader), 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id]))
        .rejects.toThrow('notice_not_found');
      expect(await call(me(users.tHide), 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id])).toBe(true);
      expect(await call(me(users.tHide), 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id])).toBe(true);
      expect(await notices(me(users.tHide))).toEqual([]);
      await expect(owner("update public.comment_moderation_notices set public_reason = 'x' where id = $1", [list[0].id]))
        .rejects.toThrow('comment_moderation_notices_append_only');
      await expect(owner('delete from public.comment_moderation_notices where id = $1', [list[0].id]))
        .rejects.toThrow('comment_moderation_notices_append_only');
      // Hiding again is stale (the reports are closed and the version moved).
      await expect(moderate({ comment, ids, action: 'hide' })).rejects.toThrow('stale_target');
    });

    it('warns through apply_user_sanction and the existing warning acknowledgement', async () => {
      const { comment, ids } = await reported(users.tWarn, '경고 대상');
      const out = await moderate({ comment, ids, action: 'warn' });
      expect(out).toMatchObject({ action_type: 'user_warn', command: 'warn', status: 'resolved' });
      const [s] = await owner('select id, kind, public_reason, internal_note, admin_action_id from public.user_sanctions where user_id = $1', [users.tWarn]);
      expect(s).toMatchObject({ kind: 'warning', public_reason: '공개 사유', internal_note: '내부 사유', admin_action_id: out.action_id });
      expect(await call(me(users.tWarn), 'select public.acknowledge_warning($1::uuid) as r', [s.id])).toBe(true);
      expect(await profile(users.tWarn)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'none' });
      expect(await notices(me(users.tWarn))).toEqual([]);
      const [c] = await owner('select admin_hidden from public.comments where id = $1', [comment]);
      expect(c.admin_hidden).toBe(false);
    });

    it('applies comment suspensions of 1/7/30 days and permanent, with notices and DB-computed ends', async () => {
      for (const [user, days] of [[users.tCs7, 7], [users.tCs30, 30]] as const) {
        const { comment, ids } = await reported(user, `${days}일 정지 대상`);
        const out = await moderate({ comment, ids, action: 'comment_suspend', days });
        expect(out.action_type).toBe('user_comment_suspend');
        expect(daysFromNow(out.ends_at!)).toBeGreaterThan(days - 0.01);
        expect(daysFromNow(out.ends_at!)).toBeLessThan(days + 0.01);
        const p = await profile(user);
        expect(p.comment_sanction_kind).toBe('comment_suspension');
        expect(new Date(p.comment_sanctioned_until).toISOString()).toBe(new Date(out.ends_at!).toISOString());
        expect(p.sanction_kind).toBe('none');
        const [s] = await owner("select kind, ends_at from public.user_sanctions where user_id = $1", [user]);
        expect(s.kind).toBe('comment_suspension');
        const [n] = await notices(me(user));
        expect(n).toMatchObject({ kind: 'comment_suspension', public_reason: '공개 사유' });
        expect(new Date(n.ends_at!).toISOString()).toBe(new Date(out.ends_at!).toISOString());
      }
      // Written before the permanent suspension: a suspended author cannot write it afterwards.
      const again = await reported(users.tCsPerm, '추가 신고');
      const { comment, ids } = await reported(users.tCsPerm, '영구 댓글 정지 대상');
      const out = await moderate({ comment, ids, action: 'comment_permanent_suspend' });
      expect(out).toMatchObject({ action_type: 'user_comment_permanent_suspend', ends_at: null });
      expect(await profile(users.tCsPerm)).toMatchObject({ comment_sanction_kind: 'comment_permanent_suspension',
        comment_sanctioned_until: null, sanction_kind: 'none' });
      expect(await restriction(me(users.tCsPerm))).toEqual({ kind: 'comment_permanent_suspension', ends_at: null });
      await expect(create(me(users.tCsPerm), wOpen, c1, '영구 정지 중')).rejects.toThrow('comment_suspended');
      expect((await notices(me(users.tCsPerm)))[0]).toMatchObject({ kind: 'comment_permanent_suspension', ends_at: null });

      // A later shorter comment suspension cannot shorten a permanent one.
      await moderate({ comment: again.comment, ids: again.ids, action: 'comment_suspend', days: 1 });
      expect((await profile(users.tCsPerm)).comment_sanction_kind).toBe('comment_permanent_suspension');

      const d = (await detail(users.admin1, again.ids[0]))!;
      expect(d.author_history).toEqual({ warnings: 0, comment_suspensions: 2, account_suspensions: 0 });
      expect(d.author_current).toMatchObject({ comment_kind: 'comment_permanent_suspension', account_kind: 'none' });
    });

    it('applies account suspensions of 7/30 days and permanent through the existing sanction path', async () => {
      for (const [user, days] of [[users.tAs7, 7], [users.tAs30, 30]] as const) {
        const { comment, ids } = await reported(user, `계정 ${days}일 정지 대상`);
        const out = await moderate({ comment, ids, action: 'account_suspend', days });
        expect(out.action_type).toBe('user_suspend');
        expect(daysFromNow(out.ends_at!)).toBeGreaterThan(days - 0.01);
        expect(daysFromNow(out.ends_at!)).toBeLessThan(days + 0.01);
        const p = await profile(user);
        expect(p.sanction_kind).toBe('suspension');
        expect(p.comment_sanction_kind).toBe('none');
        await expect(create(me(user), wOpen, c1, '계정 정지 중')).rejects.toThrow('write_suspended');
        expect(await notices(me(user))).toEqual([]);
      }
      const { comment, ids } = await reported(users.tAsPerm, '계정 영구 정지 대상');
      const out = await moderate({ comment, ids, action: 'account_permanent_suspend' });
      expect(out.action_type).toBe('user_permanent_suspend');
      expect((await profile(users.tAsPerm)).sanction_kind).toBe('permanent_suspension');
      const d = (await detail(users.admin1, ids[0]))!;
      expect(d.author_history).toEqual({ warnings: 0, comment_suspensions: 0, account_suspensions: 1 });
    });

    it('dismisses with an optional note and validates reasons and durations in the DB', async () => {
      const { comment, ids } = await reported(users.tMisc, '기각 대상');
      for (const [action, days] of [['comment_suspend', null], ['comment_suspend', 2], ['account_suspend', 1],
        ['warn', 7], ['comment_permanent_suspend', 30], ['dismiss', 1]] as const) {
        await expect(moderate({ comment, ids, action, days })).rejects.toThrow('invalid_duration');
      }
      await expect(moderate({ comment, ids, action: 'ban' })).rejects.toThrow('invalid_action');
      await expect(moderate({ comment, ids, action: 'hide', reason: '  ' })).rejects.toThrow('reason_required');
      await expect(moderate({ comment, ids, action: 'warn', pub: null })).rejects.toThrow('reason_required');
      await expect(moderate({ comment, ids, action: 'hide', reason: '가'.repeat(2001) })).rejects.toThrow('reason_too_long');
      await expect(moderate({ comment, ids, action: 'hide', pub: '가'.repeat(501) })).rejects.toThrow('reason_too_long');
      await expect(moderate({ comment, ids: [], action: 'dismiss', version: 'v' })).rejects.toThrow('invalid_report_ids');

      const out = await moderate({ comment, ids, action: 'dismiss', reason: null, pub: '무시되는 공개 사유' });
      expect(out).toMatchObject({ action_type: 'comment_report_dismiss', status: 'dismissed', ends_at: null });
      const [r] = await owner('select status, resolution_note from public.comment_reports where id = $1', [ids[0]]);
      expect(r).toEqual({ status: 'dismissed', resolution_note: null });
      const [a] = await owner('select public_reason, target_user_id from public.admin_actions where id = $1', [out.action_id]);
      expect(a).toEqual({ public_reason: null, target_user_id: null });
      const dismissedGroups = await groups(users.admin1, 'dismissed', 101);
      expect(dismissedGroups.some((g) => g.comment_id === comment)).toBe(true);
      const allGroups = await groups(users.admin1, 'all', 101);
      expect(allGroups.every((g) => g.statuses.length >= 1)).toBe(true);
    });

    it('replays the same idempotency key, conflicts on a different command, and fails stale or mismatched reviews', async () => {
      const { comment, ids } = await reported(users.tMisc, '멱등 대상', [users.reader, users.unverified]);
      const version = (await detail(users.admin1, ids[0]))!.target_version;
      const key = uuid();
      const first = await moderate({ key, comment, ids, version, action: 'dismiss', reason: '메모' });
      const replay = await moderate({ key, comment, ids: [...ids].reverse(), version, action: 'dismiss', reason: '메모' });
      expect(replay).toEqual(first);
      await expect(moderate({ key, comment, ids, version, action: 'hide' })).rejects.toThrow('idempotency_conflict');
      await expect(moderate({ key, comment, ids, version, action: 'dismiss', reason: '다른 메모' }))
        .rejects.toThrow('idempotency_conflict');
      const [{ n }] = await owner('select count(*)::int as n from public.admin_actions where target_comment_id = $1', [comment]);
      expect(n).toBe(1);
      // Already closed reports are stale for a new key.
      await expect(moderate({ comment, ids, version, action: 'dismiss' })).rejects.toThrow('stale_target');

      const other = await reported(users.tMisc, '다른 대상');
      const fresh = await reported(users.tMisc, '버전 대상');
      await expect(moderate({ comment: fresh.comment, ids: [...fresh.ids, ...other.ids], action: 'dismiss' }))
        .rejects.toThrow('report_target_mismatch');
      await expect(moderate({ comment: fresh.comment, ids: fresh.ids, version: 'old', action: 'dismiss' }))
        .rejects.toThrow('stale_target');
      // A report filed after review stays open.
      const reviewed = (await detail(users.admin1, fresh.ids[0]))!;
      const late = await report(me(users.unverified), fresh.comment, '기타');
      await moderate({ comment: fresh.comment, ids: reviewed.reviewed_report_ids, version: reviewed.target_version, action: 'dismiss' });
      const [lr] = await owner('select status from public.comment_reports where id = $1', [late.id]);
      expect(lr.status).toBe('open');
    });

    it('lets exactly one of two concurrent administrators act on the same reports', async () => {
      const { comment, ids } = await reported(users.tMisc, '경합 대상', [users.reader, users.unverified]);
      const version = (await detail(users.admin1, ids[0]))!.target_version;
      const results = await Promise.allSettled([
        moderate({ actor: users.admin1, comment, ids, version, action: 'hide' }),
        moderate({ actor: users.admin2, comment, ids, version, action: 'dismiss' }),
      ]);
      const ok = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(1);
      expect(String(failed[0].reason?.message)).toContain('stale_target');
      const [{ n }] = await owner('select count(*)::int as n from public.admin_actions where target_comment_id = $1', [comment]);
      expect(n).toBe(1);
      const statuses = await owner('select distinct status from public.comment_reports where id = any($1::uuid[])', [ids]);
      expect(statuses).toHaveLength(1);
    });

    it('rolls everything back when the sanction step fails', async () => {
      const own = await create(me(users.admin1), wOpen, c1, '관리자 본인 댓글');
      const r = await report(me(users.reader), own.id);
      const [{ before }] = await owner('select count(*)::int as before from public.admin_actions');
      for (const action of ['warn', 'comment_permanent_suspend']) {
        await expect(moderate({ comment: own.id, ids: [r.id], action })).rejects.toThrow('self_sanction_forbidden');
      }
      const [{ after }] = await owner('select count(*)::int as after from public.admin_actions');
      expect(after).toBe(before);
      const [rep] = await owner('select status from public.comment_reports where id = $1', [r.id]);
      expect(rep.status).toBe('open');
      expect(await profile(users.admin1)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'none' });
      // Another administrator may still act on it.
      const out = await moderate({ actor: users.admin2, comment: own.id, ids: [r.id], action: 'hide' });
      expect(out.status).toBe('resolved');
    });
  });
});
