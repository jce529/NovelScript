import type { User } from '@supabase/supabase-js';

/**
 * Phase 25 (D-01·D-02·D-03·D-16): the single identity-verification contract for screens.
 *
 * Same rule as `public.user_is_verified` (0052): a google/kakao identity or a confirmed phone.
 * That SQL function is not executable by `authenticated` and 0051's `is_verified_account()` is not
 * on the shared DB yet, so screens compute it from the server `getUser()` result instead.
 * Never feed this a `getSession()` user: only `getUser()` is verified by the Auth server.
 * Email identities (and email confirmation) never count as verification.
 */

export type VerificationProvider = 'kakao' | 'google';

/** Display order: kakao first (Korean service default). */
export const VERIFICATION_PROVIDERS: readonly VerificationProvider[] = ['kakao', 'google'];

export type IdentityVerification = {
  verified: boolean;
  providers: VerificationProvider[];
};

type VerificationUser = Pick<User, 'identities' | 'phone_confirmed_at'>;

export function isVerificationProvider(value: unknown): value is VerificationProvider {
  return value === 'kakao' || value === 'google';
}

export function getIdentityVerification(user: VerificationUser | null | undefined): IdentityVerification {
  if (!user) return { verified: false, providers: [] };
  const linked = new Set((user.identities ?? []).map((identity) => identity.provider));
  const providers = VERIFICATION_PROVIDERS.filter((provider) => linked.has(provider));
  return { verified: providers.length > 0 || Boolean(user.phone_confirmed_at), providers };
}
