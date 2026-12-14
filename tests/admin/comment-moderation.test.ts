import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('next/navigation', () => ({ notFound: vi.fn(), unstable_rethrow: vi.fn() }));

import type { AdminAuthDeps } from '../../lib/admin/auth';
import * as commentQueries from '../../lib/admin/comment-queries';
import { getCommentReportDetail, listCommentReportGroups } from '../../lib/admin/comment-queries';
import * as commentActions from '../../lib/admin/comment-actions';
import { moderateCommentReports } from '../../lib/admin/comment-actions';
import { COMMENT_MODERATION_ACTIONS } from '../../lib/admin/comment-types';

/*
 * 29-05 (CMT-05): admin comment-report reads. Mocked Supabase; the real RPC contract is
 * covered by tests/comments/moderation.database.test.ts (29-02).
 */

const adminId = '10000000-0000-4000-8000-000000000003';
const authorId = '10000000-0000-4000-8000-000000000001';
const reporterId = '10000000-0000-4000-8000-0000000000ee';
const workId = '20000000-0000-4000-8000-000000000001';
const chapterId = '30000000-0000-4000-8000-000000000001';
const commentId = '31000000-0000-4000-8000-000000000001';
const parentId = '31000000-0000-4000-8000-000000000002';
const reportA = '40000000-0000-4000-8000-00000000000a';
const reportB = '40000000-0000-4000-8000-00000000000b';
const actionId = '50000000-0000-4000-8000-000000000009';

type RpcResult = { data: unknown; error: { message: string; code?: string } | null };

function world(
  opts: { admin?: boolean; authDown?: boolean; rpc?: (fn: string, args: unknown) => RpcResult | Promise<RpcResult> } = {}
) {
  const isAdmin = opts.admin ?? true;
  const rpc = vi.fn(async (fn: string, args: unknown) => (opts.rpc ? opts.rpc(fn, args) : { data: null, error: null }));
  const from = vi.fn((table: string) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      is: () => builder,
      maybeSingle: async () => {
        if (opts.authDown) return { data: null, error: { message: 'down' } };
        if (table === 'profiles') return { data: { id: adminId, role: 'reader', deleted_at: null }, error: null };
        return { data: isAdmin ? { id: 'membership' } : null, error: null };
      },
    };
    return builder;
  });
  const client = { from, rpc } as unknown as SupabaseClient;
  const deps: AdminAuthDeps = {
    getSessionClient: async () =>
      ({ auth: { getUser: async () => ({ data: { user: { id: adminId } }, error: null }) } }) as unknown as SupabaseClient,
    getAdminClient: () => client,
  };
  return { deps, rpc };
}

const ok = (data: unknown): RpcResult => ({ data, error: null });
const fail = (message: string, code?: string): RpcResult => ({ data: null, error: { message, code } });

function groupRow(i: number, over: Record<string, unknown> = {}) {
  return {
    comment_id: commentId, work_id: workId, chapter_id: chapterId, work_title: `작품 ${i}`, chapter_title: '1화',
    chapter_order_index: 3, is_reply: false, comment_state: 'visible', body_excerpt: '본문 요약',
    author_id: authorId, author_name: '독자1', author_role: 'reader', report_count: 2,
    categories: ['스포일러', '욕설·비하·혐오'], statuses: ['open'], oldest_reported_at: '2026-12-01T00:00:00+00:00',
    anchor_report_id: reportA, total_groups: 30,
    // Columns the DTO must never carry, even if a later migration adds them.
    reporter_id: reporterId, reporter_nickname: '신고자닉', idempotency_key: 'k',
    ...over,
  };
}

function detailJson(over: Record<string, unknown> = {}) {
  return {
    comment: {
      id: commentId, work_id: workId, chapter_id: chapterId, work_title: '작품', chapter_title: '1화',
      chapter_order_index: 3, body: '답글 본문', state: 'visible', is_reply: true,
      created_at: '2026-12-01T00:00:00+00:00', edited_at: null, author_id: authorId, author_name: '독자1',
      author_role: 'reader', reporter_id: reporterId,
    },
    parent: { id: parentId, body: '원 댓글', state: 'deleted', author_name: '작가A', created_at: '2026-11-30T00:00:00+00:00' },
    reason_counts: [
      { reason_category: '스포일러', count: 2, open_count: 1, reporter_ids: [reporterId] },
      { reason_category: '기타', count: 1, open_count: 1 },
    ],
    report_count: 3, open_report_count: 2, first_reported_at: '2026-12-01T01:00:00+00:00',
    reviewed_report_ids: [reportA, reportB], target_version: 'v-1',
    author_history: { warnings: 1, comment_suspensions: 2, account_suspensions: 0 },
    author_current: { account_kind: 'none', account_until: null, comment_kind: 'comment_suspension', comment_until: '2026-12-20T00:00:00+00:00' },
    actions: [{
      id: actionId, action_type: 'user_comment_suspend', command: { actor: adminId }, reason: '내부', public_reason: '공개',
      ends_at: '2026-12-20T00:00:00+00:00', created_at: '2026-12-13T00:00:00+00:00',
    }],
    reporters: [{ id: reporterId, nickname: '신고자닉' }],
    ...over,
  };
}

describe('comment-report reads authorize before any RPC', () => {
  const calls: [string, (deps: AdminAuthDeps) => Promise<unknown>][] = [
    ['listCommentReportGroups', (d) => listCommentReportGroups({}, d)],
    ['getCommentReportDetail', (d) => getCommentReportDetail(reportA, d)],
  ];

  it('covers every exported function', () => {
    const exported = Object.entries(commentQueries)
      .filter(([, value]) => typeof value === 'function').map(([name]) => name).sort();
    expect(exported).toEqual(calls.map(([name]) => name).sort());
  });

  it.each(calls)('%s returns not_found for non-admins without any RPC', async (_name, call) => {
    const { deps, rpc } = world({ admin: false });
    expect(await call(deps)).toEqual({ ok: false, error: 'not_found' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(calls)('%s fails closed when authorization is unavailable', async (_name, call) => {
    const { deps, rpc } = world({ authDown: true });
    expect(await call(deps)).toEqual({ ok: false, error: 'unavailable' });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('listCommentReportGroups', () => {
  it('defaults to open, page 1, passes the session admin and asks for one extra group', async () => {
    const { deps, rpc } = world({ rpc: () => ok([groupRow(1)]) });
    const result = await listCommentReportGroups(undefined, deps);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('list_comment_report_groups', {
      p_actor_id: adminId, p_status: 'open', p_limit: 26, p_offset: 0,
    });
    expect(result).toEqual({
      ok: true,
      data: {
        items: [{
          commentId, workId, chapterId, workTitle: '작품 1', chapterTitle: '1화', chapterOrderIndex: 3,
          isReply: false, commentState: 'visible', bodyExcerpt: '본문 요약', authorId, authorName: '독자1',
          authorRole: 'reader', reportCount: 2, categories: ['스포일러', '욕설·비하·혐오'],
          status: 'open', statuses: ['open'], oldestReportedAt: '2026-12-01T00:00:00+00:00', anchorReportId: reportA,
        }],
        page: 1, pageSize: 25, totalCount: 30, hasNext: false,
      },
    });
  });

  it('never carries reporter identity', async () => {
    const { deps } = world({ rpc: () => ok([groupRow(1)]) });
    const text = JSON.stringify(await listCommentReportGroups({}, deps));
    expect(text).not.toContain(reporterId);
    expect(text).not.toContain('신고자닉');
    expect(text).not.toMatch(/reporter/i);
  });

  it('pages by 25 and reports a next page from the 26th row', async () => {
    const list = Array.from({ length: 26 }, (_, i) => groupRow(i));
    const { deps, rpc } = world({ rpc: () => ok(list) });
    const result = await listCommentReportGroups({ status: 'resolved', page: '3' }, deps);
    expect(rpc).toHaveBeenCalledWith('list_comment_report_groups', {
      p_actor_id: adminId, p_status: 'resolved', p_limit: 26, p_offset: 50,
    });
    if (!result.ok) throw new Error('expected ok');
    expect(result.data.items).toHaveLength(25);
    expect(result.data.hasNext).toBe(true);
    expect(result.data.items[0].statuses).toEqual(['resolved']);
  });

  it('uses the DB status set for "all", ordered open > resolved > dismissed', async () => {
    const { deps, rpc } = world({ rpc: () => ok([groupRow(1, { statuses: ['dismissed', 'open', 'bogus'] })]) });
    const result = await listCommentReportGroups({ status: 'all' }, deps);
    expect(rpc).toHaveBeenCalledWith('list_comment_report_groups', expect.objectContaining({ p_status: 'all' }));
    if (!result.ok) throw new Error('expected ok');
    expect(result.data.items[0].statuses).toEqual(['open', 'dismissed']);
    expect(result.data.items[0].status).toBe('open');
  });

  it('returns an empty page (totalCount 0) when nothing matches', async () => {
    const { deps } = world({ rpc: () => ok([]) });
    expect(await listCommentReportGroups({ status: 'open', page: 2 }, deps)).toEqual({
      ok: true, data: { items: [], page: 2, pageSize: 25, totalCount: 0, hasNext: false },
    });
  });

  it('normalizes unknown enum values instead of passing them through', async () => {
    const { deps } = world({ rpc: () => ok([groupRow(1, { comment_state: 'purged', author_role: 'admin', is_reply: 'yes' })]) });
    const result = await listCommentReportGroups({}, deps);
    if (!result.ok) throw new Error('expected ok');
    expect(result.data.items[0]).toMatchObject({ commentState: 'hidden', authorRole: 'reader', isReply: false });
  });

  it.each([
    [{ status: 'deleted' }],
    [{ page: 0 }],
    [{ page: '1e9' }],
    [{ page: 'x' }],
  ])('rejects invalid input %j before the RPC', async (input) => {
    const { deps, rpc } = world();
    expect(await listCommentReportGroups(input as never, deps)).toEqual({ ok: false, error: 'validation_failed' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps DB failures to safe codes without leaking messages', async () => {
    expect(await listCommentReportGroups({}, world({ rpc: () => fail('actor_not_admin') }).deps))
      .toEqual({ ok: false, error: 'not_found' });
    expect(await listCommentReportGroups({}, world({ rpc: () => fail('invalid_page') }).deps))
      .toEqual({ ok: false, error: 'validation_failed' });
    const down = await listCommentReportGroups({}, world({ rpc: () => fail('connection secret details') }).deps);
    expect(down).toEqual({ ok: false, error: 'unavailable' });
    const thrown = await listCommentReportGroups({}, world({ rpc: () => { throw new Error('boom'); } }).deps);
    expect(thrown).toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('getCommentReportDetail', () => {
  it('passes the session admin and the anchor, and maps a whitelisted DTO', async () => {
    const { deps, rpc } = world({ rpc: () => ok(detailJson()) });
    const result = await getCommentReportDetail(reportA, deps);
    expect(rpc).toHaveBeenCalledWith('get_comment_report_detail', { p_actor_id: adminId, p_anchor_report_id: reportA });
    expect(result).toEqual({
      ok: true,
      data: {
        comment: {
          id: commentId, workId, chapterId, workTitle: '작품', chapterTitle: '1화', chapterOrderIndex: 3,
          body: '답글 본문', state: 'visible', isReply: true, createdAt: '2026-12-01T00:00:00+00:00', editedAt: null,
          authorId, authorName: '독자1', authorRole: 'reader',
        },
        parent: { id: parentId, body: '원 댓글', state: 'deleted', authorName: '작가A', createdAt: '2026-11-30T00:00:00+00:00' },
        reasonCounts: [
          { reasonCategory: '스포일러', count: 2, openCount: 1 },
          { reasonCategory: '기타', count: 1, openCount: 1 },
        ],
        reportCount: 3, openReportCount: 2, firstReportedAt: '2026-12-01T01:00:00+00:00',
        reviewedReportIds: [reportA, reportB], targetVersion: 'v-1', actionable: true,
        authorHistory: { warnings: 1, commentSuspensions: 2, accountSuspensions: 0 },
        authorCurrent: {
          accountKind: 'none', accountUntil: null,
          commentKind: 'comment_suspension', commentUntil: '2026-12-20T00:00:00+00:00',
        },
        actions: [{
          id: actionId, actionType: 'user_comment_suspend', reason: '내부', publicReason: '공개',
          endsAt: '2026-12-20T00:00:00+00:00', createdAt: '2026-12-13T00:00:00+00:00',
        }],
      },
    });
  });

  it('never carries reporter identity anywhere in the DTO', async () => {
    const { deps } = world({ rpc: () => ok(detailJson()) });
    const text = JSON.stringify(await getCommentReportDetail(reportA, deps));
    expect(text).not.toContain(reporterId);
    expect(text).not.toContain('신고자닉');
    expect(text).not.toMatch(/reporter/i);
  });

  it('marks a group with no open reports as not actionable (already handled = stale)', async () => {
    const { deps } = world({ rpc: () => ok(detailJson({ reviewed_report_ids: [], open_report_count: 0, parent: null })) });
    const result = await getCommentReportDetail(reportA, deps);
    if (!result.ok) throw new Error('expected ok');
    expect(result.data.actionable).toBe(false);
    expect(result.data.reviewedReportIds).toEqual([]);
    expect(result.data.parent).toBeNull();
  });

  it('returns not_found for a missing anchor and validation_failed for a non-uuid', async () => {
    expect(await getCommentReportDetail(reportA, world({ rpc: () => ok(null) }).deps)).toEqual({ ok: false, error: 'not_found' });
    const { deps, rpc } = world();
    expect(await getCommentReportDetail('not-a-uuid', deps)).toEqual({ ok: false, error: 'validation_failed' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps DB failures to safe codes', async () => {
    expect(await getCommentReportDetail(reportA, world({ rpc: () => fail('actor_not_admin') }).deps))
      .toEqual({ ok: false, error: 'not_found' });
    expect(await getCommentReportDetail(reportA, world({ rpc: () => fail('secret') }).deps))
      .toEqual({ ok: false, error: 'unavailable' });
  });
});

/* ---------------- 05-02: moderation command ---------------- */

const key = '70000000-0000-4000-8000-000000000001';
const forgedActor = '10000000-0000-4000-8000-0000000000ff';

function rpcResult(over: Record<string, unknown> = {}) {
  return {
    action_id: actionId, action_type: 'comment_hide', command: 'hide', comment_id: commentId,
    report_ids: [reportA, reportB], status: 'resolved', ends_at: null, ...over,
  };
}

const base = {
  idempotencyKey: key, commentId, reportIds: [reportA, reportB], targetVersion: 'v-1',
  reason: '  내부 사유 ', publicReason: ' 공개 사유 ',
};

describe('moderateCommentReports', () => {
  it('is the only exported function and authorizes before any RPC', async () => {
    const exported = Object.entries(commentActions)
      .filter(([, value]) => typeof value === 'function').map(([name]) => name);
    expect(exported).toEqual(['moderateCommentReports']);
    for (const opts of [{ admin: false }, { authDown: true }]) {
      const { deps, rpc } = world(opts);
      const result = await moderateCommentReports({ ...base, action: 'hide' }, deps);
      expect(result).toEqual({ ok: false, error: opts.admin === false ? 'not_found' : 'unavailable' });
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it('sends the session admin as actor, trims reasons and ignores forged actor/endsAt fields', async () => {
    const { deps, rpc } = world({ rpc: () => ok(rpcResult()) });
    const forged = {
      ...base, action: 'hide', actorId: forgedActor, p_actor_id: forgedActor, actor: forgedActor,
      endsAt: '2099-01-01T00:00:00Z', ends_at: '2099-01-01T00:00:00Z',
    };
    const result = await moderateCommentReports(forged as never, deps);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('moderate_comment_reports', {
      p_actor_id: adminId, p_idempotency_key: key, p_comment_id: commentId, p_report_ids: [reportA, reportB],
      p_expected_version: 'v-1', p_action: 'hide', p_reason: '내부 사유', p_public_reason: '공개 사유',
      p_duration_days: null,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(forgedActor);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('2099');
    expect(result).toEqual({
      ok: true,
      data: { actionId, actionType: 'comment_hide', commentId, reportIds: [reportA, reportB], status: 'resolved', endsAt: null },
    });
  });

  it.each([
    ['comment_suspend', 1], ['comment_suspend', 7], ['comment_suspend', 30],
    ['account_suspend', 7], ['account_suspend', 30],
  ] as const)('%s for %i days passes only the preset and returns the DB end time', async (action, days) => {
    const dbEnd = '2026-12-21T03:04:05.123+00:00';
    const { deps, rpc } = world({ rpc: () => ok(rpcResult({ action_type: 'x', command: action, ends_at: dbEnd })) });
    const result = await moderateCommentReports({ ...base, action, durationDays: days }, deps);
    expect(rpc).toHaveBeenCalledWith('moderate_comment_reports', expect.objectContaining({ p_action: action, p_duration_days: days }));
    if (!result.ok) throw new Error('expected ok');
    expect(result.data.endsAt).toBe(dbEnd);
  });

  it('accepts a preset given as a form string', async () => {
    const { deps, rpc } = world({ rpc: () => ok(rpcResult()) });
    await moderateCommentReports({ ...base, action: 'comment_suspend', durationDays: '7' as never }, deps);
    expect(rpc).toHaveBeenCalledWith('moderate_comment_reports', expect.objectContaining({ p_duration_days: 7 }));
  });

  it.each(['warn', 'comment_permanent_suspend', 'account_permanent_suspend', 'hide'] as const)(
    '%s takes no duration', async (action) => {
      const { deps, rpc } = world({ rpc: () => ok(rpcResult()) });
      expect((await moderateCommentReports({ ...base, action }, deps)).ok).toBe(true);
      expect(rpc).toHaveBeenCalledWith('moderate_comment_reports', expect.objectContaining({ p_action: action, p_duration_days: null }));
    }
  );

  it.each([
    ['comment_suspend', undefined], ['comment_suspend', 3], ['comment_suspend', 0], ['comment_suspend', 1.5],
    ['account_suspend', 1], ['account_suspend', 14], ['account_suspend', null],
    ['warn', 7], ['hide', 1], ['comment_permanent_suspend', 30], ['account_permanent_suspend', 7], ['dismiss', 7],
  ] as const)('%s with duration %s is rejected before the RPC', async (action, days) => {
    const { deps, rpc } = world();
    const result = await moderateCommentReports({ ...base, action, durationDays: days as never }, deps);
    expect(result).toMatchObject({ ok: false, error: 'validation_failed', fieldErrors: { durationDays: expect.any(String) } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(['ban', 'resolve', 'blind', 'suspend', '', null])('rejects unknown action %s', async (action) => {
    const { deps, rpc } = world();
    expect(await moderateCommentReports({ ...base, action: action as never }, deps))
      .toMatchObject({ ok: false, error: 'validation_failed' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(COMMENT_MODERATION_ACTIONS.filter((a) => a !== 'dismiss'))(
    '%s requires both trimmed reasons', async (action) => {
      const durationDays = action === 'comment_suspend' ? 1 : action === 'account_suspend' ? 7 : undefined;
      for (const reasons of [
        { reason: '   ', publicReason: '공개' },
        { reason: '내부', publicReason: '' },
        { reason: undefined, publicReason: undefined },
      ]) {
        const { deps, rpc } = world();
        const result = await moderateCommentReports({ ...base, ...reasons, action, durationDays }, deps);
        expect(result).toMatchObject({ ok: false, error: 'reason_required' });
        expect(rpc).not.toHaveBeenCalled();
      }
    }
  );

  it('enforces trimmed length limits (2000 internal, 500 public)', async () => {
    const okCase = world({ rpc: () => ok(rpcResult()) });
    const edge = await moderateCommentReports(
      { ...base, action: 'warn', reason: ` ${'가'.repeat(2000)} `, publicReason: ` ${'나'.repeat(500)} ` }, okCase.deps);
    expect(edge.ok).toBe(true);
    for (const over of [{ reason: '가'.repeat(2001) }, { publicReason: '나'.repeat(501) }]) {
      const { deps, rpc } = world();
      expect(await moderateCommentReports({ ...base, action: 'warn', ...over }, deps))
        .toMatchObject({ ok: false, error: 'validation_failed' });
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it('counts reason length in code points like DB char_length (emoji = 1)', async () => {
    const okCase = world({ rpc: () => ok(rpcResult()) });
    const edge = await moderateCommentReports(
      { ...base, action: 'warn', reason: '😀'.repeat(2000), publicReason: '😀'.repeat(500) }, okCase.deps);
    expect(edge.ok).toBe(true);
    const { deps, rpc } = world();
    expect(await moderateCommentReports({ ...base, action: 'warn', reason: '사유', publicReason: '😀'.repeat(501) }, deps))
      .toMatchObject({ ok: false, error: 'validation_failed' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('dismiss takes an optional memo and never sends a public reason', async () => {
    const { deps, rpc } = world({ rpc: () => ok(rpcResult({ action_type: 'comment_report_dismiss', status: 'dismissed' })) });
    const result = await moderateCommentReports({ ...base, action: 'dismiss', reason: '  ', publicReason: '무시됨' }, deps);
    expect(rpc).toHaveBeenCalledWith('moderate_comment_reports', expect.objectContaining({
      p_action: 'dismiss', p_reason: null, p_public_reason: null, p_duration_days: null,
    }));
    expect(result).toMatchObject({ ok: true, data: { status: 'dismissed' } });
    const memo = world({ rpc: () => ok(rpcResult({ status: 'dismissed' })) });
    await moderateCommentReports({ ...base, action: 'dismiss', reason: ' 메모 ' }, memo.deps);
    expect(memo.rpc).toHaveBeenCalledWith('moderate_comment_reports', expect.objectContaining({ p_reason: '메모' }));
  });

  it.each([
    [{ idempotencyKey: 'nope' }],
    [{ commentId: 'nope' }],
    [{ reportIds: [] }],
    [{ reportIds: [reportA, reportA] }],
    [{ reportIds: ['x'] }],
    [{ targetVersion: '' }],
  ])('rejects malformed command %j', async (over) => {
    const { deps, rpc } = world();
    expect(await moderateCommentReports({ ...base, action: 'hide', ...over } as never, deps))
      .toMatchObject({ ok: false, error: 'validation_failed' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['stale_target', undefined, 'stale_target'],
    ['idempotency_conflict', undefined, 'conflict'],
    ['actor_not_admin', undefined, 'not_found'],
    ['target_not_found', undefined, 'not_found'],
    ['profile_not_found', undefined, 'not_found'],
    ['self_sanction_forbidden', undefined, 'self_sanction_forbidden'],
    ['reason_required', undefined, 'reason_required'],
    ['reason_too_long', undefined, 'validation_failed'],
    ['report_target_mismatch', undefined, 'validation_failed'],
    ['invalid_report_ids', undefined, 'validation_failed'],
    ['invalid_duration', undefined, 'validation_failed'],
    ['invalid_action', undefined, 'validation_failed'],
    ['invalid_arguments', undefined, 'validation_failed'],
    ['duplicate key value', '23505', 'conflict'],
    ['deadlock detected', '40P01', 'conflict'],
    ['could not serialize', '40001', 'conflict'],
    ['password=secret host=db', 'XX000', 'unavailable'],
  ])('maps DB error %s (%s) to %s without leaking the message', async (message, code, expected) => {
    const { deps } = world({ rpc: () => fail(message, code) });
    const result = await moderateCommentReports({ ...base, action: 'hide' }, deps);
    expect(result).toEqual({ ok: false, error: expected });
  });

  it('treats a thrown client or a malformed result as unavailable', async () => {
    const thrown = world({ rpc: () => { throw new Error('network'); } });
    expect(await moderateCommentReports({ ...base, action: 'hide' }, thrown.deps)).toEqual({ ok: false, error: 'unavailable' });
    for (const data of [null, 'action-id', { action_id: 5 }, { action_id: actionId, status: 'pending' }]) {
      const { deps } = world({ rpc: () => ok(data) });
      expect(await moderateCommentReports({ ...base, action: 'hide' }, deps)).toEqual({ ok: false, error: 'unavailable' });
    }
  });

  it('a retry with the same key replays the same command and gets the same result', async () => {
    const { deps, rpc } = world({ rpc: () => ok(rpcResult()) });
    const first = await moderateCommentReports({ ...base, action: 'hide' }, deps);
    const second = await moderateCommentReports({ ...base, action: 'hide' }, deps);
    expect(second).toEqual(first);
    expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
  });
});

describe('Phase 7 sanction history understands 0060 comment values', () => {
  it('keeps comment_suspension / comment_permanent_suspension entries instead of dropping them', async () => {
    const { getUserSanctionHistory } = await import('../../lib/admin/queries');
    const entry = (kind: string, ends: string | null) => ({
      id: `80000000-0000-4000-8000-00000000000${kind.length % 10}`, seq: '1', kind, public_reason: '공개',
      internal_note: '내부', ends_at: ends, created_at: '2026-12-13T00:00:00+00:00', actor_id: adminId,
      admin_action_id: actionId, metadata: null, total_events: 2,
    });
    const { deps } = world({ rpc: () => ok([entry('comment_suspension', '2026-12-20T00:00:00+00:00'), entry('comment_permanent_suspension', null)]) });
    const result = await getUserSanctionHistory({ userId: authorId }, deps);
    if (!result.ok) throw new Error('expected ok');
    expect(result.data.items.map((i) => [i.kind, i.endsAt])).toEqual([
      ['comment_suspension', '2026-12-20T00:00:00+00:00'],
      ['comment_permanent_suspension', null],
    ]);
  });
});
