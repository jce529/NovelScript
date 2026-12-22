import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkWriteAccess, type WriteDenialCode } from '../auth/write-access';
import type { PublicChapter, PublicChapterListItem } from '../chapters/actions';

/*
 * 07-06 user-facing moderation flows (D-07, D-09, D-13..D-16).
 *
 * Every function takes a session client plus the session-derived `userId` (Server Actions pass
 * `auth.getUser()`; nothing here trusts a client-supplied identity). All reads/writes go through
 * the recipient/owner RLS policies from 0006, so the DB is the final authority:
 * - warnings: `user_sanctions_read_own` + `acknowledge_warning(p_sanction_id)` (auth.uid() only)
 * - review requests: `moderation_review_requests_insert_own` (owner + blinded target) and the
 *   0008 restrictive write policy (suspension). Partial unique indexes enforce one open request.
 * Nothing in this module can clear `admin_blinded`; only admin RPCs do (D-15).
 *
 * The pure reader-lock helpers at the bottom are shared by the viewer, TOC and tests.
 */

const UUID = z.string().uuid();

// ---------------------------------------------------------------------------
// Copy (07-UI-SPEC contract)
// ---------------------------------------------------------------------------
export const NOTICE_TITLE = '운영 알림';
export const NOTICE_ACK_LABEL = '확인했습니다';
export const NOTICE_LOAD_ERROR = '운영 알림을 불러오지 못했어요. 다시 시도해주세요.';
export const NOTICE_ACK_ERROR = '확인 처리를 하지 못했어요. 다시 시도해주세요.';
export const REVIEW_BADGE = '검토 중';
export const REVIEW_REQUEST_LABEL = '재검토 요청';
export const REVIEW_REQUESTED_LABEL = '검토 요청됨';
export const REVIEW_ERRORS = {
  not_found: '재검토를 요청할 수 있는 콘텐츠가 아니에요.',
  not_blinded: '검토 중인 콘텐츠가 아니라 재검토를 요청할 필요가 없어요.',
  duplicate: '이미 재검토 요청이 접수됐어요. 운영자 검토를 기다려주세요.',
  validation_failed: '요청 내용을 확인해주세요. (2000자 이하)',
  unavailable: '재검토 요청을 보내지 못했어요. 잠시 후 다시 시도해주세요.',
} as const;
export const BLINDED_VIEWER_TITLE = '검토 중인 콘텐츠입니다';
export const BLINDED_ENTITLED_NOTE = '이미 소장한 회차예요. 검토가 끝나면 다시 결제하지 않고 바로 볼 수 있어요.';
export const BLINDED_WORK_NOTE = '운영 정책에 따라 이 작품은 지금 볼 수 없어요.';

// ---------------------------------------------------------------------------
// Warning notices (D-09)
// ---------------------------------------------------------------------------
export interface WarningNotice {
  id: string;
  publicReason: string;
  createdAt: string;
}

export interface SuspensionNotice {
  permanent: boolean;
  sanctionedUntil: string | null;
  /** Latest account-suspension sanction row (O4 dialog: shown once per id). Null if it could not be read. */
  sanctionId: string | null;
  /** Admin's public reason for that sanction; never the internal note. */
  publicReason: string | null;
}

/** O4 (2026-12-22): the newest suspension/permanent_suspension row; a read failure only drops the reason. */
async function loadSuspensionDetail(
  supabase: SupabaseClient, userId: string,
): Promise<{ sanctionId: string | null; publicReason: string | null }> {
  try {
    const { data, error } = await supabase.from('user_sanctions')
      .select('id, public_reason')
      .eq('user_id', userId).in('kind', ['suspension', 'permanent_suspension'])
      .order('created_at', { ascending: false })
      .limit(1);
    const row = !error && Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    return {
      sanctionId: typeof row?.id === 'string' ? row.id : null,
      publicReason: typeof row?.public_reason === 'string' && row.public_reason.trim() !== '' ? row.public_reason : null,
    };
  } catch {
    return { sanctionId: null, publicReason: null };
  }
}

/** Reader-facing "published again" notice. Deliberately carries no blind/reason/actor data. */
export interface PublicationNotice {
  id: string;
  workId: string;
  chapterId: string | null;
  title: string;
  createdAt: string;
}

export const PUBLICATION_NOTICE_LIMIT = 25;

/** 29-08: 댓글 조치 알림 DTO. 공개 사유·종류·종료·시각만 담는다(내부 사유·신고자·관리자 없음). */
export type CommentNoticeKind = 'comment_hidden' | 'comment_suspension' | 'comment_permanent_suspension';
export interface CommentNotice {
  id: string;
  kind: CommentNoticeKind;
  publicReason: string;
  endsAt: string | null;
  createdAt: string;
}
const COMMENT_NOTICE_KINDS: readonly string[] = ['comment_hidden', 'comment_suspension', 'comment_permanent_suspension'];

export type AccountNoticesResult =
  | {
    ok: true; warnings: WarningNotice[]; suspension: SuspensionNotice | null;
    publicationNotices: PublicationNotice[]; commentNotices: CommentNotice[];
    /** 댓글 알림 조회만 실패했을 때 true(나머지 알림은 정상). 다음 조회에서 다시 시도하라는 신호. */
    commentNoticesError?: true;
  }
  | { ok: false; code: 'unauthenticated' | 'unavailable' };

/**
 * Unacknowledged publication notices for the session user (recipient-only RLS), oldest first,
 * max 25. A failure here must not hide warnings, so callers get an empty list.
 */
async function loadPublicationNotices(
  supabase: SupabaseClient, userId: string,
): Promise<PublicationNotice[]> {
  try {
    const { data, error } = await supabase.from('publication_notifications')
      .select('id, work_id, chapter_id, title, created_at')
      .eq('user_id', userId).is('acknowledged_at', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(PUBLICATION_NOTICE_LIMIT);
    if (error) return [];
    return ((data ?? []) as Record<string, unknown>[])
      .filter((row) => typeof row.id === 'string' && typeof row.work_id === 'string'
        && typeof row.title === 'string' && row.title.trim() !== '')
      .map((row) => ({
        id: row.id as string,
        workId: row.work_id as string,
        chapterId: typeof row.chapter_id === 'string' ? row.chapter_id : null,
        title: row.title as string,
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      }));
  } catch {
    return [];
  }
}

/**
 * 미확인 댓글 조치 알림(수신자 전용 RPC, 최신순을 오래된 순으로 뒤집음). 실패해도 경고를 가리지 않도록 빈 목록.
 * DTO는 화이트리스트 필드만 복사한다.
 */
async function loadCommentNotices(
  supabase: SupabaseClient,
): Promise<{ notices: CommentNotice[]; failed: boolean }> {
  try {
    const { data, error } = await supabase.rpc('list_my_comment_notices');
    if (error || !Array.isArray(data)) return { notices: [], failed: true };
    const notices = (data as Record<string, unknown>[])
      .filter((row) => typeof row.id === 'string' && typeof row.kind === 'string'
        && COMMENT_NOTICE_KINDS.includes(row.kind))
      .map((row) => ({
        id: row.id as string,
        kind: row.kind as CommentNoticeKind,
        publicReason: typeof row.public_reason === 'string' ? row.public_reason : '',
        endsAt: typeof row.ends_at === 'string' ? row.ends_at : null,
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      }))
      .reverse();
    return { notices, failed: false };
  } catch {
    return { notices: [], failed: true };
  }
}

/** Outstanding (unacknowledged) warnings for the session user only, oldest first. */
export async function getAccountNotices(
  supabase: SupabaseClient, { userId }: { userId: string },
): Promise<AccountNoticesResult> {
  if (!UUID.safeParse(userId).success) return { ok: false, code: 'unauthenticated' };
  try {
    const [sanctions, acks, access, publicationNotices, commentResult] = await Promise.all([
      supabase.from('user_sanctions')
        .select('id, kind, public_reason, created_at')
        .eq('user_id', userId).eq('kind', 'warning')
        .order('created_at', { ascending: true }),
      supabase.from('warning_acknowledgements').select('sanction_id').eq('user_id', userId),
      checkWriteAccess(supabase, userId),
      loadPublicationNotices(supabase, userId),
      loadCommentNotices(supabase),
    ]);
    if (sanctions.error || acks.error) return { ok: false, code: 'unavailable' };
    const acknowledged = new Set(
      ((acks.data ?? []) as { sanction_id: string }[]).map((row) => row.sanction_id),
    );
    const warnings = ((sanctions.data ?? []) as Record<string, unknown>[])
      .filter((row) => row.kind === 'warning' && typeof row.id === 'string' && !acknowledged.has(row.id))
      .map((row) => ({
        id: row.id as string,
        publicReason: typeof row.public_reason === 'string' ? row.public_reason : '',
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      }));
    const suspension = !access.ok && access.code === 'write_suspended'
      ? { permanent: access.permanent, sanctionedUntil: access.sanctionedUntil, ...(await loadSuspensionDetail(supabase, userId)) }
      : null;
    return {
      ok: true, warnings, suspension, publicationNotices, commentNotices: commentResult.notices,
      ...(commentResult.failed ? { commentNoticesError: true as const } : {}),
    };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

/** Stamps this reader's own publication notice as acknowledged (allowed while suspended). */
export async function acknowledgePublicationNotification(
  supabase: SupabaseClient, { userId, notificationId }: { userId: string; notificationId: string },
): Promise<AcknowledgeResult> {
  if (!UUID.safeParse(userId).success) return { ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR };
  if (!UUID.safeParse(notificationId).success) return { ok: false, code: 'not_found', error: NOTICE_ACK_ERROR };
  try {
    const { data, error } = await supabase.rpc('acknowledge_publication_notification', {
      p_notification_id: notificationId,
    });
    if (error) {
      if (error.message?.includes('notification_not_found')) return { ok: false, code: 'not_found', error: NOTICE_ACK_ERROR };
      if (error.message?.includes('authentication_required')) return { ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR };
      return { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
    }
    return data === true ? { ok: true } : { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
  } catch {
    return { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
  }
}

/** 본인 댓글 조치 알림 확인(auth.uid 소유자 검사는 DB RPC). 계정 정지 중에도 허용. */
export async function acknowledgeCommentNotice(
  supabase: SupabaseClient, { userId, noticeId }: { userId: string; noticeId: string },
): Promise<AcknowledgeResult> {
  if (!UUID.safeParse(userId).success) return { ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR };
  if (!UUID.safeParse(noticeId).success) return { ok: false, code: 'not_found', error: NOTICE_ACK_ERROR };
  try {
    const { data, error } = await supabase.rpc('acknowledge_comment_notice', { p_notice_id: noticeId });
    if (error) {
      if (error.message?.includes('notice_not_found')) return { ok: false, code: 'not_found', error: NOTICE_ACK_ERROR };
      if (error.message?.includes('authentication_required')) return { ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR };
      return { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
    }
    return data === true ? { ok: true } : { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
  } catch {
    return { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
  }
}

export type AcknowledgeResult =
  | { ok: true }
  | { ok: false; code: 'unauthenticated' | 'not_found' | 'unavailable'; error: string };

/** Persists acknowledgement for this warning only. Allowed during suspension (account control). */
export async function acknowledgeWarning(
  supabase: SupabaseClient, { userId, sanctionId }: { userId: string; sanctionId: string },
): Promise<AcknowledgeResult> {
  if (!UUID.safeParse(userId).success) return { ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR };
  if (!UUID.safeParse(sanctionId).success) return { ok: false, code: 'not_found', error: NOTICE_ACK_ERROR };
  try {
    const { data, error } = await supabase.rpc('acknowledge_warning', { p_sanction_id: sanctionId });
    if (error) {
      if (error.message?.includes('warning_not_found')) return { ok: false, code: 'not_found', error: NOTICE_ACK_ERROR };
      if (error.message?.includes('authentication_required')) return { ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR };
      return { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
    }
    return data === true ? { ok: true } : { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
  } catch {
    return { ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR };
  }
}

// ---------------------------------------------------------------------------
// Writer re-review (D-15/D-16)
// ---------------------------------------------------------------------------
export type ReviewRequestStatus = 'open' | 'maintained' | 'unblinded';

export interface ReviewTargetState {
  blinded: boolean;
  blindReason: string | null;
  /** Latest request for exactly this target (work-level when chapterId is null). */
  latestRequest: { id: string; status: ReviewRequestStatus; createdAt: string; resolvedAt: string | null } | null;
}

export type ReviewTargetResult =
  | { ok: true; state: ReviewTargetState }
  | { ok: false; code: 'not_found' | 'unavailable' };

const targetSchema = z.object({ userId: UUID, workId: UUID, chapterId: UUID.nullable() });

async function loadOwnedTarget(
  supabase: SupabaseClient, input: { userId: string; workId: string; chapterId: string | null },
): Promise<{ ok: true; blinded: boolean; blindReason: string | null } | { ok: false; code: 'not_found' | 'unavailable' }> {
  const { data: work, error } = await supabase.from('works')
    .select('id, owner_id, admin_blinded, admin_blind_reason')
    .eq('id', input.workId).eq('owner_id', input.userId).is('deleted_at', null)
    .maybeSingle();
  if (error) return { ok: false, code: 'unavailable' };
  if (!work || work.owner_id !== input.userId) return { ok: false, code: 'not_found' };
  if (input.chapterId === null) {
    return { ok: true, blinded: work.admin_blinded === true, blindReason: work.admin_blinded ? work.admin_blind_reason ?? null : null };
  }
  const { data: chapter, error: chapterError } = await supabase.from('chapters')
    .select('id, work_id, admin_blinded, admin_blind_reason')
    .eq('id', input.chapterId).eq('work_id', input.workId).is('deleted_at', null)
    .maybeSingle();
  if (chapterError) return { ok: false, code: 'unavailable' };
  if (!chapter || chapter.work_id !== input.workId) return { ok: false, code: 'not_found' };
  return { ok: true, blinded: chapter.admin_blinded === true, blindReason: chapter.admin_blinded ? chapter.admin_blind_reason ?? null : null };
}

export async function getReviewTargetState(
  supabase: SupabaseClient, input: { userId: string; workId: string; chapterId: string | null },
): Promise<ReviewTargetResult> {
  const parsed = targetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: 'not_found' };
  try {
    const target = await loadOwnedTarget(supabase, parsed.data);
    if (!target.ok) return target;
    let query = supabase.from('moderation_review_requests')
      .select('id, status, created_at, resolved_at')
      .eq('work_id', parsed.data.workId);
    query = parsed.data.chapterId === null ? query.is('chapter_id', null) : query.eq('chapter_id', parsed.data.chapterId);
    const { data, error } = await query.order('created_at', { ascending: false }).limit(1);
    if (error) return { ok: false, code: 'unavailable' };
    const row = ((data ?? []) as Record<string, unknown>[])[0];
    const status = row && ['open', 'maintained', 'unblinded'].includes(row.status as string)
      ? row.status as ReviewRequestStatus : null;
    return {
      ok: true,
      state: {
        blinded: target.blinded,
        blindReason: target.blindReason,
        latestRequest: row && status ? {
          id: String(row.id), status, createdAt: String(row.created_at ?? ''),
          resolvedAt: typeof row.resolved_at === 'string' ? row.resolved_at : null,
        } : null,
      },
    };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export type ReviewRequestErrorCode = keyof typeof REVIEW_ERRORS | WriteDenialCode;
export type ReviewRequestResult =
  | { ok: true; requestId: string }
  | { ok: false; code: ReviewRequestErrorCode; error: string };

const requestSchema = targetSchema.extend({
  message: z.string().trim().max(2000).nullable().optional(),
});

function reviewError(code: keyof typeof REVIEW_ERRORS): ReviewRequestResult {
  return { ok: false, code, error: REVIEW_ERRORS[code] };
}

/** Creates one open re-review request for an owned, currently blinded work or chapter. */
export async function requestReview(
  supabase: SupabaseClient,
  input: { userId: string; workId: string; chapterId: string | null; message?: string | null },
): Promise<ReviewRequestResult> {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) {
    return UUID.safeParse(input.userId).success && UUID.safeParse(input.workId).success
      ? reviewError('validation_failed') : reviewError('not_found');
  }
  // D-07 + 07-03 carry-forward: the guard runs before any DB call.
  const access = await checkWriteAccess(supabase, parsed.data.userId);
  if (!access.ok) {
    return {
      ok: false, code: access.code,
      error: access.error,
    };
  }
  try {
    const target = await loadOwnedTarget(supabase, parsed.data);
    if (!target.ok) return reviewError(target.code);
    if (!target.blinded) return reviewError('not_blinded');
    const message = parsed.data.message ? parsed.data.message : null;
    const { data, error } = await supabase.from('moderation_review_requests')
      .insert({
        requester_id: parsed.data.userId,
        work_id: parsed.data.workId,
        chapter_id: parsed.data.chapterId,
        message,
      })
      .select('id')
      .single();
    if (error) {
      if (error.code === '23505') return reviewError('duplicate');
      // RLS refusal: target changed (unblinded/ownership) between the check and the insert.
      if (error.code === '42501') return reviewError('not_found');
      return reviewError('unavailable');
    }
    return { ok: true, requestId: String((data as { id: string }).id) };
  } catch {
    return reviewError('unavailable');
  }
}

// ---------------------------------------------------------------------------
// Reader lock model (D-13/D-14). Pure; used by viewer, TOC and tests.
// ---------------------------------------------------------------------------
export type ViewerLockModel =
  | { kind: 'content'; showPurchase: false }
  | { kind: 'blinded'; title: string; reason: string | null; entitledNote: string | null; showPurchase: false }
  | { kind: 'purchase'; priceTier: number | null; showPurchase: true }
  | { kind: 'unavailable'; showPurchase: false };

export function viewerLockModel(
  chapter: Pick<PublicChapter, 'accessState' | 'content' | 'entitled' | 'blindScope' | 'blindReason' | 'priceTier'>,
): ViewerLockModel {
  switch (chapter.accessState) {
    case 'readable':
      return chapter.content !== null ? { kind: 'content', showPurchase: false } : { kind: 'unavailable', showPurchase: false };
    case 'blinded':
      return {
        kind: 'blinded', title: BLINDED_VIEWER_TITLE, reason: chapter.blindReason,
        entitledNote: chapter.entitled ? BLINDED_ENTITLED_NOTE : null, showPurchase: false,
      };
    case 'purchase_required':
      // An entitled reader is never asked to pay again; treat as unavailable (refresh).
      return chapter.entitled || chapter.priceTier === null
        ? { kind: 'unavailable', showPurchase: false }
        : { kind: 'purchase', priceTier: chapter.priceTier, showPurchase: true };
    default:
      return { kind: 'unavailable', showPurchase: false };
  }
}

export type TocRowBadge = 'review' | 'paid' | null;

/** D-14: blinded rows keep their number and show the review badge instead of the price lock. */
export function tocRowBadge(item: Pick<PublicChapterListItem, 'state' | 'blinded'>): TocRowBadge {
  if (item.blinded || item.state === 'blinded') return 'review';
  if (item.state === 'purchase_required') return 'paid';
  return null;
}
