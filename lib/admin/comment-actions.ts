import 'server-only';
import { z } from 'zod';
import { REASON_REQUIRED_MESSAGE } from '@/lib/admin/actions';
import { withAdminAction, type AdminAuthDeps } from '@/lib/admin/auth';
import type { AdminErrorCode, AdminResult } from '@/lib/admin/types';
import {
  ACCOUNT_SUSPENSION_DAYS,
  COMMENT_MODERATION_ACTIONS,
  COMMENT_PUBLIC_REASON_MAX,
  COMMENT_REASON_MAX,
  COMMENT_SUSPENSION_DAYS,
  type CommentModerationAction,
  type CommentModerationResult,
} from '@/lib/admin/comment-types';

/**
 * Admin comment moderation command (CMT-05, D-11).
 *
 * Order: fresh authorization (withAdminAction) -> Zod validation -> one call to the
 * service_role-only moderate_comment_reports RPC (0060), which hides/sanctions/audits/
 * notifies and closes exactly the reviewed reports in one transaction.
 *
 * - The actor is always the session administrator; any actor field in the input is stripped
 *   by the schema (T-29-14).
 * - Suspensions carry a preset duration only. The client never sends an end time; the
 *   database computes now() + duration and the result's endsAt is the source of truth.
 * - reviewed report IDs + expected version + idempotency key are passed through so the
 *   database rejects stale or replayed-but-different commands (T-29-16).
 *
 * The Phase 7 moderateReportGroup command is intentionally not used or changed.
 */

export const REASON_TOO_LONG_MESSAGE = 'reason_too_long';

const DURATION_PRESETS: Partial<Record<CommentModerationAction, readonly number[]>> = {
  comment_suspend: COMMENT_SUSPENSION_DAYS,
  account_suspend: ACCOUNT_SUSPENSION_DAYS,
};

/** Generous raw cap so oversized payloads fail fast; the real limit is checked after trim. */
const text = z
  .string()
  .max(20_000)
  .nullish()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  });

/** DB char_length와 같은 기준(코드 포인트). JS .length는 이모지를 2로 센다. */
const charLength = (value: string) => Array.from(value).length;

const duration = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return Number(value);
  return value;
}, z.number().nullable());

const commandSchema = z
  .object({
    idempotencyKey: z.uuid(),
    commentId: z.uuid(),
    reportIds: z
      .array(z.uuid())
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate_report_ids' }),
    targetVersion: z.string().min(1).max(128),
    action: z.enum(COMMENT_MODERATION_ACTIONS),
    durationDays: duration,
    reason: text,
    publicReason: text,
  })
  .superRefine((value, ctx) => {
    const presets = DURATION_PRESETS[value.action];
    if (presets) {
      if (value.durationDays === null || !presets.includes(value.durationDays)) {
        ctx.addIssue({ code: 'custom', path: ['durationDays'], message: 'invalid_duration' });
      }
    } else if (value.durationDays !== null) {
      ctx.addIssue({ code: 'custom', path: ['durationDays'], message: 'duration_not_allowed' });
    }

    if (value.reason && charLength(value.reason) > COMMENT_REASON_MAX) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: REASON_TOO_LONG_MESSAGE });
    }
    if (value.action === 'dismiss') return; // memo optional, public reason ignored
    if (!value.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: REASON_REQUIRED_MESSAGE });
    if (!value.publicReason) {
      ctx.addIssue({ code: 'custom', path: ['publicReason'], message: REASON_REQUIRED_MESSAGE });
    } else if (charLength(value.publicReason) > COMMENT_PUBLIC_REASON_MAX) {
      ctx.addIssue({ code: 'custom', path: ['publicReason'], message: REASON_TOO_LONG_MESSAGE });
    }
  });

/** Client-supplied command. There is deliberately no actor and no end-time field. */
export interface ModerateCommentReportsInput {
  idempotencyKey: string;
  commentId: string;
  /** CommentReportDetail.reviewedReportIds, unchanged. */
  reportIds: string[];
  /** CommentReportDetail.targetVersion, unchanged. */
  targetVersion: string;
  action: CommentModerationAction;
  /** comment_suspend: 1|7|30, account_suspend: 7|30, otherwise omitted/null. Form strings accepted. */
  durationDays?: number | string | null;
  /** Internal reason (dismiss: optional memo). Trimmed, 1-2000 chars. */
  reason?: string | null;
  /** Reason shown to the author (ignored for dismiss). Trimmed, 1-500 chars. */
  publicReason?: string | null;
}

type Failure = { ok: false; error: AdminErrorCode; fieldErrors?: Record<string, string> };

function validationFailure(error: z.ZodError): Failure {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? 'form');
    if (!fieldErrors[field]) fieldErrors[field] = issue.message;
  }
  const onlyReasons = error.issues.every((issue) => issue.message === REASON_REQUIRED_MESSAGE);
  return { ok: false, error: onlyReasons ? 'reason_required' : 'validation_failed', fieldErrors };
}

/** 29-02 error codes -> safe admin codes. Raw database messages never leave the server. */
const RPC_ERRORS: [string, AdminErrorCode][] = [
  ['stale_target', 'stale_target'],
  ['idempotency_conflict', 'conflict'],
  ['reason_required', 'reason_required'],
  ['reason_too_long', 'validation_failed'],
  ['actor_not_admin', 'not_found'],
  ['target_not_found', 'not_found'],
  ['profile_not_found', 'not_found'],
  ['self_sanction_forbidden', 'self_sanction_forbidden'],
  ['report_target_mismatch', 'validation_failed'],
  ['invalid_report_ids', 'validation_failed'],
  ['invalid_duration', 'validation_failed'],
  ['invalid_action', 'validation_failed'],
  ['invalid_arguments', 'validation_failed'],
];

function rpcFailure(error: { message?: string; code?: string }): Failure {
  const message = error.message ?? '';
  for (const [needle, code] of RPC_ERRORS) {
    if (message.includes(needle)) return { ok: false, error: code };
  }
  // Concurrent same-key insert, deadlock or serialization failure: refresh and retry is safe.
  if (error.code === '23505' || error.code === '40P01' || error.code === '40001') {
    return { ok: false, error: 'conflict' };
  }
  return { ok: false, error: 'unavailable' };
}

function mapResult(data: unknown): CommentModerationResult | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const row = data as Record<string, unknown>;
  if (typeof row.action_id !== 'string') return null;
  if (row.status !== 'resolved' && row.status !== 'dismissed') return null;
  const endsAt = row.ends_at;
  return {
    actionId: row.action_id,
    actionType: typeof row.action_type === 'string' ? row.action_type : '',
    commentId: typeof row.comment_id === 'string' ? row.comment_id : '',
    reportIds: Array.isArray(row.report_ids) ? row.report_ids.map(String) : [],
    status: row.status,
    endsAt:
      endsAt === null || endsAt === undefined ? null : endsAt instanceof Date ? endsAt.toISOString() : String(endsAt),
  };
}

/** D-11: hide / warn / comment or account suspension / dismiss exactly the reviewed reports. */
export async function moderateCommentReports(
  input: ModerateCommentReportsInput,
  deps?: AdminAuthDeps
): Promise<AdminResult<CommentModerationResult>> {
  return withAdminAction(async ({ actor, admin }) => {
    const parsed = commandSchema.safeParse(input);
    if (!parsed.success) return validationFailure(parsed.error);
    const v = parsed.data;
    const dismiss = v.action === 'dismiss';
    try {
      const { data, error } = await admin.rpc('moderate_comment_reports', {
        p_actor_id: actor.userId,
        p_idempotency_key: v.idempotencyKey,
        p_comment_id: v.commentId,
        p_report_ids: v.reportIds,
        p_expected_version: v.targetVersion,
        p_action: v.action,
        p_reason: v.reason,
        p_public_reason: dismiss ? null : v.publicReason,
        p_duration_days: v.durationDays,
      });
      if (error) return rpcFailure(error as { message?: string; code?: string });
      const result = mapResult(data);
      return result ? { ok: true, data: result } : { ok: false, error: 'unavailable' };
    } catch {
      return { ok: false, error: 'unavailable' };
    }
  }, deps);
}
