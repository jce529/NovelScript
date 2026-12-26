import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser } from '../helpers/db';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/**
 * 29-09 Task 09-01: Phase 29 end-to-end on a disposable Supabase project (0059 + 0060 applied).
 * One flow over two works/chapters with real Auth users (handle_new_user runs) and direct Postgres
 * transactions as `anon` / `authenticated` / `service_role` with PostgREST-style JWT claims:
 * write → reply → like → report → admin hide / warn / comment suspension / account suspension /
 * dismiss → author notices → work close / reopen. Also checks that the 0059/0060 redefinitions
 * (handle_new_user, guard_profile_sanction_cache, apply_user_sanction, admin_actions CHECK) keep the
 * unverified-account gates and the existing sanction meaning. Probes that would leave ledger rows
 * (purchase, writing, work reports) run inside transactions that are rolled back.
 * Tests run in order and share state. A skip is not a pass.
 */
const ready = Boolean(disposableRef() && process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

type Who = { id: string | null; oauth?: boolean; service?: boolean };
type Item = {
  id: string; parent_id: string | null; state: 'visible' | 'deleted' | 'hidden'; body: string | null;
  author_name: string | null; author_role: 'writer' | 'reader' | null; is_work_author: boolean; is_mine: boolean;
  like_count: number | null; liked: boolean; edited: boolean; created_at: string;
  replies?: Item[]; reply_count?: number;
};
type Page = { total: number; comments_enabled: boolean; viewer_blocker: string | null; items: Item[] };
type Outcome = { action_id: string; action_type: string; command: string; status: string; ends_at: string | null };
type Notice = { id: string; kind: string; public_reason: string; ends_at: string | null; created_at: string };
type Detail = {
  comment: { id: string; body: string; state: string };
  reviewed_report_ids: string[]; target_version: string;
  author_history: { warnings: number; comment_suspensions: number; account_suspensions: number };
};

class Rollback extends Error {}

describe.skipIf(!ready)('Phase 29 comments end to end (0059 + 0060, disposable DB)', { timeout: 180_000 }, () => {
  let sql: ReturnType<typeof postgres>;
  const users = {
    writerA: '', writerB: '', reader: '', reader2: '', reader3: '', unverified: '', admin1: '', admin2: '',
  };
  const workIds: string[] = [];
  let wA: string; let wB: string; let a1: string; let a2Paid: string; let b1: string;
  const uuid = () => crypto.randomUUID();
  const owner = (text: string, params: unknown[] = []) =>
    sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);

  async function enter(tx: postgres.TransactionSql, who: Who) {
    const role = who.service ? 'service_role' : who.id ? 'authenticated' : 'anon';
    const claims = who.service
      ? { role: 'service_role' }
      : who.id ? { sub: who.id, role, ...(who.oauth ? { client_id: 'mcp-test-client' } : {}) } : { role };
    await tx.unsafe("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [JSON.stringify(claims), who.service ? '' : who.id ?? '']);
    await tx.unsafe(`set local role ${role}`);
  }
  async function as<T>(who: Who, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return sql.begin(async (tx) => {
      await enter(tx, who);
      return fn(tx);
    }) as Promise<T>;
  }
  /** Runs owner setup then `fn` as `who`, and always rolls the transaction back (no ledger rows remain). */
  async function probe<T>(who: Who, fn: (tx: postgres.TransactionSql) => Promise<T>,
    setup?: (tx: postgres.TransactionSql) => Promise<unknown>): Promise<T> {
    let out: T | undefined;
    try {
      await sql.begin(async (tx) => {
        if (setup) await setup(tx);
        await enter(tx, who);
        out = await fn(tx);
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) throw error;
    }
    return out as T;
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
    call<{ id: string; parent_id: string | null }>(who,
      'select public.create_comment($1::uuid, $2::uuid, $3::text, $4::uuid) as r', [work, chapter, body, parent]);
  const edit = (who: Who, id: string, body: string) =>
    call<{ id: string }>(who, 'select public.edit_comment($1::uuid, $2::text) as r', [id, body]);
  const remove = (who: Who, id: string) =>
    call<{ id: string; deleted_at: string }>(who, 'select public.delete_comment($1::uuid) as r', [id]);
  const like = (who: Who, id: string) =>
    call<{ liked: boolean; like_count: number }>(who, 'select public.toggle_comment_like($1::uuid) as r', [id]);
  const report = (who: Who, comment: string, category = '욕설·비하·혐오') =>
    call<{ id: string }>(who, 'select public.report_comment($1::uuid, $2::text) as r', [comment, category]);
  const page = (who: Who, work: string, chapter: string) =>
    call<Page>(who, 'select public.get_chapter_comments($1::uuid, $2::uuid, $3::text, 50) as r', [work, chapter, 'latest']);
  const replies = (who: Who, parent: string) =>
    call<{ items: Item[] }>(who, 'select public.get_comment_replies($1::uuid, 50) as r', [parent]);
  const detail = (actor: string, anchor: string) =>
    call<Detail | null>(service, 'select public.get_comment_report_detail($1::uuid, $2::uuid) as r', [actor, anchor]);
  // Oldest first, 101 per page: read every page so leftovers in the shared disposable DB cannot push new rows out.
  type Group = { comment_id: string; comment_state: string; statuses: string[] };
  const groups = async (actor: string, status: string): Promise<Group[]> => {
    const all: Group[] = [];
    for (;;) {
      const page = await as(service, (tx) => tx.unsafe(
        'select * from public.list_comment_report_groups($1::uuid, $2::text, 101, $3::integer)',
        [actor, status, all.length])) as unknown as Group[];
      all.push(...page);
      if (page.length < 101) return all;
    }
  };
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
        cmd.reason === undefined ? '통합 내부 사유' : cmd.reason, cmd.pub === undefined ? '통합 공개 사유' : cmd.pub,
        cmd.days ?? null]);
  }
  const notices = (who: Who) => call<Notice[]>(who, 'select public.list_my_comment_notices() as r');
  const restriction = (who: Who) =>
    call<{ kind: string; ends_at: string | null }>(who, 'select public.get_my_comment_restriction() as r');
  const profile = async (id: string) => (await owner(`select sanction_kind, sanctioned_until, comment_sanction_kind,
    comment_sanctioned_until, reader_nickname, pen_name from public.profiles where id = $1`, [id]))[0];
  const find = (p: Page, id: string) => p.items.find((i) => i.id === id);
  const readBody = (who: Who, chapter: string) =>
    call<string | null>(who, 'select public.read_chapter_content($1::uuid) as r', [chapter]);

  /** Lifts an account suspension through the existing 0006 path (audit row + apply_user_sanction). */
  async function liftAccount(target: string) {
    const [{ id }] = await owner(`insert into public.admin_actions (actor_id, action_type, target_user_id, reason)
      values ($1, 'user_sanction_lift', $2, '통합 테스트 해제') returning id`, [users.admin1, target]);
    return as(service, (tx) => tx.unsafe(
      `select public.apply_user_sanction($1, $2, 'lift', '해제 안내', null, null, $3) as r`, [users.admin1, target, id]));
  }

  // Shared flow state.
  const s = {
    x: '', xReplyWriter: '', xReplyReader2: '', y: '', yReplyReader: '', z: '', w: '', d: '',
    xReports: [] as string[], zReports: [] as string[], wReports: [] as string[], dReports: [] as string[],
    raceKeys: [] as string[], raceWinner: null as null | { key: string; actor: string; out: Outcome; version: string },
    reportsBefore: 0, versionBefore: '',
  };

  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 10, prepare: false });
    const applied = await owner(`select
        exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'comments') as c59,
        exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'comment_reports') as c60`);
    if (!applied[0].c59 || !applied[0].c60) throw new Error('0059/0060 are not applied to the disposable DB');

    for (const key of Object.keys(users) as (keyof typeof users)[]) users[key] = (await createTestUser()).id;
    const verified = Object.entries(users).filter(([k]) => k !== 'unverified').map(([, id]) => id);
    await owner('update auth.users set phone_confirmed_at = now() where id = any($1::uuid[])', [verified]);
    for (const w of [users.writerA, users.writerB]) {
      await owner("update public.profiles set role = 'writer', pen_name = $2 where id = $1", [w, `통합필명${w.slice(0, 6)}`]);
    }
    await owner("select public.grant_admin($1, '29-09 test', 'vitest')", [users.admin1]);
    await owner("select public.grant_admin($1, '29-09 test', 'vitest')", [users.admin2]);

    wA = uuid(); wB = uuid(); a1 = uuid(); a2Paid = uuid(); b1 = uuid();
    await owner('insert into public.works (id, owner_id, title) values ($1, $2, $3), ($4, $5, $6)',
      [wA, users.writerA, '통합 작품 A', wB, users.writerB, '통합 작품 B']);
    workIds.push(wA, wB);
    await owner(`insert into public.chapters (id, work_id, title, content, order_index, is_published, price_tier) values
      ($1, $2, 'A 1화', 'A 무료 본문', 1, true, null),
      ($3, $2, 'A 2화', 'A 유료 본문', 2, true, 10),
      ($4, $5, 'B 1화', 'B 무료 본문', 1, true, null)`, [a1, wA, a2Paid, b1, wB]);
    const [{ n }] = await owner('select count(*)::int as n from public.reports');
    s.reportsBefore = n;
    const [{ v }] = await owner('select public.moderation_target_version($1, $2) as v', [wA, a1]);
    s.versionBefore = v;
  }, 180_000);

  afterAll(async () => {
    if (!sql) return;
    const leftovers: Record<string, number> = {};
    try {
      await owner("select public.revoke_admin($1, '29-09 test end', 'vitest')", [users.admin1]).catch(() => undefined);
      await owner("select public.revoke_admin($1, '29-09 test end', 'vitest')", [users.admin2]).catch(() => undefined);
      if (workIds.length) {
        const inWorks = 'select id from public.comments where work_id = any($1::uuid[])';
        await owner(`delete from public.comment_likes where comment_id in (${inWorks})`, [workIds]);
        await owner(`delete from public.comment_reports where comment_id in (${inWorks})`, [workIds]);
        // Comments referenced by append-only audit/notice rows cannot be removed; delete the rest, replies first.
        const pinned = `select target_comment_id from public.admin_actions where target_comment_id is not null
          union select comment_id from public.comment_moderation_notices where comment_id is not null`;
        await owner(`delete from public.comments where work_id = any($1::uuid[]) and parent_id is not null
          and id not in (${pinned})`, [workIds]);
        await owner(`delete from public.comments c where c.work_id = any($1::uuid[]) and c.id not in (${pinned})
          and not exists (select 1 from public.comments r where r.parent_id = c.id)`, [workIds]);
        await owner(`delete from public.chapters ch where ch.work_id = any($1::uuid[])
          and not exists (select 1 from public.comments c where c.chapter_id = ch.id)`, [workIds]).catch(() => undefined);
        await owner(`delete from public.works w where w.id = any($1::uuid[])
          and not exists (select 1 from public.chapters ch where ch.work_id = w.id)`, [workIds]).catch(() => undefined);
        const ids = Object.values(users);
        const [row] = await owner(`select
            (select count(*)::int from public.comments where work_id = any($1::uuid[])) as comments,
            (select count(*)::int from public.chapters where work_id = any($1::uuid[])) as chapters,
            (select count(*)::int from public.works where id = any($1::uuid[])) as works,
            (select count(*)::int from public.admin_actions where actor_id = any($2::uuid[])) as admin_actions,
            (select count(*)::int from public.user_sanctions where user_id = any($2::uuid[])) as user_sanctions,
            (select count(*)::int from public.comment_moderation_notices where user_id = any($2::uuid[])) as notices,
            (select count(*)::int from public.warning_acknowledgements where user_id = any($2::uuid[])) as warning_acks`,
          [workIds, ids]);
        Object.assign(leftovers, row);
      }
    } finally {
      await sql.end();
      for (const id of Object.values(users)) if (id) await deleteTestUser(id);
      console.info('[29-09 cleanup] rows left on the disposable DB (append-only audit pins):', JSON.stringify(leftovers));
    }
  }, 180_000);

  // Keep each user under the 5-per-minute window between steps.
  beforeEach(async () => {
    if (workIds.length) {
      await owner(`update public.comments set created_at = created_at - interval '2 minutes'
        where work_id = any($1::uuid[])`, [workIds]).catch(() => undefined);
    }
  });

  it('keeps the 0051/0052 unverified gates and 0006 sanction semantics through the 0059/0060 redefinitions', async () => {
    // handle_new_user: real Auth sign-up still creates profile + wallet, now with a reader nickname; trigger-only.
    const [nu] = await owner(`select p.role, p.sanction_kind, p.comment_sanction_kind, p.reader_nickname,
        (select count(*)::int from public.wallets w where w.id = p.id) as wallets
      from public.profiles p where p.id = $1`, [users.unverified]);
    expect(nu).toMatchObject({ role: 'reader', sanction_kind: 'none', comment_sanction_kind: 'none', wallets: 1 });
    expect(nu.reader_nickname).toMatch(/\S/);
    const [cat] = await owner(`select
        (select count(*)::int from pg_trigger where tgname = 'on_auth_user_created' and not tgisinternal
           and tgrelid = 'auth.users'::regclass and tgfoid = 'public.handle_new_user()'::regprocedure) as new_user_trigger,
        has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') as hnu_auth,
        has_function_privilege('anon', 'public.handle_new_user()', 'execute') as hnu_anon,
        (select count(*)::int from pg_trigger where tgname = 'chapters_verified_paid_gate') as paid_gate,
        has_function_privilege('authenticated', 'public.user_is_verified(uuid)', 'execute') as verified_auth,
        has_function_privilege('anon', 'public.user_is_verified(uuid)', 'execute') as verified_anon,
        has_function_privilege('service_role', 'public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)', 'execute') as apply_svc,
        has_function_privilege('authenticated', 'public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)', 'execute') as apply_auth,
        has_function_privilege('anon', 'public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)', 'execute') as apply_anon,
        (select prosecdef from pg_proc where oid = 'public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)'::regprocedure) as apply_definer,
        position('mcp_reject_oauth_caller' in pg_get_functiondef('public.apply_user_sanction(uuid,uuid,text,text,text,timestamptz,uuid)'::regprocedure)) > 0 as apply_guard,
        (select count(*)::int from pg_trigger where tgrelid = 'public.profiles'::regclass and not tgisinternal
           and tgfoid = 'public.guard_profile_sanction_cache()'::regprocedure) as cache_trigger`);
    expect(cat).toEqual({
      new_user_trigger: 1, hnu_auth: false, hnu_anon: false, paid_gate: 1, verified_auth: false, verified_anon: false,
      apply_svc: true, apply_auth: false, apply_anon: false, apply_definer: true, apply_guard: true, cache_trigger: 1,
    });

    // admin_actions / user_sanctions CHECKs keep every pre-0060 value.
    const [checks] = await owner(`select
        (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.admin_actions'::regclass
           and conname = 'admin_actions_action_type_check') as actions,
        (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.user_sanctions'::regclass
           and conname = 'user_sanctions_kind_check') as kinds`);
    for (const t of ['report_resolve', 'report_dismiss', 'work_blind', 'work_unblind', 'chapter_blind', 'chapter_unblind',
      'user_warn', 'user_suspend', 'user_permanent_suspend', 'user_sanction_lift', 'review_maintain', 'review_unblind',
      'admin_grant', 'admin_revoke', 'comment_hide', 'comment_report_dismiss', 'user_comment_suspend',
      'user_comment_permanent_suspend', 'work_cover_remove']) expect(checks.actions).toContain(`'${t}'`);
    for (const k of ['warning', 'suspension', 'permanent_suspension', 'lift', 'comment_suspension',
      'comment_permanent_suspension']) expect(checks.kinds).toContain(`'${k}'`);
    const [{ bad }] = await owner(`select count(*)::int as bad from public.admin_actions where action_type not in (
      'report_resolve','report_dismiss','work_blind','work_unblind','chapter_blind','chapter_unblind','user_warn',
      'user_suspend','user_permanent_suspend','user_sanction_lift','review_maintain','review_unblind','admin_grant',
      'admin_revoke','comment_hide','comment_report_dismiss','user_comment_suspend','user_comment_permanent_suspend',
      'work_cover_remove')`);
    expect(bad).toBe(0);

    // guard_profile_sanction_cache still protects the original account cache columns as well as the new ones.
    await expect(owner("update public.profiles set sanction_kind = 'suspension', sanctioned_until = now() + interval '1 day' where id = $1",
      [users.reader])).rejects.toThrow('sanction_cache_protected');
    await expect(owner("update public.profiles set comment_sanction_kind = 'comment_permanent_suspension' where id = $1",
      [users.reader])).rejects.toThrow('sanction_cache_protected');
    // The audit-row binding of apply_user_sanction is unchanged.
    await expect(as(service, (tx) => tx.unsafe(
      `select public.apply_user_sanction($1, $2, 'warning', '사유', null, null, $3)`, [users.admin1, users.reader, uuid()])))
      .rejects.toThrow('audit_action_mismatch');
    await expect(as({ id: users.admin1, oauth: true }, (tx) => tx.unsafe('select public.list_my_comment_notices()')))
      .rejects.toThrow('browser session required');

    // Unverified gates: paid publishing (0051 trigger) and comment writing; likes and reading stay open.
    const unverifiedWork = uuid();
    await expect(probe(me(users.unverified), (tx) => tx.unsafe(
      `insert into public.chapters (work_id, title, content, order_index, is_published, price_tier)
       values ($1, '미인증 유료', 'x', 1, true, 10)`, [unverifiedWork]), async (tx) => {
      await tx.unsafe("update public.profiles set role = 'writer', pen_name = $2 where id = $1",
        [users.unverified, `미인증${users.unverified.slice(0, 6)}`]);
      await tx.unsafe('insert into public.works (id, owner_id, title, age_rating) values ($1, $2, $3, \'all\')',
        [unverifiedWork, users.unverified, '미인증 작품']);
    })).rejects.toThrow('verification_required_for_paid');
    await expect(create(me(users.unverified), wA, a1, '미인증 댓글')).rejects.toThrow('verification_required');
    expect((await page(me(users.unverified), wA, a1)).viewer_blocker).toBe('verification_required');
    expect(await readBody(me(users.unverified), a1)).toBe('A 무료 본문');
  });

  it('writes, replies and likes with the right author labels and no identity leaks to anon', async () => {
    const x = await create(me(users.reader), wA, a1, '원 댓글 X 본문');
    const xw = await create(me(users.writerA), wA, a1, '작가 답글', x.id);
    const xr = await create(me(users.reader2), wA, a1, '독자2 답글', x.id);
    // A reply to a reply is normalised to the top-level parent (one level deep).
    const nested = await create(me(users.reader), wA, a1, '답글의 답글', xr.id);
    expect(nested.parent_id).toBe(x.id);
    s.x = x.id; s.xReplyWriter = xw.id; s.xReplyReader2 = xr.id;

    expect(await like(me(users.reader2), x.id)).toEqual({ liked: true, like_count: 1 });
    expect(await like(me(users.unverified), x.id)).toEqual({ liked: true, like_count: 2 });
    expect(await like(me(users.unverified), x.id)).toEqual({ liked: false, like_count: 1 });
    await expect(like(anon, x.id)).rejects.toThrow('permission denied');

    const mine = await page(me(users.reader2), wA, a1);
    const item = find(mine, x.id)!;
    expect(item).toMatchObject({ state: 'visible', body: '원 댓글 X 본문', author_role: 'reader', is_mine: false,
      liked: true, like_count: 1, reply_count: 3 });
    expect(item.replies!.map((r) => r.id)).toEqual([xw.id, xr.id, nested.id]);
    const writerReply = item.replies![0];
    expect(writerReply).toMatchObject({ author_role: 'writer', is_work_author: true,
      author_name: (await profile(users.writerA)).pen_name });
    expect(item.replies![1]).toMatchObject({ is_mine: true, author_role: 'reader' });

    const pub = await page(anon, wA, a1);
    expect(pub.viewer_blocker).toBe('auth_required');
    expect(find(pub, x.id)).toMatchObject({ liked: false, is_mine: false, body: '원 댓글 X 본문' });
    const text = JSON.stringify(pub);
    for (const id of Object.values(users)) expect(text).not.toContain(id);
    expect(text).not.toContain('author_id');
    // OAuth (MCP) callers stay out of the comment RPCs.
    await expect(page({ id: users.reader, oauth: true }, wA, a1)).rejects.toThrow('browser session required');
  });

  it('reports go to the comment queue only; unverified readers can report once, never their own', async () => {
    const z = await create(me(users.writerB), wA, a1, '댓글 정지 대상 Z');
    const w = await create(me(users.reader3), wA, a1, '계정 정지 대상 W');
    const d = await create(me(users.writerA), wA, a1, '기각 대상 D');
    const y = await create(me(users.reader2), wA, a1, '삭제될 원 댓글 Y');
    s.z = z.id; s.w = w.id; s.d = d.id; s.y = y.id;
    s.yReplyReader = (await create(me(users.reader), wA, a1, '삭제될 Y의 답글', y.id)).id;

    s.xReports.push((await report(me(users.reader2), s.x, '욕설·비하·혐오')).id);
    s.xReports.push((await report(me(users.unverified), s.x, '스포일러')).id);
    await expect(report(me(users.unverified), s.x, '기타')).rejects.toThrow('already_reported');
    await expect(report(me(users.reader), s.x)).rejects.toThrow('own_comment');
    await expect(report(anon, s.x)).rejects.toThrow('permission denied');
    s.zReports.push((await report(me(users.reader), z.id, '광고·도배')).id);
    s.zReports.push((await report(me(users.unverified), z.id, '광고·도배')).id);
    s.wReports.push((await report(me(users.reader), w.id, '기타')).id);
    s.dReports.push((await report(me(users.reader2), d.id, '스포일러')).id);
    const [{ n }] = await owner('select count(*)::int as n from public.reports');
    expect(n).toBe(s.reportsBefore);
    // The Phase 7 work/chapter report path still works for a reader (probe rolled back).
    const legacy = await probe(me(users.reader), (tx) => tx.unsafe(
      "insert into public.reports (reporter_id, work_id, reason_category) values ($1, $2, '스팸/광고') returning id",
      [users.reader, wA]));
    expect(legacy).toHaveLength(1);
  });

  it('hides a parent: replies stay, hidden body never reaches readers, author gets a notice', async () => {
    const out = await moderate({ comment: s.x, ids: s.xReports, action: 'hide', reason: '내부: 혐오 표현', pub: '운영정책 위반' });
    expect(out).toMatchObject({ action_type: 'comment_hide', status: 'resolved' });

    for (const who of [anon, me(users.reader), me(users.reader2)]) {
      const p = await page(who, wA, a1);
      const x = find(p, s.x)!;
      expect(x).toMatchObject({ state: 'hidden', body: null, author_name: null, author_role: null, like_count: null,
        is_mine: false, liked: false, reply_count: 3 });
      expect(x.replies!.map((r) => r.state)).toEqual(['visible', 'visible', 'visible']);
      expect(JSON.stringify(p)).not.toContain('원 댓글 X 본문');
      expect(JSON.stringify(p)).not.toContain('운영정책 위반');
    }
    const rep = await replies(anon, s.x);
    expect(rep.items.map((r) => r.id)).toContain(s.xReplyReader2);
    await expect(create(me(users.reader2), wA, a1, '숨김 부모에 답글', s.x)).rejects.toThrow('parent_unavailable');
    await expect(like(me(users.reader2), s.x)).rejects.toThrow('comment_unavailable');
    await expect(edit(me(users.reader), s.x, '숨김 뒤 수정')).rejects.toThrow('comment_unavailable');
    await expect(report(me(users.writerB), s.x)).rejects.toThrow('comment_unavailable');

    // Administrators still see the original body; reporter identities never appear.
    const det = (await detail(users.admin1, s.xReports[0]))!;
    expect(det.comment).toMatchObject({ body: '원 댓글 X 본문', state: 'hidden' });
    const detText = JSON.stringify(det);
    for (const id of [users.reader2, users.unverified]) expect(detText).not.toContain(id);
    expect((await groups(users.admin1, 'resolved')).find((g) => g.comment_id === s.x))
      .toMatchObject({ comment_state: 'hidden', statuses: ['resolved'] });

    // Author notice: listed with the public reason only, acknowledged idempotently, others cannot ack.
    const list = await notices(me(users.reader));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'comment_hidden', public_reason: '운영정책 위반', ends_at: null });
    expect(JSON.stringify(list)).not.toContain('내부: 혐오 표현');
    await expect(call(me(users.reader2), 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id]))
      .rejects.toThrow('notice_not_found');
    expect(await call(me(users.reader), 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id])).toBe(true);
    expect(await call(me(users.reader), 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id])).toBe(true);
    expect(await notices(me(users.reader))).toEqual([]);
    // Hiding a comment does not suspend its author.
    expect(await profile(users.reader)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'none' });
    expect((await create(me(users.reader), wA, a1, '숨김 뒤 새 댓글')).id).toBeTruthy();
  });

  it('a deleted parent keeps its replies as a placeholder without its body', async () => {
    await remove(me(users.reader2), s.y);
    const again = await remove(me(users.reader2), s.y);
    expect(again.id).toBe(s.y);
    const p = await page(me(users.reader2), wA, a1);
    expect(find(p, s.y)).toMatchObject({ state: 'deleted', body: null, author_name: null, is_mine: false, reply_count: 1 });
    expect(find(p, s.y)!.replies![0]).toMatchObject({ id: s.yReplyReader, state: 'visible', body: '삭제될 Y의 답글' });
    expect(JSON.stringify(p)).not.toContain('삭제될 원 댓글 Y');
    await expect(create(me(users.reader), wA, a1, '삭제 부모에 답글', s.y)).rejects.toThrow('parent_unavailable');
  });

  it('warns through the existing warning path (no comment notice, nothing blocked)', async () => {
    const r = await report(me(users.reader), s.xReplyReader2, '기타');
    const out = await moderate({ comment: s.xReplyReader2, ids: [r.id], action: 'warn' });
    expect(out).toMatchObject({ action_type: 'user_warn', status: 'resolved' });
    const [warning] = await owner("select id, public_reason from public.user_sanctions where user_id = $1 and kind = 'warning'",
      [users.reader2]);
    expect(warning.public_reason).toBe('통합 공개 사유');
    expect(await notices(me(users.reader2))).toEqual([]);
    expect(await call(me(users.reader2), 'select public.acknowledge_warning($1::uuid) as r', [warning.id])).toBe(true);
    expect(await profile(users.reader2)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'none' });
    expect((await create(me(users.reader2), wA, a1, '경고 뒤 댓글')).id).toBeTruthy();
  });

  it('two administrators racing on one comment: exactly one comment suspension, idempotent retry', async () => {
    const version = (await detail(users.admin1, s.zReports[0]))!.target_version;
    const attempts = [
      { actor: users.admin1, key: uuid() },
      { actor: users.admin2, key: uuid() },
    ];
    const results = await Promise.allSettled(attempts.map((a) => moderate({
      actor: a.actor, key: a.key, comment: s.z, ids: s.zReports, version, action: 'comment_suspend', days: 7,
    })));
    const winners = results.map((r, i) => ({ r, a: attempts[i] })).filter((x) => x.r.status === 'fulfilled');
    const losers = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(String(losers[0].reason?.message)).toContain('stale_target');
    const win = winners[0];
    const out = (win.r as PromiseFulfilledResult<Outcome>).value;
    expect(out).toMatchObject({ action_type: 'user_comment_suspend', status: 'resolved' });
    s.raceWinner = { key: win.a.key, actor: win.a.actor, out, version };

    // Retrying the winner's request returns the same result; the loser's retry is stale.
    const replay = await moderate({ actor: win.a.actor, key: win.a.key, comment: s.z, ids: [...s.zReports].reverse(),
      version, action: 'comment_suspend', days: 7 });
    expect(replay).toEqual(out);
    const loser = attempts.find((a) => a.key !== win.a.key)!;
    await expect(moderate({ actor: loser.actor, key: loser.key, comment: s.z, ids: s.zReports, version,
      action: 'comment_suspend', days: 7 })).rejects.toThrow('stale_target');
    const [{ actions }] = await owner('select count(*)::int as actions from public.admin_actions where target_comment_id = $1', [s.z]);
    const [{ sanctions }] = await owner("select count(*)::int as sanctions from public.user_sanctions where user_id = $1", [users.writerB]);
    expect({ actions, sanctions }).toEqual({ actions: 1, sanctions: 1 });
  });

  it('comment suspension blocks only comment writing; writing, purchases, reading, likes and reports remain (D-12)', async () => {
    const who = me(users.writerB);
    const ends = s.raceWinner!.out.ends_at!;
    expect(await profile(users.writerB)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'comment_suspension' });
    expect(await restriction(who)).toMatchObject({ kind: 'comment_suspension' });
    expect(new Date((await restriction(who)).ends_at!).toISOString()).toBe(new Date(ends).toISOString());
    await expect(create(who, wA, a1, '정지 중 댓글')).rejects.toThrow('comment_suspended');
    await expect(create(who, wB, b1, '정지 중 내 작품 댓글')).rejects.toThrow('comment_suspended');
    await expect(create(who, wA, a1, '정지 중 답글', s.d)).rejects.toThrow('comment_suspended');
    expect((await page(who, wA, a1)).viewer_blocker).toBe('comment_suspended');

    // Comment likes and comment reports.
    expect((await like(who, s.d)).liked).toBe(true);
    const dLate = await report(who, s.yReplyReader, '기타');
    expect(dLate.id).toBeTruthy();
    // Account-level write gate untouched.
    expect(await call(who, 'select public.get_write_access($1::uuid) as r', [users.writerB])).toMatchObject({ can_write: true });
    // Writing (studio): new work, new chapter, work edit, comment toggle of own work.
    const written = await probe(who, async (tx) => {
      const nw = await tx.unsafe("insert into public.works (owner_id, title) values ($1, '정지 중 새 작품') returning id", [users.writerB]);
      const ch = await tx.unsafe(`insert into public.chapters (work_id, title, content, order_index)
        values ($1, '정지 중 새 회차', '본문', 9) returning id`, [wB]);
      const up = await tx.unsafe("update public.works set title = '정지 중 수정' where id = $1 returning id", [wB]);
      const toggle = await tx.unsafe('update public.works set comments_enabled = false where id = $1 returning comments_enabled', [wB]);
      return { nw: nw.length, ch: ch.length, up: up.length, toggle: toggle[0]?.comments_enabled };
    });
    expect(written).toEqual({ nw: 1, ch: 1, up: 1, toggle: false });
    // Reading: free chapter, and a paid chapter after a purchase (rolled back, no ledger rows kept).
    expect(await readBody(who, a1)).toBe('A 무료 본문');
    expect(await readBody(who, a2Paid)).toBeNull();
    const bought = await probe(who, async (tx) => {
      const [{ order }] = await tx.unsafe('select public.create_purchase_order($1::uuid[], $2::uuid) as order', [[a2Paid], uuid()]);
      await tx.unsafe('select public.pay_purchase_order($1)', [order]);
      const [{ body }] = await tx.unsafe('select public.read_chapter_content($1) as body', [a2Paid]);
      return body as string;
    }, (tx) => tx.unsafe('update public.wallets set balance = balance + 100 where id = $1', [users.writerB]));
    expect(bought).toBe('A 유료 본문');
    // Work/chapter report (Phase 7 path).
    const legacy = await probe(who, (tx) => tx.unsafe(
      "insert into public.reports (reporter_id, work_id, reason_category) values ($1, $2, '스팸/광고') returning id",
      [users.writerB, wA]));
    expect(legacy).toHaveLength(1);

    const list = await notices(who);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'comment_suspension', public_reason: '통합 공개 사유' });
    expect(new Date(list[0].ends_at!).toISOString()).toBe(new Date(ends).toISOString());
    expect(await call(who, 'select public.acknowledge_comment_notice($1::uuid) as r', [list[0].id])).toBe(true);
    expect(await notices(who)).toEqual([]);
  });

  it('account suspension also blocks comments, likes and reports, keeps reading and notices; lift restores (D-12)', async () => {
    const out = await moderate({ comment: s.w, ids: s.wReports, action: 'account_suspend', days: 7 });
    expect(out).toMatchObject({ action_type: 'user_suspend', status: 'resolved' });
    const who = me(users.reader3);
    expect(await profile(users.reader3)).toMatchObject({ sanction_kind: 'suspension', comment_sanction_kind: 'none' });
    await expect(create(who, wA, a1, '계정 정지 중 댓글')).rejects.toThrow('write_suspended');
    await expect(create(who, wB, b1, '계정 정지 중 다른 작품')).rejects.toThrow('write_suspended');
    await expect(edit(who, s.w, '계정 정지 중 수정')).rejects.toThrow('write_suspended');
    await expect(like(who, s.d)).rejects.toThrow('write_suspended');
    await expect(report(who, s.d)).rejects.toThrow('write_suspended');
    expect((await page(who, wA, a1)).viewer_blocker).toBe('write_suspended');
    expect(await readBody(who, a1)).toBe('A 무료 본문');
    expect(await notices(who)).toEqual([]);
    expect(await restriction(who)).toEqual({ kind: 'none', ends_at: null });

    // Existing lift semantics (0006 path through the redefined apply_user_sanction).
    await liftAccount(users.reader3);
    expect(await profile(users.reader3)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'none' });
    expect((await create(who, wA, a1, '해제 뒤 댓글')).id).toBeTruthy();
    // An account lift does not clear a comment suspension.
    await liftAccount(users.writerB);
    expect((await profile(users.writerB)).comment_sanction_kind).toBe('comment_suspension');
    await expect(create(me(users.writerB), wA, a1, '계정 lift 뒤에도 댓글 정지')).rejects.toThrow('comment_suspended');
  });

  it('dismisses without touching the comment or its author, and leaves the work/chapter queue alone', async () => {
    const out = await moderate({ comment: s.d, ids: s.dReports, action: 'dismiss', reason: null, pub: null });
    expect(out).toMatchObject({ action_type: 'comment_report_dismiss', status: 'dismissed' });
    expect(find(await page(anon, wA, a1), s.d)).toMatchObject({ state: 'visible', body: '기각 대상 D' });
    expect(await notices(me(users.writerA))).toEqual([]);
    expect(await profile(users.writerA)).toMatchObject({ sanction_kind: 'none', comment_sanction_kind: 'none' });
    expect((await groups(users.admin1, 'dismissed')).some((g) => g.comment_id === s.d)).toBe(true);
    const [{ v }] = await owner('select public.moderation_target_version($1, $2) as v', [wA, a1]);
    expect(v).toBe(s.versionBefore);
    const [{ n }] = await owner('select count(*)::int as n from public.reports');
    expect(n).toBe(s.reportsBefore);
    const [{ leaked }] = await owner(`select count(*)::int as leaked from public.admin_actions
      where target_comment_id is not null and (target_work_id is not null or target_chapter_id is not null)`);
    expect(leaked).toBe(0);
  });

  it('shows the current nickname / pen name on earlier comments after a change', async () => {
    const nick = `새닉${uuid().slice(0, 8)}`;
    const pen = `새필명${uuid().slice(0, 8)}`;
    // Change as the table owner; the settings screen path has its own tests.
    await owner('update public.profiles set reader_nickname = $2 where id = $1', [users.reader, nick]);
    // 0066 allows a pen name change once every 14 days: backdate the last change with the guard off (test only).
    await sql.begin(async (tx) => {
      await tx.unsafe('set local session_replication_role = replica');
      await tx.unsafe("update public.profiles set pen_name_set_at = now() - interval '15 days' where id = $1", [users.writerA]);
    });
    await owner('update public.profiles set pen_name = $2 where id = $1', [users.writerA, pen]);
    const p = await page(anon, wA, a1);
    expect(find(p, s.y)!.replies![0]).toMatchObject({ id: s.yReplyReader, author_name: nick, author_role: 'reader' });
    expect(find(p, s.x)!.replies!.find((r) => r.id === s.xReplyWriter)).toMatchObject({ author_name: pen, author_role: 'writer' });
    expect(find(p, s.d)).toMatchObject({ author_name: pen });
    await expect(owner('update public.profiles set reader_nickname = $2 where id = $1', [users.reader2, nick.toUpperCase()]))
      .rejects.toThrow();
  });

  it('closes and reopens comments on one work without affecting the other', async () => {
    // Only the owner can flip the switch (RLS + column grant).
    const notOwner = await as(me(users.reader), (tx) => tx.unsafe(
      'update public.works set comments_enabled = false where id = $1 returning id', [wA]));
    expect(notOwner).toHaveLength(0);
    await expect(as(anon, (tx) => tx.unsafe('update public.works set comments_enabled = false where id = $1', [wA])))
      .rejects.toThrow('permission denied');
    const closed = await as(me(users.writerA), (tx) => tx.unsafe(
      'update public.works set comments_enabled = false where id = $1 returning comments_enabled', [wA]));
    expect(closed[0].comments_enabled).toBe(false);

    const reader = me(users.reader);
    await expect(create(reader, wA, a1, '닫힌 작품 댓글')).rejects.toThrow('comments_closed');
    await expect(create(reader, wA, a1, '닫힌 작품 답글', s.d)).rejects.toThrow('comments_closed');
    await expect(edit(reader, s.yReplyReader, '닫힌 작품 수정')).rejects.toThrow('comments_closed');
    await expect(like(reader, s.d)).rejects.toThrow('comments_closed');
    await expect(report(me(users.reader3), s.d)).rejects.toThrow('comments_closed');
    const p = await page(reader, wA, a1);
    expect(p).toMatchObject({ comments_enabled: false, viewer_blocker: 'comments_closed' });
    expect(find(p, s.d)).toMatchObject({ state: 'visible', body: '기각 대상 D' });
    expect((await page(anon, wA, a1)).comments_enabled).toBe(false);
    // Own comments can still be deleted while closed.
    const mineLater = (await owner(`select id from public.comments where author_id = $1 and work_id = $2
      and body = '숨김 뒤 새 댓글'`, [users.reader, wA]))[0].id as string;
    expect((await remove(reader, mineLater)).id).toBe(mineLater);
    // The other work is unaffected.
    expect((await page(reader, wB, b1))).toMatchObject({ comments_enabled: true, viewer_blocker: null });
    expect((await create(reader, wB, b1, '다른 작품은 열림')).id).toBeTruthy();

    const reopened = await as(me(users.writerA), (tx) => tx.unsafe(
      'update public.works set comments_enabled = true where id = $1 returning comments_enabled', [wA]));
    expect(reopened[0].comments_enabled).toBe(true);
    expect((await create(reader, wA, a1, '재개 뒤 댓글')).id).toBeTruthy();
    expect((await page(reader, wA, a1))).toMatchObject({ comments_enabled: true, viewer_blocker: null });
  });

  it('author history in the admin detail reflects the flow', async () => {
    const [r] = await Promise.all([report(me(users.reader), s.d, '기타')]);
    const d = (await detail(users.admin1, r.id))!;
    expect(d.author_history).toEqual({ warnings: 0, comment_suspensions: 0, account_suspensions: 0 });
    const z = (await detail(users.admin1, s.zReports[0]))!;
    expect(z.author_history).toEqual({ warnings: 0, comment_suspensions: 1, account_suspensions: 0 });
    const w = (await detail(users.admin1, s.wReports[0]))!;
    expect(w.author_history.account_suspensions).toBe(1);
  });
});
