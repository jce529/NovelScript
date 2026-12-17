import type { User } from '@supabase/supabase-js';
import { getIdentityVerification } from '@/lib/auth/verification';

/**
 * 32-03 (D-08): what the shared account screen shows about the signed-in user, derived from the
 * session user only. Verification uses the same rule as `user_is_verified` (0052): a google/kakao
 * identity or a confirmed phone. That function is not executable by authenticated, so the screen
 * reads the session user (Phase 25 D-16: the screen must work without 0051).
 */

export type LoginMethod = 'email' | 'kakao' | 'google';

export const LOGIN_METHOD_LABEL: Record<LoginMethod, string> = {
  email: '이메일',
  kakao: '카카오',
  google: '구글',
};

type SessionUser = Pick<User, 'email' | 'app_metadata' | 'identities' | 'phone_confirmed_at'>;

export function loginMethod(user: SessionUser): LoginMethod {
  const provider = String(user.app_metadata?.provider ?? 'email');
  return provider === 'kakao' || provider === 'google' ? provider : 'email';
}

/** `ab***@gmail.com`; `-` without an email. The local part keeps at most 2 leading characters. */
export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return '-';
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${keep}***@${domain}`;
}

/** Phase 25: delegates to the single contract in `lib/auth/verification.ts`. */
export function isVerifiedUser(user: SessionUser): boolean {
  return getIdentityVerification(user).verified;
}

/** Phase 25 screen address. null until Phase 25 ships: the `본인 확인하기` button is not rendered. */
export const VERIFY_IDENTITY_HREF: string | null = null;

export const ACCOUNT_COPY = {
  unverifiedNotice: '미확인 계정은 유료 회차 발행·랭킹 집계에서 빠져요.',
  nicknameNotice: '독자 닉네임은 나중에 계정 설정에서 바꿀 수 있어요.',
  writerStart: '작품을 쓰고 싶다면 작가로 시작해 보세요.',
} as const;

/** The only query keys the old account URL forwards to `/settings/account` (Phase 25 OAuth return). */
export const ACCOUNT_REDIRECT_KEYS = ['next', 'identity', 'identity_error', 'provider'] as const;

export function accountRedirectTarget(searchParams: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  for (const key of ACCOUNT_REDIRECT_KEYS) {
    const value = searchParams[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') query.set(key, first);
  }
  const qs = query.toString();
  return qs ? `/settings/account?${qs}` : '/settings/account';
}

export const DELETE_CONFIRM_PHRASE = '탈퇴';

/** Exact `탈퇴` after trimming surrounding whitespace. */
export function isDeleteConfirmation(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === DELETE_CONFIRM_PHRASE;
}
