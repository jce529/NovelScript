import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { WRITE_SUSPENDED_MESSAGE } from '../auth/write-access';

/**
 * Phase 29 (CMT-01~04/06) reader comment contract.
 *
 * Every read and write goes through the SECURITY DEFINER RPCs of migrations 0059/0060
 * (`get_chapter_comments`, `get_comment_replies`, `create_comment`, `edit_comment`,
 * `delete_comment`, `toggle_comment_like`, `report_comment`, `get_my_comment_restriction`).
 * The caller passes a session-bound Supabase client; the DB derives the actor from `auth.uid()`,
 * so nothing in this module accepts a user id (T-29-08).
 *
 * The public DTO is built by whitelisting fields from the RPC JSON (T-29-09): a deleted or
 * admin-hidden comment carries only its id, parent id, state and placeholder text. Raw DB error
 * text is never returned; it is mapped to `CommentErrorCode` (T-29-10).
 *
 * This file is client-safe (no `server-only`): UI components import the constants, types,
 * messages and pure helpers from here. Server Actions live in
 * `app/works/[workId]/chapters/[chapterId]/comment-actions.ts`.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** D-08 / 0060 `comment_reports.reason_category` CHECK, verbatim. Distinct from the work/chapter
 * `REPORT_CATEGORIES` in `./reports` (스포일러 has no counterpart there). */
export const COMMENT_REPORT_CATEGORIES = ['욕설·비하·혐오', '스포일러', '광고·도배', '기타'] as const;
export type CommentReportCategory = (typeof COMMENT_REPORT_CATEGORIES)[number];

export const COMMENT_PAGE_SIZE = 20;
export const COMMENT_REPLY_PREVIEW = 3;
export const COMMENT_REPLY_PAGE_SIZE = 20;
export const COMMENT_BODY_MAX = 800;

export const COMMENT_DELETED_PLACEHOLDER = '삭제된 댓글';
export const COMMENT_HIDDEN_PLACEHOLDER = '관리자에 의해 숨겨진 댓글';

export const COMMENT_SORTS = ['latest', 'likes'] as const;
export type CommentSort = (typeof COMMENT_SORTS)[number];

// ---------------------------------------------------------------------------
// Error codes and copy (29-UI-SPEC)
// ---------------------------------------------------------------------------

/** Why the viewer cannot write (create/reply/edit). Order in the DB: auth_required →
 * write_suspended → comment_suspended → verification_required → comments_closed. */
export type CommentWriteBlocker =
  | 'auth_required'
  | 'write_suspended'
  | 'comment_suspended'
  | 'verification_required'
  | 'comments_closed';

const WRITE_BLOCKERS: readonly CommentWriteBlocker[] = [
  'auth_required', 'write_suspended', 'comment_suspended', 'verification_required', 'comments_closed',
];

export type CommentErrorCode =
  | CommentWriteBlocker
  | 'chapter_unavailable'
  | 'parent_unavailable'
  | 'invalid_comment_body'
  | 'comment_too_long'
  | 'comment_rate_limited'
  | 'comment_not_found'
  | 'not_comment_author'
  | 'comment_unavailable'
  | 'own_comment'
  | 'already_reported'
  | 'invalid_report_reason'
  | 'invalid_input'
  | 'load_failed'
  | 'unavailable';

/** Stable result-error copy for every code. UI shows `error` from the action result; it can also
 * look a code up here. Composer notices (disabled input) use `commentBlockerNotice` instead. */
export const COMMENT_ERROR_MESSAGES: Record<CommentErrorCode, string> = {
  auth_required: '로그인이 필요해요.',
  write_suspended: WRITE_SUSPENDED_MESSAGE,
  comment_suspended: '댓글 작성이 제한된 계정이에요',
  verification_required: '본인 확인 후 댓글을 쓸 수 있어요',
  comments_closed: '작가가 댓글을 닫았어요',
  chapter_unavailable: '지금은 이 회차의 댓글을 이용할 수 없어요.',
  parent_unavailable: '삭제되었거나 숨겨진 댓글에는 답글을 달 수 없어요.',
  invalid_comment_body: '댓글 내용을 입력해 주세요.',
  comment_too_long: '댓글은 800자까지 쓸 수 있어요.',
  comment_rate_limited: '잠시 후 다시 시도해 주세요. 댓글은 1분에 5개까지 쓸 수 있어요.',
  comment_not_found: '댓글을 찾을 수 없어요.',
  not_comment_author: '본인이 쓴 댓글만 수정·삭제할 수 있어요.',
  comment_unavailable: '삭제되었거나 숨겨진 댓글이에요.',
  own_comment: '본인 댓글은 신고할 수 없어요.',
  already_reported: '이미 신고한 댓글이에요',
  invalid_report_reason: '신고 사유를 선택해 주세요.',
  invalid_input: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
  load_failed: '댓글을 불러오지 못했어요.',
  unavailable: '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
};

/** DB `raise exception '<code>'` messages that map 1:1 to a public code. */
const DB_CODES: ReadonlySet<string> = new Set<CommentErrorCode>([
  'auth_required', 'write_suspended', 'comment_suspended', 'verification_required', 'comments_closed',
  'chapter_unavailable', 'parent_unavailable', 'invalid_comment_body', 'comment_rate_limited',
  'comment_not_found', 'not_comment_author', 'comment_unavailable', 'own_comment', 'already_reported',
]);

/**
 * Maps a PostgREST/Postgres error to a stable code. Only exact DB codes pass through; anything
 * else (SQL text, constraint names, network failures) becomes `fallback`. The raw message is never
 * returned to the caller.
 */
export function mapCommentDbError(
  error: { message?: unknown; code?: unknown } | null | undefined,
  fallback: CommentErrorCode = 'unavailable',
): CommentErrorCode {
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  if (DB_CODES.has(message)) return message as CommentErrorCode;
  if (message === 'invalid_report_reason') return 'invalid_report_reason';
  if (message === 'authentication_required') return 'auth_required';
  // Anonymous JWT calling an authenticated-only RPC.
  if (/permission denied for function/i.test(message)) return 'auth_required';
  return fallback;
}

export interface CommentFailure {
  ok: false;
  code: CommentErrorCode;
  error: string;
}

export type CommentResult<T> = ({ ok: true } & T) | CommentFailure;

export function commentFailure(code: CommentErrorCode): CommentFailure {
  return { ok: false, code, error: COMMENT_ERROR_MESSAGES[code] };
}

// ---------------------------------------------------------------------------
// Public DTO
// ---------------------------------------------------------------------------

export interface VisibleComment {
  state: 'visible';
  id: string;
  /** null for a top-level comment; the thread parent id for a reply. */
  parentId: string | null;
  body: string;
  /** Current reader_nickname, or pen_name for a writer account (read at query time, CMT-06). */
  authorName: string;
  authorRole: 'writer' | 'reader';
  /** Written by the owner of this work. */
  isWorkAuthor: boolean;
  isMine: boolean;
  likeCount: number;
  liked: boolean;
  edited: boolean;
  createdAt: string;
}

/** D-06: no body, author, like count or action state. */
export interface PlaceholderComment {
  state: 'deleted' | 'hidden';
  id: string;
  parentId: string | null;
  placeholder: typeof COMMENT_DELETED_PLACEHOLDER | typeof COMMENT_HIDDEN_PLACEHOLDER;
}

export type CommentItem = VisibleComment | PlaceholderComment;

/** A top-level comment with its first replies (oldest first). Replies stay under a placeholder. */
export type CommentThread = CommentItem & {
  replyCount: number;
  replies: CommentItem[];
  /** Pass to `get_comment_replies` to read the rest; null when every reply is already present. */
  repliesCursor: string | null;
};

export interface CommentCursor {
  id: string;
  /** Like count the previous page saw (likes sort only). */
  likeCount: number | null;
}

export interface CommentViewerState {
  loggedIn: boolean;
  /** Works.comments_enabled. False = read-only list, no like/report/reply/compose (D-14). */
  commentsEnabled: boolean;
  /** null = the viewer can write a comment right now. */
  blocker: CommentWriteBlocker | null;
  /** Comment suspension details when blocker is `comment_suspended` (DB now()). */
  restriction: { permanent: boolean; endsAt: string | null } | null;
}

export interface ChapterCommentsPage {
  /** Visible comments + replies (deleted/hidden excluded) for the `댓글 N` label. */
  total: number;
  viewer: CommentViewerState;
  items: CommentThread[];
  nextCursor: CommentCursor | null;
}

export interface CommentRepliesPage {
  items: CommentItem[];
  nextCursor: string | null;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const commentUuid = z.string().regex(UUID_RE);

export function isCommentUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Length the DB counts (`char_length`): code points, not UTF-16 units. */
export function commentBodyLength(body: string): number {
  return Array.from(body).length;
}

/** Client-side mirror of `comment_normalize_body`; the DB check is the real boundary (D-04). */
export function validateCommentBody(
  body: unknown,
): { ok: true; body: string } | { ok: false; code: 'invalid_comment_body' | 'comment_too_long' } {
  if (typeof body !== 'string') return { ok: false, code: 'invalid_comment_body' };
  const trimmed = body.trim();
  if (trimmed.length === 0) return { ok: false, code: 'invalid_comment_body' };
  if (commentBodyLength(trimmed) > COMMENT_BODY_MAX) return { ok: false, code: 'comment_too_long' };
  return { ok: true, body: trimmed };
}

// ---------------------------------------------------------------------------
// RPC JSON → DTO (whitelist)
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;

function isObject(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toIso(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function toCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Returns null for a malformed row so the whole page fails closed instead of leaking fields. */
export function toCommentItem(raw: unknown): CommentItem | null {
  if (!isObject(raw) || !isCommentUuid(raw.id)) return null;
  const parentId = raw.parent_id === null || raw.parent_id === undefined
    ? null : isCommentUuid(raw.parent_id) ? raw.parent_id : undefined;
  if (parentId === undefined) return null;

  if (raw.state === 'deleted' || raw.state === 'hidden') {
    return {
      state: raw.state,
      id: raw.id,
      parentId,
      placeholder: raw.state === 'hidden' ? COMMENT_HIDDEN_PLACEHOLDER : COMMENT_DELETED_PLACEHOLDER,
    };
  }
  if (raw.state !== 'visible') return null;
  const createdAt = toIso(raw.created_at);
  const likeCount = toCount(raw.like_count);
  if (typeof raw.body !== 'string' || typeof raw.author_name !== 'string' || createdAt === null || likeCount === null) {
    return null;
  }
  return {
    state: 'visible',
    id: raw.id,
    parentId,
    body: raw.body,
    authorName: raw.author_name,
    authorRole: raw.author_role === 'writer' ? 'writer' : 'reader',
    isWorkAuthor: raw.is_work_author === true,
    isMine: raw.is_mine === true,
    likeCount,
    liked: raw.liked === true,
    edited: raw.edited === true,
    createdAt,
  };
}

function toItems(raw: unknown): CommentItem[] | null {
  if (!Array.isArray(raw)) return null;
  const items: CommentItem[] = [];
  for (const row of raw) {
    const item = toCommentItem(row);
    if (!item) return null;
    items.push(item);
  }
  return items;
}

export function toCommentThread(raw: unknown): CommentThread | null {
  const item = toCommentItem(raw);
  if (!item || item.parentId !== null || !isObject(raw)) return null;
  const replies = toItems(raw.replies ?? []);
  const replyCount = toCount(raw.reply_count);
  if (!replies || replyCount === null) return null;
  const last = replies[replies.length - 1];
  return {
    ...item,
    replyCount,
    replies,
    repliesCursor: replyCount > replies.length && last ? last.id : null,
  };
}

function toBlocker(value: unknown): CommentWriteBlocker | null | undefined {
  if (value === null || value === undefined) return null;
  return WRITE_BLOCKERS.includes(value as CommentWriteBlocker) ? (value as CommentWriteBlocker) : undefined;
}

// ---------------------------------------------------------------------------
// Pure UI helpers
// ---------------------------------------------------------------------------

/**
 * Appends a "더 보기" page while dropping ids already shown. Needed for the likes sort, where a
 * like-count change between pages can repeat a row (29-01 W2), and harmless for latest.
 */
export function mergeCommentPages<T extends { id: string }>(existing: readonly T[], incoming: readonly T[]): T[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

export interface CommentCapabilities {
  canLike: boolean;
  canReply: boolean;
  canReport: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

const NONE: CommentCapabilities = { canLike: false, canReply: false, canReport: false, canEdit: false, canDelete: false };

/**
 * Which row actions to render. Placeholders and closed works get none (D-06/D-14). Anonymous
 * viewers still see like/report/reply so the UI can prompt login; the DB rejects anything the
 * viewer may not do, so these flags are display hints only.
 * `threadParentVisible`: for a reply, whether its thread parent is visible (replies to a
 * deleted/hidden parent are refused with `parent_unavailable`).
 */
export function commentCapabilities(
  item: CommentItem,
  viewer: Pick<CommentViewerState, 'commentsEnabled' | 'blocker'>,
  threadParentVisible = true,
): CommentCapabilities {
  if (item.state !== 'visible' || !viewer.commentsEnabled) return NONE;
  const accountBlocked = viewer.blocker === 'write_suspended';
  // Replies are writes: only an open viewer or an anonymous one (login prompt) gets the button.
  // Unverified (D-01), comment-suspended (D-12) and account-suspended viewers cannot reply.
  const replyAllowed = viewer.blocker === null || viewer.blocker === 'auth_required';
  return {
    canLike: !accountBlocked,
    canReply: replyAllowed && (item.parentId === null ? true : threadParentVisible),
    canReport: !item.isMine && !accountBlocked,
    canEdit: item.isMine && viewer.blocker === null,
    canDelete: item.isMine && !accountBlocked,
  };
}

/**
 * Composer notice for a blocked viewer (29-UI-SPEC 작성 영역 상태). `formatEndsAt` lets the client
 * render the comment-suspension end in the local timezone. Returns null when writing is allowed.
 */
export function commentBlockerNotice(
  viewer: Pick<CommentViewerState, 'blocker' | 'restriction'>,
  formatEndsAt: (iso: string) => string = (iso) => iso,
): string | null {
  switch (viewer.blocker) {
    case null:
      return null;
    case 'auth_required':
      return '로그인하고 댓글을 남겨 보세요';
    case 'comment_suspended': {
      const endsAt = viewer.restriction && !viewer.restriction.permanent ? viewer.restriction.endsAt : null;
      return endsAt ? `댓글 작성이 제한된 계정이에요 (${formatEndsAt(endsAt)} 까지)` : '댓글 작성이 제한된 계정이에요';
    }
    default:
      return COMMENT_ERROR_MESSAGES[viewer.blocker];
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

async function callRpc(
  supabase: SupabaseClient, fn: string, args: Record<string, unknown>,
): Promise<{ data: unknown; error: { message?: unknown } | null }> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    return { data, error: error ?? null };
  } catch {
    return { data: null, error: { message: 'network' } };
  }
}

async function readRestriction(supabase: SupabaseClient): Promise<CommentViewerState['restriction']> {
  const { data, error } = await callRpc(supabase, 'get_my_comment_restriction', {});
  if (error || !isObject(data)) return null;
  if (data.kind === 'comment_permanent_suspension') return { permanent: true, endsAt: null };
  if (data.kind === 'comment_suspension') return { permanent: false, endsAt: toIso(data.ends_at) };
  return null;
}

const pageInput = z.object({
  workId: commentUuid,
  chapterId: commentUuid,
  sort: z.enum(COMMENT_SORTS).default('latest'),
  cursor: z.object({
    id: commentUuid,
    likeCount: z.number().int().min(0).nullable().default(null),
  }).nullable().default(null),
});

export type ChapterCommentsInput = z.input<typeof pageInput>;

/** One page (20) of top-level comments with their first 3 replies and the viewer state.
 * Works for anonymous viewers; a closed work still lists its comments (D-14). */
export async function getChapterComments(
  supabase: SupabaseClient, input: ChapterCommentsInput,
): Promise<CommentResult<{ page: ChapterCommentsPage }>> {
  const parsed = pageInput.safeParse(input);
  if (!parsed.success) return commentFailure('invalid_input');
  const { workId, chapterId, sort, cursor } = parsed.data;

  const { data, error } = await callRpc(supabase, 'get_chapter_comments', {
    p_work_id: workId,
    p_chapter_id: chapterId,
    p_sort: sort,
    p_limit: COMMENT_PAGE_SIZE,
    p_cursor_id: cursor?.id ?? null,
    p_cursor_like_count: sort === 'likes' ? cursor?.likeCount ?? null : null,
  });
  if (error) {
    const code = mapCommentDbError(error, 'load_failed');
    return commentFailure(code === 'chapter_unavailable' ? code : 'load_failed');
  }
  if (!isObject(data) || !Array.isArray(data.items)) return commentFailure('load_failed');

  const total = toCount(data.total);
  const blocker = toBlocker(data.viewer_blocker);
  if (total === null || blocker === undefined) return commentFailure('load_failed');
  const items: CommentThread[] = [];
  for (const row of data.items) {
    const thread = toCommentThread(row);
    if (!thread) return commentFailure('load_failed');
    items.push(thread);
  }

  let nextCursor: CommentCursor | null = null;
  if (isObject(data.next_cursor) && isCommentUuid(data.next_cursor.id)) {
    nextCursor = { id: data.next_cursor.id, likeCount: toCount(data.next_cursor.like_count) };
  }

  const restriction = blocker === 'comment_suspended' ? await readRestriction(supabase) : null;
  return {
    ok: true,
    page: {
      total,
      viewer: {
        loggedIn: blocker !== 'auth_required',
        commentsEnabled: data.comments_enabled === true,
        blocker,
        restriction,
      },
      items,
      nextCursor,
    },
  };
}

const repliesInput = z.object({ parentId: commentUuid, cursorId: commentUuid.nullable().default(null) });
export type CommentRepliesInput = z.input<typeof repliesInput>;

/** The rest of a thread's replies (oldest first), starting after `cursorId`
 * (use `CommentThread.repliesCursor` for the first call). */
export async function getCommentReplies(
  supabase: SupabaseClient, input: CommentRepliesInput,
): Promise<CommentResult<{ page: CommentRepliesPage }>> {
  const parsed = repliesInput.safeParse(input);
  if (!parsed.success) return commentFailure('invalid_input');
  const { data, error } = await callRpc(supabase, 'get_comment_replies', {
    p_parent_id: parsed.data.parentId,
    p_limit: COMMENT_REPLY_PAGE_SIZE,
    p_cursor_id: parsed.data.cursorId,
  });
  if (error) {
    const code = mapCommentDbError(error, 'load_failed');
    return commentFailure(code === 'comment_not_found' ? code : 'load_failed');
  }
  if (!isObject(data)) return commentFailure('load_failed');
  const items = toItems(data.items);
  if (!items || items.some((item) => item.parentId !== parsed.data.parentId)) return commentFailure('load_failed');
  const nextCursor = isObject(data.next_cursor) && isCommentUuid(data.next_cursor.id) ? data.next_cursor.id : null;
  return { ok: true, page: { items, nextCursor } };
}

// ---------------------------------------------------------------------------
// Writes (session-bound client; the DB is the permission boundary)
// ---------------------------------------------------------------------------

const createInput = z.object({
  workId: commentUuid,
  chapterId: commentUuid,
  parentId: commentUuid.nullable().default(null),
});

export async function createComment(
  supabase: SupabaseClient,
  input: { workId: string; chapterId: string; body: string; parentId?: string | null },
): Promise<CommentResult<{ id: string; parentId: string | null; createdAt: string }>> {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return commentFailure('invalid_input');
  const body = validateCommentBody(input.body);
  if (!body.ok) return commentFailure(body.code);
  const { data, error } = await callRpc(supabase, 'create_comment', {
    p_work_id: parsed.data.workId,
    p_chapter_id: parsed.data.chapterId,
    p_body: body.body,
    p_parent_id: parsed.data.parentId,
  });
  if (error) return commentFailure(mapCommentDbError(error));
  if (!isObject(data) || !isCommentUuid(data.id)) return commentFailure('unavailable');
  return {
    ok: true,
    id: data.id,
    parentId: isCommentUuid(data.parent_id) ? data.parent_id : null,
    createdAt: toIso(data.created_at) ?? new Date().toISOString(),
  };
}

export async function editComment(
  supabase: SupabaseClient, input: { commentId: string; body: string },
): Promise<CommentResult<{ id: string; body: string; editedAt: string }>> {
  if (!isCommentUuid(input.commentId)) return commentFailure('invalid_input');
  const body = validateCommentBody(input.body);
  if (!body.ok) return commentFailure(body.code);
  const { data, error } = await callRpc(supabase, 'edit_comment', { p_comment_id: input.commentId, p_body: body.body });
  if (error) return commentFailure(mapCommentDbError(error));
  if (!isObject(data) || data.id !== input.commentId) return commentFailure('unavailable');
  return { ok: true, id: input.commentId, body: body.body, editedAt: toIso(data.edited_at) ?? new Date().toISOString() };
}

export async function deleteComment(
  supabase: SupabaseClient, input: { commentId: string },
): Promise<CommentResult<{ id: string }>> {
  if (!isCommentUuid(input.commentId)) return commentFailure('invalid_input');
  const { data, error } = await callRpc(supabase, 'delete_comment', { p_comment_id: input.commentId });
  if (error) return commentFailure(mapCommentDbError(error));
  if (!isObject(data) || data.id !== input.commentId) return commentFailure('unavailable');
  return { ok: true, id: input.commentId };
}

export async function toggleCommentLike(
  supabase: SupabaseClient, input: { commentId: string },
): Promise<CommentResult<{ liked: boolean; likeCount: number }>> {
  if (!isCommentUuid(input.commentId)) return commentFailure('invalid_input');
  const { data, error } = await callRpc(supabase, 'toggle_comment_like', { p_comment_id: input.commentId });
  if (error) return commentFailure(mapCommentDbError(error));
  const likeCount = isObject(data) ? toCount(data.like_count) : null;
  if (!isObject(data) || typeof data.liked !== 'boolean' || likeCount === null) return commentFailure('unavailable');
  return { ok: true, liked: data.liked, likeCount };
}

/** D-08: login only (no verification), not allowed on one's own comment, once per comment. */
export async function reportComment(
  supabase: SupabaseClient, input: { commentId: string; reasonCategory: string },
): Promise<CommentResult<{ id: string }>> {
  if (!isCommentUuid(input.commentId)) return commentFailure('invalid_input');
  if (!COMMENT_REPORT_CATEGORIES.includes(input.reasonCategory as CommentReportCategory)) {
    return commentFailure('invalid_report_reason');
  }
  const { data, error } = await callRpc(supabase, 'report_comment', {
    p_comment_id: input.commentId,
    p_reason_category: input.reasonCategory,
  });
  if (error) return commentFailure(mapCommentDbError(error));
  if (!isObject(data) || !isCommentUuid(data.id)) return commentFailure('unavailable');
  return { ok: true, id: data.id };
}
