/**
 * 32-04 (D-06·D-07): writer profile rules shared by the server action, the page and the form.
 * The DB (0066 trigger) is the real guard for the 14-day pen name limit; these helpers only keep
 * the screen and the error messages in step with it.
 */

export const PEN_NAME_MIN = 2;
export const PEN_NAME_MAX = 20;
export const BIO_MAX = 300;
export const PEN_NAME_LOCK_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export const PROFILE_COPY = {
  penNameHelp: '2~20자예요. 작가 페이지와 작품 상세에 표시돼요. 독자 닉네임과는 따로 쓰여요.',
  penNameLength: '2~20자로 입력해 주세요.',
  penNameDuplicate: '이미 사용 중인 필명입니다.',
  bioTooLong: `소개는 ${BIO_MAX}자까지 쓸 수 있어요.`,
  saveSuccess: '프로필을 저장했어요.',
  saveFailure: '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  confirmTitle: '작가 이름을 바꿀까요?',
  confirmBody: `바꾸면 ${PEN_NAME_LOCK_DAYS}일 동안 다시 바꿀 수 없어요.`,
  confirmAction: '작가 이름 바꾸기',
  cancel: '취소',
} as const;

export interface PenNameLock {
  locked: boolean;
  /** Rounded-up days left, at least 1 while locked. 0 when unlocked. */
  remainingDays: number;
  /** Less than 24 hours left. */
  lastDay: boolean;
}

/** Lock state from `pen_name_set_at` (null = never set / legacy = unlocked). */
export function penNameLock(setAt: string | Date | null | undefined, now: Date = new Date()): PenNameLock {
  if (!setAt) return { locked: false, remainingDays: 0, lastDay: false };
  const base = typeof setAt === 'string' ? new Date(setAt) : setAt;
  if (Number.isNaN(base.getTime())) return { locked: false, remainingDays: 0, lastDay: false };
  return lockUntil(new Date(base.getTime() + PEN_NAME_LOCK_DAYS * DAY_MS), now);
}

function lockUntil(availableAt: Date, now: Date): PenNameLock {
  const left = availableAt.getTime() - now.getTime();
  if (left <= 0) return { locked: false, remainingDays: 0, lastDay: false };
  return { locked: true, remainingDays: Math.max(1, Math.ceil(left / DAY_MS)), lastDay: left < DAY_MS };
}

/** The notice under a locked name input. */
export function penNameLockNotice(lock: PenNameLock): string | null {
  if (!lock.locked) return null;
  if (lock.lastDay) return `작가 이름은 ${PEN_NAME_LOCK_DAYS}일에 한 번만 바꿀 수 있어요. 내일부터 바꿀 수 있어요.`;
  return `작가 이름은 ${PEN_NAME_LOCK_DAYS}일에 한 번만 바꿀 수 있어요. ${lock.remainingDays}일 뒤에 다시 바꿀 수 있어요.`;
}

export function validatePenName(value: string): string | null {
  const length = value.trim().length;
  return length < PEN_NAME_MIN || length > PEN_NAME_MAX ? PROFILE_COPY.penNameLength : null;
}

export function validateBio(value: string): string | null {
  return value.length > BIO_MAX ? PROFILE_COPY.bioTooLong : null;
}

export type ProfileErrorField = 'penName' | 'bio' | null;

export interface DbErrorLike {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
}

/** Maps a profiles UPDATE error (0066 trigger, unique index) to the field and message to show. */
export function mapProfileSaveError(error: DbErrorLike, now: Date = new Date()): { field: ProfileErrorField; message: string } {
  const message = error.message ?? '';
  if (error.code === '23505') return { field: 'penName', message: PROFILE_COPY.penNameDuplicate };
  if (message.includes('pen_name_change_too_soon')) {
    const availableAt = error.hint ? new Date(error.hint) : null;
    const lock = availableAt && !Number.isNaN(availableAt.getTime())
      ? lockUntil(availableAt, now)
      : { locked: true, remainingDays: PEN_NAME_LOCK_DAYS, lastDay: false };
    const days = lock.locked ? lock.remainingDays : 1;
    return { field: 'penName', message: `${days}일 뒤에 바꿀 수 있어요.` };
  }
  if (message.includes('pen_name_invalid_length')) return { field: 'penName', message: PROFILE_COPY.penNameLength };
  return { field: null, message: PROFILE_COPY.saveFailure };
}
