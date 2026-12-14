import 'server-only';
import { z } from 'zod';
import { withAdminAction, type AdminAuthDeps } from '@/lib/admin/auth';
import { ADMIN_PAGE_SIZE } from '@/lib/admin/queries';
import {
  REPORT_QUEUE_FILTERS,
  REPORT_STATUSES,
  type AdminErrorCode,
  type AdminPage,
  type AdminResult,
  type ReportStatus,
} from '@/lib/admin/types';
import type {
  AccountSanctionState,
  AdminCommentActionRecord,
  CommentAuthorRole,
  CommentReportDetail,
  CommentReportGroupSummary,
  CommentReportParent,
  CommentSanctionState,
  CommentState,
} from '@/lib/admin/comment-types';

/**
 * Admin comment-report reads (CMT-05, D-09, D-10).
 *
 * Same order as lib/admin/queries.ts: fresh authorization (withAdminAction) -> input
 * validation -> one service_role-only RPC from 0060_comment_moderation.sql. The session
 * administrator is passed as p_actor_id so the database re-checks membership too (T-29-14).
 * Every field is copied explicitly into the DTO; reporter columns never reach the client
 * (T-29-15). Existing work/chapter queue functions are untouched.
 */

const MAX_PAGE = 10_000;

type Row = Record<string, unknown>;
type Failure = { ok: false; error: AdminErrorCode };

const str = (value: unknown): string => (typeof value === 'string' ? value : String(value ?? ''));
const strOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (value: unknown): number | null =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
const time = (value: unknown): string => (value instanceof Date ? value.toISOString() : str(value));
const timeOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : time(value));
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as Row[]) : [];
const obj = (value: unknown): Row | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : null;
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(str) : []);

/** Unknown states render as hidden: never present an unrecognized row as normally visible. */
function commentState(value: unknown): CommentState {
  return value === 'visible' || value === 'deleted' ? value : 'hidden';
}

function authorRole(value: unknown): CommentAuthorRole {
  return value === 'writer' ? 'writer' : 'reader';
}

function accountState(value: unknown): AccountSanctionState {
  return value === 'suspension' || value === 'permanent_suspension' ? value : 'none';
}

function commentSanctionState(value: unknown): CommentSanctionState {
  return value === 'comment_suspension' || value === 'comment_permanent_suspension' ? value : 'none';
}

/** Valid statuses present in a group, ordered open > resolved > dismissed; never empty. */
function groupStatuses(value: unknown): ReportStatus[] {
  const present = new Set(strings(value));
  const ordered = REPORT_STATUSES.filter((s) => present.has(s));
  return ordered.length > 0 ? ordered : ['open'];
}

function readFailure(error: { message?: string }): Failure {
  const message = error.message ?? '';
  if (message.includes('actor_not_admin')) return { ok: false, error: 'not_found' };
  if (message.includes('invalid_status') || message.includes('invalid_page')) {
    return { ok: false, error: 'validation_failed' };
  }
  return { ok: false, error: 'unavailable' };
}

const pageSchema = z.coerce.number().int().min(1).max(MAX_PAGE).default(1);
const listSchema = z.object({ status: z.enum(REPORT_QUEUE_FILTERS).default('open'), page: pageSchema });
const idSchema = z.uuid();

/** D-10: open by default, oldest first, 25 comments per page (one extra row decides hasNext). */
export async function listCommentReportGroups(
  input: { status?: string; page?: number | string } = {},
  deps?: AdminAuthDeps
): Promise<AdminResult<AdminPage<CommentReportGroupSummary>>> {
  return withAdminAction(async ({ actor, admin }) => {
    const parsed = listSchema.safeParse(input ?? {});
    if (!parsed.success) return { ok: false, error: 'validation_failed' };
    const { status, page } = parsed.data;

    let list: Row[];
    try {
      const { data, error } = await admin.rpc('list_comment_report_groups', {
        p_actor_id: actor.userId,
        p_status: status,
        p_limit: ADMIN_PAGE_SIZE + 1,
        p_offset: (page - 1) * ADMIN_PAGE_SIZE,
      });
      if (error) return readFailure(error as { message?: string });
      list = rows(data);
    } catch {
      return { ok: false, error: 'unavailable' };
    }

    const items = list.map<CommentReportGroupSummary>((row) => {
      const statuses = status === 'all' ? groupStatuses(row.statuses) : [status];
      return {
        commentId: str(row.comment_id),
        workId: str(row.work_id),
        chapterId: str(row.chapter_id),
        workTitle: str(row.work_title),
        chapterTitle: strOrNull(row.chapter_title),
        chapterOrderIndex: numOrNull(row.chapter_order_index),
        isReply: row.is_reply === true,
        commentState: commentState(row.comment_state),
        bodyExcerpt: str(row.body_excerpt),
        authorId: str(row.author_id),
        authorName: strOrNull(row.author_name),
        authorRole: authorRole(row.author_role),
        reportCount: num(row.report_count),
        categories: strings(row.categories),
        status: statuses[0],
        statuses,
        oldestReportedAt: time(row.oldest_reported_at),
        anchorReportId: str(row.anchor_report_id),
      };
    });

    return {
      ok: true,
      data: {
        items: items.slice(0, ADMIN_PAGE_SIZE),
        page,
        pageSize: ADMIN_PAGE_SIZE,
        totalCount: items.length > 0 ? num(list[0]?.total_groups) : 0,
        hasNext: items.length > ADMIN_PAGE_SIZE,
      },
    };
  }, deps);
}

function mapParent(value: unknown): CommentReportParent | null {
  const p = obj(value);
  if (!p) return null;
  return {
    id: str(p.id),
    body: str(p.body),
    state: commentState(p.state),
    authorName: strOrNull(p.author_name),
    createdAt: time(p.created_at),
  };
}

function mapAction(row: Row): AdminCommentActionRecord {
  return {
    id: str(row.id),
    actionType: str(row.action_type),
    reason: strOrNull(row.reason),
    publicReason: strOrNull(row.public_reason),
    endsAt: timeOrNull(row.ends_at),
    createdAt: time(row.created_at),
  };
}

/** D-10: one reported comment with reply context, reason counts and author history. */
export async function getCommentReportDetail(
  anchorReportId: string,
  deps?: AdminAuthDeps
): Promise<AdminResult<CommentReportDetail>> {
  return withAdminAction(async ({ actor, admin }) => {
    if (!idSchema.safeParse(anchorReportId).success) return { ok: false, error: 'validation_failed' };

    let row: Row | null;
    try {
      const { data, error } = await admin.rpc('get_comment_report_detail', {
        p_actor_id: actor.userId,
        p_anchor_report_id: anchorReportId,
      });
      if (error) return readFailure(error as { message?: string });
      row = obj(data);
    } catch {
      return { ok: false, error: 'unavailable' };
    }
    const c = row ? obj(row.comment) : null;
    if (!row || !c) return { ok: false, error: 'not_found' };

    const history = obj(row.author_history) ?? {};
    const current = obj(row.author_current) ?? {};
    const reviewedReportIds = strings(row.reviewed_report_ids);

    return {
      ok: true,
      data: {
        comment: {
          id: str(c.id),
          workId: str(c.work_id),
          chapterId: str(c.chapter_id),
          workTitle: str(c.work_title),
          chapterTitle: strOrNull(c.chapter_title),
          chapterOrderIndex: numOrNull(c.chapter_order_index),
          body: str(c.body),
          state: commentState(c.state),
          isReply: c.is_reply === true,
          createdAt: time(c.created_at),
          editedAt: timeOrNull(c.edited_at),
          authorId: str(c.author_id),
          authorName: strOrNull(c.author_name),
          authorRole: authorRole(c.author_role),
        },
        parent: mapParent(row.parent),
        reasonCounts: rows(row.reason_counts).map((r) => ({
          reasonCategory: str(r.reason_category),
          count: num(r.count),
          openCount: num(r.open_count),
        })),
        reportCount: num(row.report_count),
        openReportCount: num(row.open_report_count),
        firstReportedAt: timeOrNull(row.first_reported_at),
        reviewedReportIds,
        targetVersion: str(row.target_version),
        actionable: reviewedReportIds.length > 0,
        authorHistory: {
          warnings: num(history.warnings),
          commentSuspensions: num(history.comment_suspensions),
          accountSuspensions: num(history.account_suspensions),
        },
        authorCurrent: {
          accountKind: accountState(current.account_kind),
          accountUntil: timeOrNull(current.account_until),
          commentKind: commentSanctionState(current.comment_kind),
          commentUntil: timeOrNull(current.comment_until),
        },
        actions: rows(row.actions).map(mapAction),
      },
    };
  }, deps);
}
