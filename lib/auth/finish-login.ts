import type { SupabaseClient, User } from '@supabase/supabase-js';
import { isAccountActive, softDeleteAccount } from '@/lib/auth/account';
import { needsEmailCompletion } from '@/lib/auth/email-guard';
import { pathAfterLogin } from '@/lib/legal/consent';
import { createAdminClient } from '@/lib/supabase/admin';

/** 새 세션이 생긴 직후의 공통 정책. 이동할 경로를 돌려준다. `next`는 이미 검증된 값이어야 한다. */
export async function finishLogin(supabase: SupabaseClient, user: User, next: string): Promise<string> {
  // BUG-01: 예전 방식으로 deleted_at만 찍힌 채 auth가 남은 계정이면, 여기서 탈퇴를 마무리
  // (멱등)하고 세션을 버린다. 다음 로그인부터는 새 계정으로 가입된다.
  const { data: profile } = await supabase.from('profiles').select('deleted_at').eq('id', user.id).maybeSingle();
  if (profile && !isAccountActive(profile)) {
    await softDeleteAccount(createAdminClient(), user.id).catch(() => {});
    await supabase.auth.signOut();
    return '/login?error=account_deleted';
  }
  if (needsEmailCompletion(user)) return '/auth/complete-email';
  return pathAfterLogin(supabase, user.id, next);
}
