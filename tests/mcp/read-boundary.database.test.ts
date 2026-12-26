import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';
import {
  cleanupMcpOAuth, createWriter, decodeClaims, issueMcpToken, restRows,
  type IssuedToken, type Writer,
} from '../helpers/mcp-oauth';

/**
 * 13-01 D-17 boundary on a disposable Supabase project with 0037 -> 0038 -> 0039 -> 0041 -> 0042 applied.
 * - Every permanent public table is closed to OAuth bearers (JWT carries client_id),
 *   except works / chapters / kb_nodes / work_ai_instructions, which allow SELECT of the
 *   bearer's own rows while its MCP grant is live, and never DML.
 * - mcp_read_owned_chapter_content(uuid) returns the owner's chapter body in every state.
 * - 14-01: mcp_proposals is blocked like every other table; only the three bearer-only propose
 *   RPCs (guard) create rows, and browsers have no direct DML either.
 * - 14-04: the five decision RPCs (0042) are browser-only ('block'): OAuth gets 42501 first.
 * - Browser sessions (no client_id) and anonymous readers keep their behavior.
 * SUPABASE_DB_URL marks this file for vitest's serialized db project. This suite never
 * applies migrations and never prints tokens or response bodies.
 */
const dbUrl = process.env.SUPABASE_DB_URL;
const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const ready = Boolean(disposableRef() && dbUrl && apiUrl && anonKey
  && process.env.SUPABASE_SERVICE_ROLE_KEY);

const READ_TABLES = ['works', 'chapters', 'kb_nodes', 'work_ai_instructions'] as const;
/**
 * 13-PLAN-NOTES catalog (40 permanent public tables) + 14-01 mcp_proposals = 41, + 0057 author_subscriptions
 * and 0058 work_tags / search_* (5) = 47, + 0059 comments / comment_likes = 49, + 0060 comment_reports /
 * comment_moderation_notices = 51, + 0062 (Phase 23) ranking_snapshot_entries / ranking_snapshot_runs = 53
 * (Phase 22's 0061 adds no table), + 0067 byok_generation_locks (Phase 11 BUG-02, service_role only; 0068 adds
 * oauth_browser_only) = 54, + 0073 terms_consents = 55, + 0071 payment_refund_requests / 0074 content_refunds = 57,
 * + 0075 count_dedup_marks (A-07, no API grants) = 58, + 0079 password_check_attempts (A-20, no API grants) = 59, confirmed against the disposable DB.
 */
const EXPECTED_PUBLIC_TABLES = [
  'admin_actions', 'admin_users', 'ai_doc_activation_approvals', 'ai_doc_activation_evidence',
  'ai_doc_plan_decision_log', 'ai_doc_plan_shadow_log', 'ai_generation_locks', 'ai_usage', 'author_subscriptions',
  'byok_generation_locks', 'byok_keys', 'byok_validation_log', 'chapter_reading_state', 'chapters', 'comment_likes',
  'comment_moderation_notices', 'comment_reports', 'comments', 'content_refunds', 'count_dedup_marks', 'entitlements',
  'kb_nodes', 'kb_template_backfill_copies', 'kb_template_seed_catalog', 'ledger_entries',
  'mcp_connections', 'mcp_proposals', 'moderation_review_requests', 'order_items', 'orders', 'payment_orders',
  'payment_refund_requests', 'payment_topup_tiers', 'password_check_attempts', 'profiles', 'publication_notifications',
  'ranking_snapshot_entries', 'ranking_snapshot_runs', 'reading_progress', 'reports',
  'search_featured_terms', 'search_hidden_terms', 'search_queries', 'search_settings',
  'terms_consents', 'user_sanctions', 'wallets', 'warning_acknowledgements', 'work_ai_instructions',
  'work_bookmarks', 'work_likes', 'work_subscriptions', 'work_tags', 'works', 'world_branch_docs',
  'world_branch_notices', 'world_branches', 'world_era_placements', 'world_eras',
].sort();
const SENSITIVE_0038 = [
  'wallets', 'ledger_entries', 'byok_keys', 'byok_validation_log', 'orders', 'order_items',
  'entitlements', 'payment_orders', 'mcp_connections', 'ai_usage',
];
const BLOCKED_TABLES = EXPECTED_PUBLIC_TABLES.filter((t) => !(READ_TABLES as readonly string[]).includes(t));

/**
 * 13-01b: every public SECURITY DEFINER function that anon, authenticated or PUBLIC may
 * EXECUTE (37 on the disposable DB after 0039, 40 after 0041, 45 after 0042, 69 after 0058 (+1 with 0045 mcp_whoami), +1 after 0061), with its 13-01b-SUMMARY classification. A new or
 * re-granted definer RPC that is not listed here fails the catalog test, so it must be
 * classified before MCP tools (13-05) are registered.
 * - block: an OAuth bearer (JWT client_id) gets 42501 from mcp_reject_oauth_caller()
 *   (current_user_can_write answers false instead, it sits inside write policies).
 * - guard: live MCP grant (+ owner) re-checked inside the body.
 * - keep: already browser-only, public visibility only, or trigger-only.
 */
type RpcClass = 'block' | 'guard' | 'keep';
const EXPOSED_DEFINER_RPCS: Record<string, RpcClass> = {
  // 14-04 (0042): writer decisions, browser session only (OAuth guard is the first statement).
  'accept_mcp_chapter_draft(uuid,text,text,jsonb)': 'block',
  'accept_mcp_kb_create(uuid,uuid,text)': 'block',
  'accept_mcp_kb_edit(uuid,text,text,jsonb)': 'block',
  // 0073 (A-02): 가입 동의 기록, browser session only.
  'accept_terms(text,text,boolean)': 'block',
  'acknowledge_publication_notification(uuid)': 'block',
  'acknowledge_warning(uuid)': 'block',
  'begin_world_branch(uuid,text,uuid,uuid)': 'block',
  'can_view(uuid,uuid)': 'block',
  'complete_chapter(uuid,uuid,uuid)': 'block',
  'confirm_world_branch(uuid,text,uuid)': 'block',
  // 06 BUG-02 (0072): holder count for the author, own retained chapters for the reader; browser session only.
  'count_chapter_holders(uuid)': 'block',
  'list_retained_chapters(uuid,uuid)': 'block',
  'create_chapter_atomic(uuid,uuid,text,uuid)': 'block',
  'create_purchase_order(uuid[],uuid)': 'block',
  'current_user_can_write()': 'block',
  'ensure_world_tree(uuid)': 'block',
  'get_chapter_access_state(uuid,uuid)': 'block',
  'get_world_branch_diff(uuid)': 'block',
  'get_world_branch_eligibility(uuid)': 'block',
  'get_world_tree_metric_baseline()': 'block',
  'get_world_tree(uuid,boolean)': 'block',
  'get_write_access(uuid)': 'block',
  'list_chapter_access(uuid)': 'block',
  'mark_branch_notice_read(uuid)': 'block',
  'mcp_authorize_call()': 'guard',
  'mcp_connect(uuid,text,text,text[])': 'keep',
  'mcp_disconnect(uuid)': 'keep',
  'mcp_grant_is_live()': 'guard',
  // 14-01 (0041): bearer-only proposal RPCs; live grant + propose_draft scope + write access + owner inside.
  // 14-13 (0044): the two edit RPCs take (base_hash, edits jsonb); the old (uuid,uuid,text) signatures are dropped.
  'mcp_propose_chapter_draft(uuid,uuid,text,jsonb)': 'guard',
  'mcp_propose_kb_create(uuid,text,text,text)': 'guard',
  'mcp_propose_kb_edit(uuid,uuid,text,jsonb)': 'guard',
  'mcp_read_owned_chapter_content(uuid)': 'guard',
  // 14 BUG-04 (0045): whoami pen name; live grant + client_id claim inside, own row only.
  'mcp_whoami()': 'guard',
  'open_chapter_reading(uuid,uuid,uuid)': 'block',
  'pay_purchase_order(uuid)': 'block',
  'read_chapter_content(uuid)': 'block',
  'reject_mcp_proposal(uuid)': 'block',
  'revert_mcp_proposal(uuid,boolean,text)': 'block',
  'save_chapter_reading(uuid,uuid,uuid,bigint,numeric,bigint,integer)': 'block',
  'save_world_timeline(uuid,jsonb,jsonb)': 'block',
  'soft_delete_kb_node(uuid,uuid)': 'block',
  'soft_delete_world_branch(uuid)': 'block',
  'toggle_work_bookmarks(uuid)': 'block',
  'toggle_work_likes(uuid)': 'block',
  // 0076 (A-08): public like counts per work; work_likes rows are owner-only.
  'get_work_like_counts(uuid[])': 'block',
  'toggle_work_subscriptions(uuid)': 'block',
  // 0084·0085: 많이 쓰는 태그와 첫 화 미리보기. 브라우저 전용.
  'list_popular_public_tags(integer)': 'block',
  'get_first_chapter_preview(uuid)': 'block',
  // 0051..0058 (phases 21/24/26/27/28): browser-only reader, author and search RPCs. MCP tools use none of
  // them, so like 0039 every one is 'block', public reads included (anon keeps them).
  'add_search_featured_term(text)': 'block',
  'chapter_dropoff(uuid)': 'block',
  'delete_search_featured_term(text)': 'block',
  'get_public_author_profile(uuid)': 'block',
  'get_public_author_stats(uuid)': 'block',
  // 0062 (Phase 23): public pen names for ranking cards.
  'ranking_public_pen_names(uuid[])': 'block',
  'get_search_counts(text)': 'block',
  'is_verified_account()': 'block',
  'list_my_author_subscriptions()': 'block',
  'list_popular_search_terms(integer)': 'block',
  'list_public_author_works(uuid,text,text,integer,integer)': 'block',
  'list_public_works_by_tag(text,integer,integer)': 'block',
  'list_search_term_moderation(integer)': 'block',
  'move_search_featured_term(text,text)': 'block',
  'replace_work_tags(uuid,text[])': 'block',
  'save_search_featured_slots(integer)': 'block',
  'search_public_authors(text,integer)': 'block',
  'search_public_tags(text,integer)': 'block',
  'search_public_works(text,integer,integer)': 'block',
  // 0061 (phase 22): reader library hide/undo for the caller's own reading_progress row.
  'set_reading_progress_hidden(uuid,boolean)': 'block',
  'set_search_term_hidden(text,boolean)': 'block',
  'toggle_author_subscriptions(uuid)': 'block',
  'work_chapter_metrics(uuid)': 'block',
  'work_reading_metrics(uuid)': 'block',
  // 0050 (BUG-02): public-read policy helper used by chapters_public_read; same exposure as the other visibility helpers.
  'world_work_base_visible(uuid)': 'keep',
  'world_work_public_meta_visible(uuid)': 'keep',
  'world_work_reader_visible(uuid)': 'keep',
  // 0059 (29-01): browser-only comment RPCs. handle_new_user() left the list: 0059 revokes its EXECUTE
  // (trigger only, migration-oauth-boundary 'private').
  'create_comment(uuid,uuid,text,uuid)': 'block',
  'delete_comment(uuid)': 'block',
  'edit_comment(uuid,text)': 'block',
  'get_chapter_comments(uuid,uuid,text,integer,uuid,integer)': 'block',
  'get_comment_replies(uuid,integer,uuid)': 'block',
  'toggle_comment_like(uuid)': 'block',
  // 0060 (29-02): browser-only comment report / notice RPCs. The admin comment RPCs are service_role only.
  'acknowledge_comment_notice(uuid)': 'block',
  'get_my_comment_restriction()': 'block',
  'list_my_comment_notices()': 'block',
  'report_comment(uuid,text)': 'block',
  // 0082 (A-16): owner-only delete, trash and restore, browser session only.
  'delete_chapter(uuid)': 'block',
  'delete_work(uuid)': 'block',
  'list_trash()': 'block',
  'restore_chapter(uuid)': 'block',
  'restore_work(uuid)': 'block',
  'work_delete_summary(uuid)': 'block',
  // 0064 (30-01): owner-only bookmark count for the author dashboard (browser session only).
  'author_work_bookmark_count(uuid)': 'block',
  // 0065 (31-01): owner-only settlement breakdown (CONTENT_SALE ledger -> chapters / KST days), browser session only.
  // regprocedure spelling of author_settlement_breakdown(timestamptz,timestamptz,uuid).
  'author_settlement_breakdown(timestamp with time zone,timestamp with time zone,uuid)': 'block',
};
const RAISING_BLOCKED_RPCS = Object.entries(EXPOSED_DEFINER_RPCS)
  .filter(([sig, kind]) => kind === 'block' && sig !== 'current_user_can_write()')
  .map(([sig]) => sig);
const GUARD_MESSAGE = 'browser session required';
const DECISION_RPCS = Object.keys(EXPOSED_DEFINER_RPCS).filter((sig) => /^(accept|reject|revert)_mcp_/.test(sig));
const PROPOSE_RPCS = [
  'mcp_propose_chapter_draft(uuid,uuid,text,jsonb)',
  'mcp_propose_kb_edit(uuid,uuid,text,jsonb)',
  'mcp_propose_kb_create(uuid,text,text,text)',
] as const;

/** `name(uuid,text)` -> `public.name($1::uuid, null::text)` with random uuids for uuid params. */
function callSql(sig: string): string {
  const [, name, list] = sig.match(/^(\w+)\((.*)\)$/)!;
  const args = list ? list.split(',').map((type) => (type === 'uuid' ? `'${randomUUID()}'::uuid` : `null::${type}`)) : [];
  return `select * from public.${name}(${args.join(', ')})`;
}

type Fixture = {
  wA: string; wA2: string; wAdel: string; wB: string;
  cDraft: string; cPaid: string; cFree: string; cBlind: string; cDeleted: string; cInDeletedWork: string;
  cB: string; kA: string; kAcct: string; kB: string; pA: string;
};

describe.skipIf(!ready)('MCP D-17 read boundary on disposable Supabase (0039)', () => {
  let sql: ReturnType<typeof postgres>;
  let writerA: Writer;
  let writerB: Writer;
  let aTok: IssuedToken;
  let bTok: IssuedToken;
  let aBrowser: string;
  const clientIds: string[] = [];
  const f = {} as Fixture;
  const query = (text: string, params: unknown[] = []) =>
    sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);

  async function rest(method: string, path: string, bearer: string, body?: unknown) {
    const response = await fetch(`${apiUrl}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: anonKey!, Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json', Prefer: 'return=representation',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, json: response.ok && text ? JSON.parse(text) as unknown : null };
  }
  const ids = (rows: unknown[] | null) => (rows ?? []).map((row) => (row as { id: string }).id);
  const readChapter = (bearer: string, chapterId: string) =>
    rest('POST', 'rpc/mcp_read_owned_chapter_content', bearer, { p_chapter_id: chapterId });

  /** Runs `fn` as PostgREST would for `claims` (role authenticated), then rolls back. */
  async function asClaims<T>(claims: Record<string, unknown>, fn: () => Promise<T>): Promise<T> {
    await query('begin');
    try {
      await query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await query("select set_config('request.jwt.claim.sub', $1, true)", [String(claims.sub)]);
      await query('set local role authenticated');
      return await fn();
    } finally {
      await query('rollback');
    }
  }
  /** Row count visible to the current role, or 'denied' on a privilege error. */
  async function visibleCount(table: string): Promise<number | 'denied'> {
    await query('savepoint probe');
    try {
      const rows = await query(`select count(*)::int as n from public.${table}`);
      await query('release savepoint probe');
      return rows[0].n as number;
    } catch (error) {
      await query('rollback to savepoint probe');
      if ((error as { code?: string }).code === '42501') return 'denied';
      throw error;
    }
  }

  beforeAll(async () => {
    assertDisposableRef();
    process.env.MCP_PUBLIC_ORIGIN ??= 'http://localhost:3000';
    sql = postgres(dbUrl!, { max: 1, prepare: false });
    writerA = await createWriter();
    writerB = await createWriter();
    aTok = await issueMcpToken(writerA, { clientName: 'mcp-test-read-A' });
    bTok = await issueMcpToken(writerB, { clientName: 'mcp-test-read-B' });
    clientIds.push(aTok.clientId, bTok.clientId);
    const session = (await writerA.browser.auth.getSession()).data.session;
    if (!session) throw new Error('Expected a live browser session for writer A');
    aBrowser = session.access_token;
    if (decodeClaims(aBrowser).client_id || !aTok.claims.client_id) throw new Error('token kinds mismatch');

    Object.assign(f, Object.fromEntries([
      'wA', 'wA2', 'wAdel', 'wB', 'cDraft', 'cPaid', 'cFree', 'cBlind', 'cDeleted', 'cInDeletedWork',
      'cB', 'kA', 'kAcct', 'kB', 'pA',
    ].map((key) => [key, randomUUID()])));
    // Fixtures are inserted directly (superuser connection) so RLS does not shape them.
    await query(`insert into public.works (id, owner_id, title, deleted_at) values
      ($1, $5, 'mcp read A', null), ($2, $5, 'mcp read A2', null),
      ($3, $5, 'mcp read A deleted', now()), ($4, $6, 'mcp read B', null)`,
    [f.wA, f.wA2, f.wAdel, f.wB, writerA.id, writerB.id]);
    await query(`insert into public.chapters
      (id, work_id, title, content, order_index, is_published, price_tier, published_at,
       admin_blinded, admin_blind_reason, admin_blinded_at, deleted_at) values
      ($1, $7, 'draft', 'body-draft', 1, false, null, null, false, null, null, null),
      ($2, $7, 'paid', 'body-paid', 2, true, 30, now(), false, null, null, null),
      ($3, $7, 'free', 'body-free', 3, true, null, now(), false, null, null, null),
      ($4, $7, 'blind', 'body-blind', 4, true, null, now(), true, 'test blind', now(), null),
      ($5, $7, 'deleted', 'body-deleted', 5, false, null, null, false, null, null, now()),
      ($6, $8, 'in deleted work', 'body-in-deleted-work', 1, false, null, null, false, null, null, null),
      ($9, $10, 'B public', 'body-B', 1, true, null, now(), false, null, null, null)`,
    [f.cDraft, f.cPaid, f.cFree, f.cBlind, f.cDeleted, f.cInDeletedWork, f.wA, f.wAdel, f.cB, f.wB]);
    await query(`insert into public.kb_nodes (id, owner_id, work_id, scope, parent_id, node_type, category, is_locked, name) values
      ($1, $4, $5, 'work', null, 'folder', '인물', false, 'A people'),
      ($2, $4, null, 'account_template', null, 'folder', 'custom', false, 'A shared'),
      ($3, $6, $7, 'work', null, 'folder', '인물', false, 'B people')`,
    [f.kA, f.kAcct, f.kB, writerA.id, f.wA, writerB.id, f.wB]);
    await query(`insert into public.work_ai_instructions (work_id, instruction) values ($1, 'A rule'), ($2, 'B rule')`,
      [f.wA, f.wB]);
    await query('insert into public.work_likes (work_id, user_id) values ($1, $2)', [f.wB, writerB.id]);
    await query(`insert into public.mcp_proposals
        (id, owner_id, work_id, kind, chapter_id, content, content_hash, base_content, base_hash,
         source_client_id, source_client_name, source_host)
      values ($1, $2, $3, 'chapter_draft', $4, 'proposal-A', encode(sha256(convert_to('proposal-A', 'UTF8')), 'hex'),
              'body-draft', encode(sha256(convert_to('body-draft', 'UTF8')), 'hex'), $5, $6, 'claude.ai')`,
    [f.pA, writerA.id, f.wA, f.cDraft, aTok.clientId, aTok.clientName]);
  }, 180_000);

  afterAll(async () => {
    try {
      if (sql) {
        const owners = [writerA?.id, writerB?.id].filter(Boolean);
        // Include any work owned by the test writers (e.g. an OAuth insert that slipped through).
        const owned = owners.length
          ? await query('select id from public.works where owner_id = any($1::uuid[])', [owners])
          : [];
        const works = [...new Set([f.wA, f.wA2, f.wAdel, f.wB, ...owned.map((row) => row.id as string)])].filter(Boolean);
        await query('delete from public.mcp_proposals where owner_id = any($1::uuid[]) or work_id = any($2::uuid[])', [owners, works]);
        await query('delete from public.work_likes where work_id = any($1::uuid[]) or user_id = any($2::uuid[])', [works, owners]);
        await query('delete from public.work_ai_instructions where work_id = any($1::uuid[])', [works]);
        await query('delete from public.chapters where work_id = any($1::uuid[])', [works]);
        await query('delete from public.kb_nodes where owner_id = any($1::uuid[])', [owners]);
        await query('delete from public.works where id = any($1::uuid[])', [works]);
        await sql.end();
      }
    } finally {
      await cleanupMcpOAuth(clientIds, [writerA, writerB].filter(Boolean));
    }
  }, 180_000);

  describe('catalog', () => {
    it('classifies every permanent public table (55) into blocked or owner-read', async () => {
      const tables = await query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relpersistence = 'p' order by 1`);
      expect(tables.map((row) => row.relname as string).sort()).toEqual(EXPECTED_PUBLIC_TABLES);
      expect(BLOCKED_TABLES).toHaveLength(55);
      expect(BLOCKED_TABLES).toContain('mcp_proposals');
      for (const table of SENSITIVE_0038) expect(BLOCKED_TABLES).toContain(table);

      const policies = await query(`select tablename, policyname, permissive, cmd, roles::text as roles, qual, with_check
        from pg_policies where schemaname = 'public'
          and (policyname = 'oauth_browser_only' or policyname like 'mcp_oauth_%')`);
      for (const table of BLOCKED_TABLES) {
        const policy = policies.find((p) => p.tablename === table && p.policyname === 'oauth_browser_only');
        expect(policy, table).toMatchObject({ permissive: 'RESTRICTIVE', cmd: 'ALL', roles: '{authenticated}' });
        expect(String(policy!.qual), table).toMatch(/client_id[\s\S]*IS NULL/);
        expect(String(policy!.with_check), table).toMatch(/client_id[\s\S]*IS NULL/);
        expect(policies.some((p) => p.tablename === table && String(p.policyname).startsWith('mcp_oauth_')), table).toBe(false);
      }
      for (const table of READ_TABLES) {
        const mine = policies.filter((p) => p.tablename === table);
        expect(mine.some((p) => p.policyname === 'oauth_browser_only'), table).toBe(false);
        const select = mine.find((p) => p.policyname === 'mcp_oauth_owner_select');
        expect(select, table).toMatchObject({ permissive: 'RESTRICTIVE', cmd: 'SELECT', roles: '{authenticated}' });
        expect(String(select!.qual), table).toContain('mcp_grant_is_live()');
        expect(String(select!.qual), table).toContain('auth.uid()');
        expect(String(select!.qual), table).toMatch(/client_id[\s\S]*IS NULL/);
        for (const [name, cmd] of [['mcp_oauth_no_insert', 'INSERT'], ['mcp_oauth_no_update', 'UPDATE'], ['mcp_oauth_no_delete', 'DELETE']]) {
          const policy = mine.find((p) => p.policyname === name);
          expect(policy, `${table}.${name}`).toMatchObject({ permissive: 'RESTRICTIVE', cmd, roles: '{authenticated}' });
          expect(`${policy!.qual ?? ''} ${policy!.with_check ?? ''}`, `${table}.${name}`).toMatch(/client_id[\s\S]*IS NULL/);
          expect(`${policy!.qual ?? ''} ${policy!.with_check ?? ''}`, `${table}.${name}`).not.toContain('mcp_grant_is_live');
        }
      }
    });

    it('locks down the grant helper and the owner chapter RPC', async () => {
      const rows = await query(`select p.proname, p.prosecdef, p.provolatile, coalesce(p.proconfig, array[]::text[]) as config,
          p.prosrc, p.proacl::text as acl,
          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          has_function_privilege('service_role', p.oid, 'execute') as service_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('mcp_grant_is_live', 'mcp_read_owned_chapter_content')`);
      expect(rows).toHaveLength(2);
      for (const fn of rows) {
        expect(fn.prosecdef, fn.proname).toBe(true);
        expect(fn.provolatile, fn.proname).toBe('s');
        expect(fn.config, fn.proname).toContain('search_path=""');
        expect(fn.anon_exec, fn.proname).toBe(false);
        expect(fn.auth_exec, fn.proname).toBe(true);
        expect(fn.service_exec, fn.proname).toBe(false);
        // No PUBLIC (empty grantee) entry in the ACL.
        expect(String(fn.acl), fn.proname).not.toMatch(/[{,]=X/);
      }
      const rpc = rows.find((fn) => fn.proname === 'mcp_read_owned_chapter_content')!;
      expect(rpc.prosrc).not.toContain('can_view');
      expect(rpc.prosrc).toContain('mcp_grant_is_live()');
      expect(rpc.prosrc).toContain('owner_id');
      expect(rpc.prosrc).toMatch(/c\.deleted_at is null/);
      expect(rpc.prosrc).toMatch(/w\.deleted_at is null/);
    });

    it('locks down the three propose RPCs (14-01) and their private helpers', async () => {
      const rows = await query(`select p.oid::regprocedure::text as sig, p.prosecdef, coalesce(p.proconfig, array[]::text[]) as config,
          p.prosrc, p.proacl::text as acl,
          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          has_function_privilege('service_role', p.oid, 'execute') as service_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'mcp_propos%'`);
      const bySig = new Map(rows.map((row) => [String(row.sig).replace(/^public\./, ''), row]));
      for (const sig of PROPOSE_RPCS) {
        const fn = bySig.get(sig);
        expect(fn, sig).toBeDefined();
        expect(fn!.prosecdef, sig).toBe(true);
        expect(fn!.config, sig).toContain('search_path=""');
        expect(fn!.anon_exec, sig).toBe(false);
        expect(fn!.auth_exec, sig).toBe(true);
        expect(fn!.service_exec, sig).toBe(false);
        expect(String(fn!.acl), sig).not.toMatch(/[{,]=X/);
        expect(String(fn!.prosrc), sig).toContain('public.mcp_proposal_caller()');
        expect(String(fn!.prosrc), sig).toContain('mcp_not_found');
        expect(String(fn!.prosrc), sig).toContain('mcp_proposal_check_cap');
      }
      // 14-13 (0044): old full-content signatures are gone; the patch RPCs lock the original row,
      // compare the raw hash first and apply edits through the private patch helper.
      for (const old of ['mcp_propose_chapter_draft(uuid,uuid,text)', 'mcp_propose_kb_edit(uuid,uuid,text)']) {
        expect(bySig.has(old), old).toBe(false);
      }
      for (const sig of PROPOSE_RPCS.filter((s) => s.endsWith(',jsonb)'))) {
        const body = String(bySig.get(sig)!.prosrc);
        expect(body, sig).toMatch(/for update of/);
        expect(body, sig).toContain('mcp_patch_stale');
        expect(body, sig).toContain('public.mcp_patch_apply(');
        expect(body.indexOf('mcp_patch_stale'), sig).toBeLessThan(body.indexOf('public.mcp_patch_apply('));
      }
      const patchHelpers = await query(`select p.oid::regprocedure::text as sig, p.prosecdef, coalesce(p.proconfig, array[]::text[]) as config,
          p.proacl::text as acl,
          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          has_function_privilege('service_role', p.oid, 'execute') as service_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'mcp_patch%'`);
      expect(patchHelpers.length).toBeGreaterThanOrEqual(1);
      for (const fn of patchHelpers) {
        expect(fn.prosecdef, String(fn.sig)).toBe(false);
        expect(fn.config, String(fn.sig)).toContain('search_path=""');
        expect([fn.anon_exec, fn.auth_exec, fn.service_exec], String(fn.sig)).toEqual([false, false, false]);
        expect(String(fn.acl), String(fn.sig)).not.toMatch(/[{,]=X/);
      }
      const caller = bySig.get('mcp_proposal_caller()');
      expect(caller).toBeDefined();
      expect(caller!.prosecdef).toBe(false);
      // 0042 replaced the body (active writer check); hardening and ACL must be unchanged.
      expect(caller!.config).toContain('search_path=""');
      for (const needle of ['mcp_grant_is_live()', "'propose_draft'", 'user_can_write', 'revoked_at is null',
        'pg_advisory_xact_lock', "status = 'expired'", "pr.role = 'writer'", 'active writer required']) {
        expect(String(caller!.prosrc), needle).toContain(needle);
      }
      // Helpers are callable only from the definer bodies (owner postgres).
      for (const [sig, fn] of bySig) {
        if ((PROPOSE_RPCS as readonly string[]).includes(sig)) continue;
        expect([fn.anon_exec, fn.auth_exec, fn.service_exec], sig).toEqual([false, false, false]);
      }
      // 14-10 (0043): several pending drafts per chapter; identical text is deduped per (chapter, content_hash).
      const index = await query(
        "select indexdef from pg_indexes where schemaname = 'public' and indexname = 'mcp_proposals_pending_draft_dedupe'");
      expect(String(index[0]?.indexdef)).toMatch(/UNIQUE INDEX[\s\S]*\(chapter_id, content_hash\)[\s\S]*chapter_draft[\s\S]*pending/);
      const oldIndex = await query(
        "select 1 from pg_indexes where schemaname = 'public' and indexname = 'mcp_proposals_one_pending_draft'");
      expect(oldIndex).toHaveLength(0);
    });

    it('locks down the five decision RPCs (14-04) and their private helpers', async () => {
      expect(DECISION_RPCS).toHaveLength(5);
      const rows = await query(`select p.oid::regprocedure::text as sig, p.prosecdef, coalesce(p.proconfig, array[]::text[]) as config,
          p.prosrc, p.proacl::text as acl,
          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          has_function_privilege('service_role', p.oid, 'execute') as service_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and (p.proname ~ '^(accept|reject|revert)_mcp_' or p.proname like 'mcp_decision_%')`);
      const bySig = new Map(rows.map((row) => [String(row.sig).replace(/^public\./, ''), row]));
      for (const sig of DECISION_RPCS) {
        const fn = bySig.get(sig);
        expect(fn, sig).toBeDefined();
        expect(fn!.prosecdef, sig).toBe(true);
        expect([fn!.anon_exec, fn!.auth_exec, fn!.service_exec], sig).toEqual([false, true, false]);
        expect(String(fn!.acl), sig).not.toMatch(/[{,]=X/);
        expect((fn!.config as string[]).some((c) => /^search_path=/.test(c)), sig).toBe(true);
        // Fixed path: '' or 'public, pg_temp' (kb guard triggers), never the caller-controlled "$user".
        expect((fn!.config as string[]).join(' '), sig).not.toContain('$user');
        expect(String(fn!.prosrc), sig).toContain('public.mcp_decision_caller(');
        expect(String(fn!.prosrc), sig).toContain('owner_id = v_user_id');
      }
      const helpers = [...bySig.keys()].filter((sig) => sig.startsWith('mcp_decision_'));
      expect(helpers.length).toBeGreaterThanOrEqual(4);
      for (const sig of helpers) {
        const fn = bySig.get(sig)!;
        expect(fn.prosecdef, sig).toBe(false);
        expect(fn.config, sig).toContain('search_path=""');
        expect([fn.anon_exec, fn.auth_exec, fn.service_exec], sig).toEqual([false, false, false]);
      }
    });

    it('propose RPCs refuse browser claims and reach input checks only for live OAuth claims', async () => {
      const run = (claims: Record<string, unknown>) => asClaims(claims, async () => {
        const result: Record<string, string> = {};
        for (const sig of PROPOSE_RPCS) {
          await query('savepoint rpc');
          try {
            await query(callSql(sig));
            await query('release savepoint rpc');
            result[sig] = 'ok';
          } catch (error) {
            await query('rollback to savepoint rpc');
            result[sig] = String((error as { message?: string }).message);
          }
        }
        return result;
      });
      const browser = await run({ ...decodeClaims(aBrowser), role: 'authenticated' });
      for (const sig of PROPOSE_RPCS) expect(browser[sig], sig).toBe('live MCP grant required');
      // Null content and random ids: a live bearer passes the grant checks and fails on input.
      const oauth = await run({ ...aTok.claims, role: 'authenticated' });
      // 14-13 (0044): the patch RPCs check the (random, unowned) target before the hash or edits.
      expect(oauth).toEqual({
        'mcp_propose_chapter_draft(uuid,uuid,text,jsonb)': 'mcp_not_found',
        'mcp_propose_kb_edit(uuid,uuid,text,jsonb)': 'mcp_not_found',
        'mcp_propose_kb_create(uuid,text,text,text)': 'mcp_invalid_content',
      });
    });
  });

  describe('blocked tables', () => {
    it('OAuth claims see 0 rows (or are denied) on all 45 blocked tables while browser claims see own rows', async () => {
      const oauthClaims = { ...aTok.claims, role: 'authenticated' };
      const browserClaims = { ...decodeClaims(aBrowser), role: 'authenticated' };
      const oauthCounts = await asClaims(oauthClaims, async () => {
        const counts: Record<string, number | 'denied'> = {};
        for (const table of BLOCKED_TABLES) counts[table] = await visibleCount(table);
        return counts;
      });
      for (const table of BLOCKED_TABLES) {
        expect([0, 'denied'], `${table}: ${oauthCounts[table]}`).toContain(oauthCounts[table]);
      }
      const browserCounts = await asClaims(browserClaims, async () => ({
        profiles: await visibleCount('profiles'),
        mcp_connections: await visibleCount('mcp_connections'),
        mcp_proposals: await visibleCount('mcp_proposals'),
      }));
      expect(browserCounts.profiles).toBeGreaterThan(0);
      expect(browserCounts.mcp_connections).toBeGreaterThan(0);
      expect(browserCounts.mcp_proposals).toBe(1);
    });

    it('mcp_proposals: OAuth REST SELECT/INSERT/UPDATE/DELETE and browser DML are refused; browsers read own rows', async () => {
      const snapshot = () => query(
        'select id, status, content, source_client_name from public.mcp_proposals where owner_id = $1 order by id', [writerA.id]);
      const before = await snapshot();
      expect(before).toHaveLength(1);
      const row = {
        owner_id: writerA.id, work_id: f.wA, kind: 'kb_create', proposed_category: '인물', proposed_name: 'rest insert',
        content: 'x', content_hash: 'a'.repeat(64), source_client_id: aTok.clientId, source_client_name: 'Forged', source_host: 'evil',
      };
      const read = await restRows('mcp_proposals', 'select=id', aTok.accessToken);
      expect([200, 401, 403]).toContain(read.status);
      if (read.status === 200) expect(read.rows).toEqual([]);
      for (const [label, bearer] of [['oauth', aTok.accessToken], ['browser', aBrowser]] as const) {
        const insert = await rest('POST', 'mcp_proposals', bearer, row);
        expect([401, 403], `${label} insert`).toContain(insert.status);
        for (const [method, body] of [['PATCH', { status: 'accepted' }], ['DELETE', undefined]] as const) {
          const result = await rest(method, `mcp_proposals?id=eq.${f.pA}`, bearer, body);
          expect([401, 403], `${label} ${method}`).toContain(result.status);
        }
      }
      expect(await snapshot()).toEqual(before);
      // Browser owner read works; another writer's browser sees nothing.
      expect(ids((await restRows('mcp_proposals', 'select=id', aBrowser)).rows)).toEqual([f.pA]);
      const bSession = (await writerB.browser.auth.getSession()).data.session;
      if (!bSession) throw new Error('Expected a live browser session for writer B');
      expect((await restRows('mcp_proposals', 'select=id', bSession.access_token)).rows).toEqual([]);
    });

    it('OAuth REST reads and writes on blocked tables are refused; the browser path still works', async () => {
      for (const table of BLOCKED_TABLES) {
        const result = await restRows(table, 'select=*', aTok.accessToken);
        expect([200, 401, 403], `${table}: ${result.status}`).toContain(result.status);
        if (result.status === 200) expect(result.rows, table).toEqual([]);
      }
      expect((await restRows('profiles', `id=eq.${writerA.id}&select=id`, aBrowser)).rows).toHaveLength(1);
      // 0076 (A-08): writer B's like on wB is invisible to writer A; only the count is public.
      expect((await restRows('work_likes', `work_id=eq.${f.wB}&select=user_id`, aBrowser)).rows).toEqual([]);
      expect(await rest('POST', 'rpc/get_work_like_counts', aBrowser, { p_work_ids: [f.wB] }))
        .toEqual({ status: 200, json: [{ work_id: f.wB, like_count: 1 }] });

      const like = await rest('POST', 'work_likes', aTok.accessToken, { work_id: f.wB, user_id: writerA.id });
      expect([401, 403]).toContain(like.status);
      const before = await query('select pen_name from public.profiles where id = $1', [writerA.id]);
      const patch = await rest('PATCH', `profiles?id=eq.${writerA.id}`, aTok.accessToken, { pen_name: 'oauthchanged' });
      expect([200, 401, 403]).toContain(patch.status);
      if (patch.status === 200) expect(patch.json).toEqual([]);
      expect(await query('select pen_name from public.profiles where id = $1', [writerA.id])).toEqual(before);
      expect(await query('select 1 from public.work_likes where work_id = $1 and user_id = $2', [f.wB, writerA.id])).toHaveLength(0);

      // Browser regression: the same writer's browser session can still like and unlike, through the
      // RPC the app uses. 0079 (A-20) removed the direct table writes.
      expect((await rest('POST', 'work_likes', aBrowser, { work_id: f.wB, user_id: writerA.id })).status).toBe(403);
      expect(await rest('POST', 'rpc/toggle_work_likes', aBrowser, { p_work_id: f.wB })).toEqual({ status: 200, json: true });
      expect(await rest('POST', 'rpc/toggle_work_likes', aBrowser, { p_work_id: f.wB })).toEqual({ status: 200, json: false });
    });
  });

  describe('four read tables', () => {
    it('live OAuth reads only its own works, chapters, kb_nodes and work instructions', async () => {
      const works = await restRows('works', 'select=id,owner_id', aTok.accessToken);
      expect(works.status).toBe(200);
      expect(ids(works.rows)).toEqual(expect.arrayContaining([f.wA, f.wA2]));
      expect(ids(works.rows)).not.toContain(f.wB);
      expect((works.rows ?? []).every((row) => (row as { owner_id: string }).owner_id === writerA.id)).toBe(true);

      const chapters = await restRows('chapters', `work_id=eq.${f.wA}&select=id`, aTok.accessToken);
      expect(chapters.status).toBe(200);
      expect(ids(chapters.rows)).toEqual(expect.arrayContaining([f.cDraft, f.cPaid, f.cFree, f.cBlind]));

      const kb = await restRows('kb_nodes', 'select=id,owner_id', aTok.accessToken);
      expect(kb.status).toBe(200);
      expect(ids(kb.rows)).toEqual(expect.arrayContaining([f.kA, f.kAcct]));
      expect(ids(kb.rows)).not.toContain(f.kB);
      expect((kb.rows ?? []).every((row) => (row as { owner_id: string }).owner_id === writerA.id)).toBe(true);

      const instructions = await restRows('work_ai_instructions', 'select=work_id', aTok.accessToken);
      expect(instructions.status).toBe(200);
      expect((instructions.rows ?? []).map((row) => (row as { work_id: string }).work_id)).toEqual([f.wA]);

      // Column grant is unchanged: the body is not readable over REST.
      expect([401, 403]).toContain((await restRows('chapters', `id=eq.${f.cDraft}&select=content`, aTok.accessToken)).status);
    });

    it("hides other writers' public works and chapters from OAuth even though browsers and anon see them", async () => {
      const browserChapter = await restRows('chapters', `id=eq.${f.cB}&select=id`, aBrowser);
      expect(ids(browserChapter.rows)).toEqual([f.cB]); // precondition: B's chapter is public
      const anonChapter = await restRows('chapters', `id=eq.${f.cB}&select=id`, anonKey!);
      expect(ids(anonChapter.rows)).toEqual([f.cB]);
      expect(ids((await restRows('works', `id=eq.${f.wB}&select=id`, aBrowser)).rows)).toEqual([f.wB]);

      for (const [table, q] of [
        ['works', `id=eq.${f.wB}&select=id`],
        ['chapters', `id=eq.${f.cB}&select=id`],
        ['chapters', `work_id=eq.${f.wB}&select=id`],
        ['kb_nodes', `id=eq.${f.kB}&select=id`],
        ['work_ai_instructions', `work_id=eq.${f.wB}&select=work_id`],
      ] as const) {
        const result = await restRows(table, q, aTok.accessToken);
        expect(result.status, `${table}?${q}`).toBe(200);
        expect(result.rows, `${table}?${q}`).toEqual([]);
      }
      // And the reverse direction: B's OAuth token cannot see A's rows.
      for (const [table, q] of [
        ['works', `id=eq.${f.wA}&select=id`],
        ['chapters', `id=eq.${f.cFree}&select=id`],
        ['kb_nodes', `owner_id=eq.${writerA.id}&select=id`],
        ['work_ai_instructions', `work_id=eq.${f.wA}&select=work_id`],
      ] as const) {
        expect((await restRows(table, q, bTok.accessToken)).rows, `${table}?${q}`).toEqual([]);
      }
    });

    it('refuses OAuth INSERT, UPDATE and DELETE on all four tables and leaves rows unchanged', async () => {
      const snapshot = async () => ({
        works: await query('select id, title from public.works where owner_id = $1 order by id', [writerA.id]),
        chapters: await query('select id, title from public.chapters where work_id = any($1::uuid[]) order by id', [[f.wA, f.wA2]]),
        kb: await query('select id, name, deleted_at from public.kb_nodes where owner_id = $1 order by id', [writerA.id]),
        instructions: await query('select work_id, instruction from public.work_ai_instructions where work_id = any($1::uuid[]) order by work_id', [[f.wA, f.wA2]]),
      });
      const before = await snapshot();
      const denied = (status: number, json: unknown) => {
        expect([401, 403, 404, 405, 200, 204]).toContain(status);
        if (status === 200) expect(json).toEqual([]);
      };
      const writes: Array<[string, string, unknown?]> = [
        ['POST', 'works', { owner_id: writerA.id, title: 'oauth insert' }],
        ['PATCH', `works?id=eq.${f.wA}`, { title: 'oauth update' }],
        ['DELETE', `works?id=eq.${f.wA2}`],
        // chapters: return only granted columns, so a 403 can only come from the write itself.
        ['POST', 'chapters?select=id', { work_id: f.wA2, title: 'oauth insert', content: 'x', order_index: 1 }],
        ['PATCH', `chapters?id=eq.${f.cDraft}&select=id`, { title: 'oauth update' }],
        ['DELETE', `chapters?id=eq.${f.cDraft}&select=id`],
        ['POST', 'kb_nodes', { owner_id: writerA.id, work_id: f.wA2, scope: 'work', node_type: 'folder', category: '장소', name: 'oauth insert' }],
        ['PATCH', `kb_nodes?id=eq.${f.kA}`, { name: 'oauth update' }],
        ['DELETE', `kb_nodes?id=eq.${f.kAcct}`],
        ['POST', 'work_ai_instructions', { work_id: f.wA2, instruction: 'oauth insert' }],
        ['PATCH', `work_ai_instructions?work_id=eq.${f.wA}`, { instruction: 'oauth update' }],
        ['DELETE', `work_ai_instructions?work_id=eq.${f.wA}`],
      ];
      for (const [method, path, body] of writes) {
        const result = await rest(method, path, aTok.accessToken, body);
        expect(result.status, `${method} ${path}`).not.toBe(201);
        denied(result.status, result.json);
      }
      expect(await snapshot()).toEqual(before);

      // SQL level: inserts violate the restrictive policy; updates/deletes match no rows.
      await asClaims({ ...aTok.claims, role: 'authenticated' }, async () => {
        await query('savepoint ins');
        await expect(query("insert into public.work_ai_instructions (work_id, instruction) values ($1, 'x')", [f.wA2]))
          .rejects.toMatchObject({ code: '42501' });
        await query('rollback to savepoint ins');
        expect(await query("update public.kb_nodes set name = 'x' where id = $1 returning id", [f.kA])).toHaveLength(0);
        expect(await query('delete from public.work_ai_instructions where work_id = $1 returning work_id', [f.wA])).toHaveLength(0);
        expect(await query('select id from public.works where id = $1', [f.wA])).toHaveLength(1);
      });
    });

    it('browser session keeps owner reads and writes on the four tables', async () => {
      expect(ids((await restRows('works', `id=eq.${f.wA}&select=id`, aBrowser)).rows)).toEqual([f.wA]);
      expect(ids((await restRows('chapters', `id=eq.${f.cDraft}&select=id`, aBrowser)).rows)).toEqual([f.cDraft]);
      expect(ids((await restRows('kb_nodes', `id=eq.${f.kAcct}&select=id`, aBrowser)).rows)).toEqual([f.kAcct]);
      expect((await restRows('work_ai_instructions', `work_id=eq.${f.wA}&select=work_id`, aBrowser)).rows).toHaveLength(1);

      // Representation limited to granted columns (content has no column SELECT grant).
      const rename = await rest('PATCH', `chapters?id=eq.${f.cDraft}&select=id`, aBrowser, { title: 'draft renamed' });
      expect(rename.status).toBe(200);
      expect(rename.json).toHaveLength(1);
      const insert = await rest('POST', 'work_ai_instructions', aBrowser, { work_id: f.wA2, instruction: 'browser rule' });
      expect(insert.status).toBe(201);
      const remove = await rest('DELETE', `work_ai_instructions?work_id=eq.${f.wA2}`, aBrowser);
      expect(remove.status).toBe(200);
      expect(remove.json).toHaveLength(1);
      const node = await rest('PATCH', `kb_nodes?id=eq.${f.kA}`, aBrowser, { name: 'A people renamed' });
      expect(node.status).toBe(200);
      expect(node.json).toHaveLength(1);
      await query("update public.chapters set title = 'draft' where id = $1", [f.cDraft]);
      await query("update public.kb_nodes set name = 'A people' where id = $1", [f.kA]);
    });
  });

  describe('grant liveness', () => {
    it('stops the same unexpired token right after mcp_disconnect, revokeGrant, or with no grant row', async () => {
      const disconnected = await issueMcpToken(writerA, { clientName: 'mcp-test-read-A-disc' });
      const revoked = await issueMcpToken(writerA, { clientName: 'mcp-test-read-A-revoke' });
      const noGrant = await issueMcpToken(writerA, { clientName: 'mcp-test-read-A-none', connect: false });
      clientIds.push(disconnected.clientId, revoked.clientId, noGrant.clientId);
      for (const token of [disconnected, revoked]) {
        expect(ids((await restRows('works', `id=eq.${f.wA}&select=id`, token.accessToken)).rows)).toEqual([f.wA]);
        expect((await readChapter(token.accessToken, f.cDraft)).json).toBe('body-draft');
      }

      expect((await writerA.browser.rpc('mcp_disconnect', { p_client_id: disconnected.clientId })).error).toBeNull();
      expect((await writerA.browser.auth.oauth.revokeGrant({ clientId: revoked.clientId })).error).toBeNull();

      for (const token of [disconnected, revoked, noGrant]) {
        expect(token.claims.exp * 1000).toBeGreaterThan(Date.now());
        for (const [table, q] of [
          ['works', `id=eq.${f.wA}&select=id`],
          ['chapters', `work_id=eq.${f.wA}&select=id`],
          ['kb_nodes', `owner_id=eq.${writerA.id}&select=id`],
          ['work_ai_instructions', `work_id=eq.${f.wA}&select=work_id`],
        ] as const) {
          const result = await restRows(table, q, token.accessToken);
          expect([200, 401, 403], `${table}: ${result.status}`).toContain(result.status);
          if (result.status === 200) expect(result.rows, `${table}?${q}`).toEqual([]);
        }
        const body = await readChapter(token.accessToken, f.cDraft);
        expect(body.status).not.toBe(200);
        expect(body.json).toBeNull();
      }
      // The original live token is unaffected.
      expect(ids((await restRows('works', `id=eq.${f.wA}&select=id`, aTok.accessToken)).rows)).toEqual([f.wA]);
    }, 180_000);
  });

  describe('SECURITY DEFINER RPC bypass (13-01b)', () => {
    const readContent = (bearer: string, chapterId: string) =>
      rest('POST', 'rpc/read_chapter_content', bearer, { p_chapter_id: chapterId });

    it('classifies every exposed public SECURITY DEFINER RPC and guards each blocked one', async () => {
      const rows = await query(`select p.oid::regprocedure::text as sig, p.prosrc, l.lanname
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
        where n.nspname = 'public' and p.prosecdef
          and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
          and (has_function_privilege('anon', p.oid, 'execute')
            or has_function_privilege('authenticated', p.oid, 'execute')
            or coalesce(p.proacl::text, '') ~ '[{,]=X')`);
      const exposed = rows.map((row) => String(row.sig).replace(/^public\./, '')).sort();
      // Unclassified (or newly exposed) definer RPCs fail here.
      expect(exposed).toEqual(Object.keys(EXPOSED_DEFINER_RPCS).sort());

      const src = (sig: string) => String(rows.find((row) => String(row.sig).replace(/^public\./, '') === sig)!.prosrc);
      for (const sig of RAISING_BLOCKED_RPCS) expect(src(sig), sig).toContain('public.mcp_reject_oauth_caller()');
      expect(src('current_user_can_write()')).toMatch(/client_id[\s\S]*is null/);
      for (const sig of ['mcp_connect(uuid,text,text,text[])', 'mcp_disconnect(uuid)']) {
        expect(src(sig), sig).toMatch(/client_id'\) is not null[\s\S]*42501/);
      }
      expect(src('mcp_authorize_call()')).toContain('oauth_consents');
      expect(src('mcp_read_owned_chapter_content(uuid)')).toContain('mcp_grant_is_live()');
      // plpgsql guards run first: nothing but declarations precede them.
      for (const sig of RAISING_BLOCKED_RPCS) {
        const row = rows.find((r) => String(r.sig).replace(/^public\./, '') === sig)!;
        if (row.lanname !== 'plpgsql') continue;
        const lines = String(row.prosrc).split('\n');
        const first = lines.findIndex((line) => /\bbegin\b/i.test(line));
        expect(lines[first]?.trim().toLowerCase(), sig).toBe('begin');
        expect(lines[first + 1]?.trim(), sig).toMatch(/^perform public\.mcp_reject_oauth_caller\(\);/);
      }

      const helper = await query(`select p.prosecdef, has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          has_function_privilege('service_role', p.oid, 'execute') as service_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'mcp_reject_oauth_caller'`);
      expect(helper).toEqual([{ prosecdef: false, anon_exec: false, auth_exec: false, service_exec: false }]);
    });

    it('rejects every blocked RPC for OAuth claims before it reads or writes, and not for browser claims', async () => {
      const oauthClaims = { ...aTok.claims, role: 'authenticated' };
      const browserClaims = { ...decodeClaims(aBrowser), role: 'authenticated' };
      const outcome = async (sig: string) => {
        await query('savepoint rpc');
        try {
          await query(callSql(sig));
          await query('release savepoint rpc');
          return { code: 'ok', message: '' };
        } catch (error) {
          await query('rollback to savepoint rpc');
          const { code, message } = error as { code?: string; message?: string };
          return { code: code ?? 'unknown', message: message ?? '' };
        }
      };
      const oauth = await asClaims(oauthClaims, async () => {
        const result: Record<string, { code: string; message: string }> = {};
        for (const sig of RAISING_BLOCKED_RPCS) result[sig] = await outcome(sig);
        result.canWrite = { code: String((await query('select public.current_user_can_write() as v'))[0].v), message: '' };
        return result;
      });
      for (const sig of RAISING_BLOCKED_RPCS) {
        expect(oauth[sig], sig).toEqual({ code: '42501', message: GUARD_MESSAGE });
      }
      expect(oauth.canWrite.code).toBe('false');

      const browser = await asClaims(browserClaims, async () => {
        const result: Record<string, { code: string; message: string }> = {};
        for (const sig of RAISING_BLOCKED_RPCS) result[sig] = await outcome(sig);
        result.canWrite = { code: String((await query('select public.current_user_can_write() as v'))[0].v), message: '' };
        return result;
      });
      for (const sig of RAISING_BLOCKED_RPCS) expect(browser[sig].message, sig).not.toBe(GUARD_MESSAGE);
      expect(browser.canWrite.code).toBe('true');
    }, 120_000);

    it('OAuth cannot read public or own chapter bodies through read_chapter_content; browser and anon still can', async () => {
      for (const chapter of [f.cB, f.cFree, f.cDraft, randomUUID()]) {
        const result = await readContent(aTok.accessToken, chapter);
        expect(result.status, chapter).toBe(403);
        expect(result.json).toBeNull();
      }
      expect((await readContent(bTok.accessToken, f.cB)).status).toBe(403);

      // Browser: another writer's public free chapter, own draft (owner branch), and paid is withheld.
      expect(await readContent(aBrowser, f.cB)).toEqual({ status: 200, json: 'body-B' });
      expect(await readContent(aBrowser, f.cDraft)).toEqual({ status: 200, json: 'body-draft' });
      // Anonymous reader: public free chapter only.
      expect(await readContent(anonKey!, f.cB)).toEqual({ status: 200, json: 'body-B' });
      expect(await readContent(anonKey!, f.cFree)).toEqual({ status: 200, json: 'body-free' });
      for (const chapter of [f.cPaid, f.cDraft, f.cBlind]) {
        const result = await readContent(anonKey!, chapter);
        expect(result.status, chapter).toBe(200);
        expect(result.json, chapter).toBeNull();
      }
    });

    it('OAuth cannot reach access, toggle or payment RPCs over REST; browser and anon keep them', async () => {
      for (const [fn, body] of [
        ['get_chapter_access_state', { p_work_id: f.wB, p_chapter_id: f.cB }],
        ['list_chapter_access', { p_work_id: f.wB }],
        ['can_view', { p_work_id: f.wB, p_chapter_id: f.cB }],
        ['toggle_work_likes', { p_work_id: f.wB }],
        ['create_purchase_order', { p_chapter_ids: [f.cPaid], p_idempotency_key: randomUUID() }],
        ['pay_purchase_order', { p_order_id: randomUUID() }],
        ['get_write_access', { p_user_id: writerA.id }],
        ['get_world_tree', { p_work_id: f.wA }],
      ] as const) {
        const result = await rest('POST', `rpc/${fn}`, aTok.accessToken, body);
        expect(result.status, fn).toBe(403);
      }
      expect(await query('select 1 from public.work_likes where work_id = $1 and user_id = $2', [f.wB, writerA.id])).toHaveLength(0);
      expect(await query('select 1 from public.orders where user_id = $1', [writerA.id])).toHaveLength(0);
      const canWrite = await rest('POST', 'rpc/current_user_can_write', aTok.accessToken, {});
      expect(canWrite).toEqual({ status: 200, json: false });

      // Browser and anon regressions on the same RPCs.
      expect(await rest('POST', 'rpc/current_user_can_write', aBrowser, {})).toEqual({ status: 200, json: true });
      const state = await rest('POST', 'rpc/get_chapter_access_state', aBrowser, { p_work_id: f.wB, p_chapter_id: f.cB });
      expect(state.status).toBe(200);
      expect(state.json).toMatchObject({ state: 'readable' });
      const anonList = await rest('POST', 'rpc/list_chapter_access', anonKey!, { p_work_id: f.wB });
      expect(anonList.status).toBe(200);
      expect(anonList.json).toEqual([expect.objectContaining({ chapter_id: f.cB, allowed: true })]);
      expect(await rest('POST', 'rpc/can_view', anonKey!, { p_work_id: f.wB, p_chapter_id: f.cB }))
        .toEqual({ status: 200, json: true });
      const liked = await rest('POST', 'rpc/toggle_work_likes', aBrowser, { p_work_id: f.wB });
      expect(liked).toEqual({ status: 200, json: true });
      expect(await rest('POST', 'rpc/toggle_work_likes', aBrowser, { p_work_id: f.wB })).toEqual({ status: 200, json: false });
      // Browser purchase path still reaches its own input validation (invalid_items -> 400),
      // without creating an order.
      const order = await rest('POST', 'rpc/create_purchase_order', aBrowser, { p_chapter_ids: [], p_idempotency_key: randomUUID() });
      expect(order.status).toBe(400);
      expect(await query('select 1 from public.orders where user_id = $1', [writerA.id])).toHaveLength(0);
    });
  });

  describe('mcp_read_owned_chapter_content', () => {
    it('returns the owner body for draft, paid, free and blinded chapters', async () => {
      for (const [chapter, body] of [
        [f.cDraft, 'body-draft'], [f.cPaid, 'body-paid'], [f.cFree, 'body-free'], [f.cBlind, 'body-blind'],
      ] as const) {
        const result = await readChapter(aTok.accessToken, chapter);
        expect(result.status, body).toBe(200);
        expect(result.json, body).toBe(body);
      }
    });

    it("returns null for another writer's public chapter, deleted chapters, deleted works and unknown ids", async () => {
      for (const chapter of [f.cB, f.cDeleted, f.cInDeletedWork, randomUUID()]) {
        const result = await readChapter(aTok.accessToken, chapter);
        expect(result.status).toBe(200);
        expect(result.json).toBeNull();
      }
      const cross = await readChapter(bTok.accessToken, f.cDraft);
      expect(cross.status).toBe(200);
      expect(cross.json).toBeNull();
    });

    it('refuses browser sessions and anonymous callers', async () => {
      const browser = await readChapter(aBrowser, f.cDraft);
      expect([401, 403]).toContain(browser.status);
      expect(browser.json).toBeNull();
      const anon = await readChapter(anonKey!, f.cDraft);
      expect([401, 403, 404]).toContain(anon.status);
      expect(anon.json).toBeNull();
    });
  });
});
