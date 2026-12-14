'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  commentFailure, commentUuid, createComment, deleteComment, editComment, getChapterComments,
  getCommentReplies, reportComment, toggleCommentLike,
  type ChapterCommentsInput, type CommentRepliesInput, type CommentResult,
} from '@/lib/reader/comments';

/**
 * Phase 29-03 reader comment Server Actions (CMT-01~04/06).
 *
 * Every action is a public POST endpoint, so (Next 16 server-actions guide):
 * - identity comes only from the cookie session (`auth.getUser()`); inputs never carry a user id
 *   and any extra field a caller sends is ignored (T-29-08);
 * - inputs are validated before the DB call; the definer RPCs (0059/0060) are the final permission
 *   boundary (verification, suspension, closed work, rate limit, duplicate report);
 * - results are `{ ok: true, ... } | { ok: false, code, error }` with stable codes and copy from
 *   `COMMENT_ERROR_MESSAGES`; raw DB text never leaves the server (T-29-10). A failure never asks
 *   the client to clear its input.
 *
 * Create/edit/delete change what the chapter page renders (`댓글 N`), so they revalidate the
 * literal chapter path (no `type` needed for a literal path). Like/report do not change page data
 * and skip the re-render that `revalidatePath` would add to the action response.
 */

const contextInput = commentUuid;

function chapterPath(workId: string, chapterId: string): string | null {
  return contextInput.safeParse(workId).success && contextInput.safeParse(chapterId).success
    ? `/works/${workId}/chapters/${chapterId}` : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

async function sessionClient() {
  const supabase = await createClient();
  try {
    const { data } = await supabase.auth.getUser();
    return { supabase, userId: data?.user?.id ?? null };
  } catch {
    return { supabase, userId: null };
  }
}

function revalidateChapter(workId: string, chapterId: string) {
  const path = chapterPath(workId, chapterId);
  if (path) revalidatePath(path);
}

// ---------------------------------------------------------------------------
// Reads (anonymous allowed; the session decides liked/is_mine/viewer state)
// ---------------------------------------------------------------------------

export async function loadChapterCommentsAction(input: ChapterCommentsInput) {
  if (!isRecord(input)) return commentFailure('invalid_input');
  const { supabase } = await sessionClient();
  return getChapterComments(supabase, input);
}

export async function loadCommentRepliesAction(input: CommentRepliesInput) {
  if (!isRecord(input)) return commentFailure('invalid_input');
  const { supabase } = await sessionClient();
  return getCommentReplies(supabase, input);
}

// ---------------------------------------------------------------------------
// Mutations (login required)
// ---------------------------------------------------------------------------

export async function createCommentAction(input: {
  workId: string; chapterId: string; body: string; parentId?: string | null;
}): Promise<CommentResult<{ id: string; parentId: string | null; createdAt: string }>> {
  if (!isRecord(input) || !chapterPath(str(input.workId), str(input.chapterId))) return commentFailure('invalid_input');
  const { supabase, userId } = await sessionClient();
  if (!userId) return commentFailure('auth_required');
  const result = await createComment(supabase, {
    workId: input.workId, chapterId: input.chapterId, body: input.body, parentId: input.parentId ?? null,
  });
  if (result.ok) revalidateChapter(input.workId, input.chapterId);
  return result;
}

export async function editCommentAction(input: {
  workId: string; chapterId: string; commentId: string; body: string;
}): Promise<CommentResult<{ id: string; body: string; editedAt: string }>> {
  if (!isRecord(input) || !chapterPath(str(input.workId), str(input.chapterId))) return commentFailure('invalid_input');
  const { supabase, userId } = await sessionClient();
  if (!userId) return commentFailure('auth_required');
  const result = await editComment(supabase, { commentId: str(input.commentId), body: input.body });
  if (result.ok) revalidateChapter(input.workId, input.chapterId);
  return result;
}

export async function deleteCommentAction(input: {
  workId: string; chapterId: string; commentId: string;
}): Promise<CommentResult<{ id: string }>> {
  if (!isRecord(input) || !chapterPath(str(input.workId), str(input.chapterId))) return commentFailure('invalid_input');
  const { supabase, userId } = await sessionClient();
  if (!userId) return commentFailure('auth_required');
  const result = await deleteComment(supabase, { commentId: str(input.commentId) });
  if (result.ok) revalidateChapter(input.workId, input.chapterId);
  return result;
}

export async function toggleCommentLikeAction(input: {
  workId: string; chapterId: string; commentId: string;
}): Promise<CommentResult<{ liked: boolean; likeCount: number }>> {
  if (!isRecord(input) || !chapterPath(str(input.workId), str(input.chapterId))) return commentFailure('invalid_input');
  const { supabase, userId } = await sessionClient();
  if (!userId) return commentFailure('auth_required');
  return toggleCommentLike(supabase, { commentId: str(input.commentId) });
}

/** D-08: login only — no verification requirement; the DB refuses own comments and duplicates. */
export async function reportCommentAction(input: {
  workId: string; chapterId: string; commentId: string; reasonCategory: string;
}): Promise<CommentResult<{ id: string }>> {
  if (!isRecord(input) || !chapterPath(str(input.workId), str(input.chapterId))) return commentFailure('invalid_input');
  const { supabase, userId } = await sessionClient();
  if (!userId) return commentFailure('auth_required');
  return reportComment(supabase, { commentId: str(input.commentId), reasonCategory: str(input.reasonCategory) });
}
