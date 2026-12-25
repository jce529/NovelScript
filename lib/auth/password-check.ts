import 'server-only';
import { createClient as createSupabaseClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * A-20: 비밀번호를 바꾸기 전에 무엇을 확인할지 정한다.
 *   - `recovery`: 재설정 메일로 방금 들어온 세션. 현재 비밀번호를 묻지 않는다.
 *   - `current`: 비밀번호가 있는 계정. 현재 비밀번호를 확인한다.
 *   - `set`: 카카오·구글만 써서 비밀번호가 없는 계정. 물어볼 비밀번호가 없다.
 */
export type PasswordChangeMode = 'recovery' | 'current' | 'set';

/** 메일 링크로 들어온 뒤 현재 비밀번호 없이 바꿀 수 있는 시간. */
export const RECOVERY_WINDOW_SECONDS = 30 * 60;

/** Auth 서버가 서명한 JWT의 `amr`만 믿는다. 재설정 링크는 `otp`(token_hash) 또는 `recovery`(code)로 남고
 * 비밀번호·소셜 로그인은 다른 값이다. 시각은 세션을 갱신해도 처음 인증한 때 그대로다. */
export function isRecentMailLinkSession(amr: unknown, nowSeconds = Date.now() / 1000): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((entry) => {
    if (typeof entry !== 'object' || entry === null) return false;
    const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown };
    return (method === 'otp' || method === 'recovery')
      && typeof timestamp === 'number'
      && nowSeconds - timestamp <= RECOVERY_WINDOW_SECONDS;
  });
}

/** 카카오·구글만 써서 비밀번호가 없는 계정이면 false, 확인하지 못하면 null. */
export async function accountHasPassword(userId: string): Promise<boolean | null> {
  const { data, error } = await createAdminClient().rpc('account_has_password', { p_user_id: userId });
  if (error) console.error('[auth/password] account_has_password failed', error.code);
  return error || typeof data !== 'boolean' ? null : data;
}

/** 비밀번호가 있는지 확인하지 못하면 있는 것으로 본다(확인을 건너뛰지 않는다). */
export async function passwordChangeMode(supabase: SupabaseClient, userId: string): Promise<PasswordChangeMode> {
  const { data } = await supabase.auth.getClaims();
  if (data?.claims.sub === userId && isRecentMailLinkSession(data.claims.amr)) return 'recovery';

  return (await accountHasPassword(userId)) === false ? 'set' : 'current';
}

export type PasswordCheckResult = 'ok' | 'wrong' | 'limited' | 'failed';

/** 현재 비밀번호를 Auth 서버에 확인한다. 쿠키와 이어지지 않은 일회용 클라이언트를 쓰므로 지금 세션은 그대로다. */
export async function checkCurrentPassword(user: Pick<User, 'id' | 'email'>, password: string): Promise<PasswordCheckResult> {
  if (!user.email) return 'failed';
  const { data: allowed, error: claimError } = await createAdminClient().rpc('claim_password_check', { p_user_id: user.id });
  if (claimError) {
    console.error('[auth/password] claim_password_check failed', claimError.code);
    return 'failed';
  }
  if (allowed !== true) return 'limited';

  const verifier = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  );
  const { data, error } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (error) {
    if (error.code === 'invalid_credentials') return 'wrong';
    return error.code === 'over_request_rate_limit' ? 'limited' : 'failed';
  }
  // 확인용 세션만 지운다. 기본값(global)은 사용자의 모든 세션을 끊는다.
  await verifier.auth.signOut({ scope: 'local' }).catch(() => {});
  return data.user?.id === user.id ? 'ok' : 'failed';
}
