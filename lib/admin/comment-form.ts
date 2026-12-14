import {
  ACCOUNT_SUSPENSION_DAYS,
  COMMENT_PUBLIC_REASON_MAX,
  COMMENT_REASON_MAX,
  COMMENT_SUSPENSION_DAYS,
  type CommentModerationAction,
} from '@/lib/admin/comment-types';
import type { AdminResult } from '@/lib/admin/types';

/**
 * Pure rules of the admin comment moderation form (CMT-05, D-11). The form shows five
 * choices; the permanent duration preset turns the choice into its own *_permanent_suspend
 * action. Durations are presets only - the server returns the authoritative end time.
 */

export type CommentActionChoice = 'hide' | 'warn' | 'comment_suspend' | 'account_suspend' | 'dismiss';
export type CommentDurationChoice = 1 | 7 | 30 | 'permanent';

export const REASON_REQUIRED = '조치 사유를 입력해 주세요.';
export const STALE_MESSAGE = '다른 관리자가 이 항목을 변경했습니다. 새로고침 후 확인해 주세요.';
export const SELF_SANCTION_MESSAGE = '자기 자신은 제재할 수 없어요.';
export const ESTIMATE_NOTE = '추정값입니다. 확정 종료 시각은 적용 결과에 표시됩니다.';

export const COMMENT_ACTION_CHOICES: { value: CommentActionChoice; label: string; submit: string }[] = [
  { value: 'hide', label: '댓글 숨김', submit: '댓글 숨김 확정' },
  { value: 'warn', label: '경고', submit: '경고 전달' },
  { value: 'comment_suspend', label: '댓글 정지', submit: '댓글 정지 적용' },
  { value: 'account_suspend', label: '계정 정지', submit: '계정 정지 적용' },
  { value: 'dismiss', label: '기각', submit: '신고 기각' },
];

export const CONFIRM_EFFECTS: Record<CommentActionChoice, string> = {
  hide: '이 댓글을 숨깁니다. 답글은 유지되고 작성자에게 사유가 전달돼요.',
  warn: '작성자에게 경고와 공개 사유가 알림으로 전달돼요.',
  comment_suspend: '이 사용자의 댓글 작성만 제한합니다. 집필·구매·열람은 유지됩니다.',
  account_suspend: '이 사용자의 쓰기 활동을 제한합니다. 기존 구매 콘텐츠 열람은 유지됩니다.',
  dismiss: '선택한 신고를 기각합니다. 댓글과 작성자에게는 아무 조치도 하지 않아요.',
};

export const DESTRUCTIVE_CHOICES: ReadonlySet<CommentActionChoice> = new Set([
  'hide',
  'comment_suspend',
  'account_suspend',
]);

export function durationChoices(choice: CommentActionChoice): readonly CommentDurationChoice[] {
  if (choice === 'comment_suspend') return [...COMMENT_SUSPENSION_DAYS, 'permanent'];
  if (choice === 'account_suspend') return [...ACCOUNT_SUSPENSION_DAYS, 'permanent'];
  return [];
}

export function durationLabel(value: CommentDurationChoice): string {
  return value === 'permanent' ? '영구' : `${value}일`;
}

/** Maps the form state to the server action name and preset day count (null when none). */
export function resolveCommand(
  choice: CommentActionChoice,
  duration: CommentDurationChoice | null
): { action: CommentModerationAction; durationDays: number | null } | null {
  switch (choice) {
    case 'hide':
    case 'warn':
    case 'dismiss':
      return { action: choice, durationDays: null };
    case 'comment_suspend':
    case 'account_suspend': {
      if (duration === null || !durationChoices(choice).includes(duration)) return null;
      if (duration === 'permanent') {
        return {
          action: choice === 'comment_suspend' ? 'comment_permanent_suspend' : 'account_permanent_suspend',
          durationDays: null,
        };
      }
      return { action: choice, durationDays: duration };
    }
  }
}

const DAY_MS = 86_400_000;

/** Estimated end (UTC ISO) for a preset captured at baseTime; null for permanent or none. */
export function estimateEndsAt(duration: CommentDurationChoice | null, baseTime: number | null): string | null {
  if (duration === null || duration === 'permanent' || baseTime === null || !Number.isFinite(baseTime)) return null;
  return new Date(baseTime + duration * DAY_MS).toISOString();
}

/** Internal and public reasons are mandatory for every action except dismiss. */
export function reasonRequired(choice: CommentActionChoice): boolean {
  return choice !== 'dismiss';
}

export type CommentFormField = 'reason' | 'publicReason' | 'duration';
export type CommentFormErrors = Partial<Record<CommentFormField, string>>;

export function validateCommentForm(input: {
  choice: CommentActionChoice;
  duration: CommentDurationChoice | null;
  reason: string;
  publicReason: string;
}): CommentFormErrors {
  const errors: CommentFormErrors = {};
  const reason = input.reason.trim();
  const publicReason = input.publicReason.trim();
  if (reasonRequired(input.choice)) {
    if (!reason) errors.reason = REASON_REQUIRED;
    if (!publicReason) errors.publicReason = REASON_REQUIRED;
  }
  if (reason.length > COMMENT_REASON_MAX) errors.reason = `내부 사유는 ${COMMENT_REASON_MAX}자까지 쓸 수 있어요.`;
  if (publicReason.length > COMMENT_PUBLIC_REASON_MAX) {
    errors.publicReason = `공개 사유는 ${COMMENT_PUBLIC_REASON_MAX}자까지 쓸 수 있어요.`;
  }
  if (durationChoices(input.choice).length > 0 && input.duration === null) {
    errors.duration = '정지 기간을 선택해 주세요.';
  }
  return errors;
}

export type CommentFormStatus =
  | { kind: 'idle' }
  | { kind: 'stale' }
  | { kind: 'error'; message: string };

export function describeCommentFailure(result: Extract<AdminResult<unknown>, { ok: false }>): CommentFormStatus {
  switch (result.error) {
    case 'stale_target':
    case 'conflict':
      return { kind: 'stale' };
    case 'not_found':
      return { kind: 'error', message: '대상을 찾을 수 없거나 권한이 없습니다.' };
    case 'reason_required':
      return { kind: 'error', message: REASON_REQUIRED };
    case 'validation_failed':
      return { kind: 'error', message: '입력 내용을 확인해 주세요.' };
    case 'self_sanction_forbidden':
      return { kind: 'error', message: SELF_SANCTION_MESSAGE };
    default:
      return { kind: 'error', message: '처리하지 못했습니다. 다시 시도해 주세요.' };
  }
}
