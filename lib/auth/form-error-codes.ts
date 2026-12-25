/**
 * A-10: form errors that travel in the URL. Only the fixed codes below go into `?error=`, and the
 * screen turns them into copy. Any other value shows the generic copy, never the value itself.
 */
import type { UpgradeErrorCode } from '@/lib/auth/writer';
import { WRITE_FORBIDDEN_MESSAGE, WRITE_SUSPENDED_MESSAGE, WRITE_UNAVAILABLE_MESSAGE } from '@/lib/auth/write-access';

export const FORM_ERROR_FALLBACK = '처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

const COMPLETE_EMAIL_COPY = {
  invalid: '이메일 형식이 올바르지 않아요.',
  rate_limited: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  failed: FORM_ERROR_FALLBACK,
} as const;

export type CompleteEmailErrorCode = keyof typeof COMPLETE_EMAIL_COPY;

const WRITER_START_COPY: Record<UpgradeErrorCode, string> = {
  pen_name_length: '필명은 2자 이상 20자 이하로 입력해 주세요.',
  pen_name_taken: '이미 사용 중인 필명이에요. 다른 필명을 입력해 주세요.',
  already_writer: '이미 작가로 전환된 계정이에요.',
  failed: FORM_ERROR_FALLBACK,
  write_suspended: WRITE_SUSPENDED_MESSAGE,
  write_forbidden: WRITE_FORBIDDEN_MESSAGE,
  write_unavailable: WRITE_UNAVAILABLE_MESSAGE,
};

/** Same rule as sign-up (lib/auth/password-actions.ts): these depend on whether someone already uses the
 * address, so the screen shows the same notice as a sent mail instead of an error. */
const HIDDEN_EMAIL_CODES = new Set(['email_exists', 'user_already_exists', 'over_email_send_rate_limit']);
export const isHiddenEmailCode = (authCode: string | undefined) => HIDDEN_EMAIL_CODES.has(authCode ?? '');

export const COMPLETE_EMAIL_NOTICE =
  '등록할 수 있는 이메일이면 확인 메일을 보냈어요. 메일의 링크를 누르면 등록이 끝나요. 메일이 오지 않으면 다른 이메일로 다시 시도해 주세요.';

/** Maps a Supabase Auth `updateUser({ email })` error code to our code. */
export function completeEmailErrorCode(authCode: string | undefined): CompleteEmailErrorCode {
  switch (authCode) {
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalid';
    case 'over_request_rate_limit':
      return 'rate_limited';
    default:
      return 'failed';
  }
}

/** null when the URL has no error; `value` is an untrusted query value. */
function errorCopy(copy: Record<string, string>, value: unknown): string | null {
  if (value === undefined || value === '') return null;
  return typeof value === 'string' && Object.hasOwn(copy, value) ? copy[value] : FORM_ERROR_FALLBACK;
}

export const completeEmailErrorCopy = (value: unknown) => errorCopy(COMPLETE_EMAIL_COPY, value);
export const writerStartErrorCopy = (value: unknown) => errorCopy(WRITER_START_COPY, value);
