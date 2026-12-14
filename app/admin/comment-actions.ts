'use server';

import { revalidatePath } from 'next/cache';
import { moderateCommentReports } from '@/lib/admin/comment-actions';
import type { CommentModerationAction, CommentModerationResult } from '@/lib/admin/comment-types';
import type { AdminResult } from '@/lib/admin/types';

/**
 * Admin comment moderation Server Action (CMT-05). Public HTTP endpoint: it goes through
 * lib/admin/comment-actions, which re-authorizes from the request session before anything
 * else. The input is rebuilt field by field, so a client-supplied actor, end time or any
 * extra key is dropped here and again by the schema. Paths are revalidated only after a
 * successful write.
 */

export interface ModerateCommentReportsFormInput {
  idempotencyKey: string;
  commentId: string;
  reportIds: string[];
  targetVersion: string;
  action: CommentModerationAction;
  durationDays?: number | null;
  reason?: string | null;
  publicReason?: string | null;
}

const asObject = (input: unknown): Record<string, unknown> =>
  input !== null && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};

export async function moderateCommentReportsAction(
  input: ModerateCommentReportsFormInput
): Promise<AdminResult<CommentModerationResult>> {
  const raw = asObject(input);
  const result = await moderateCommentReports({
    idempotencyKey: raw.idempotencyKey as string,
    commentId: raw.commentId as string,
    reportIds: raw.reportIds as string[],
    targetVersion: raw.targetVersion as string,
    action: raw.action as CommentModerationAction,
    durationDays: raw.durationDays as number | null | undefined,
    reason: raw.reason as string | null | undefined,
    publicReason: raw.publicReason as string | null | undefined,
  });
  if (result.ok) {
    // Queue and detail, plus the reader chapter page that shows the comment panel and
    // placeholder. Dynamic patterns need an explicit type.
    revalidatePath('/admin', 'layout');
    revalidatePath('/admin/comments/[reportId]', 'page');
    revalidatePath('/works/[workId]/chapters/[chapterId]', 'page');
  }
  return result;
}
