'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isAccountActive, softDeleteAccount } from '@/lib/auth/account';
import { safeReturnPath } from '@/lib/auth/redirect';
import { pathAfterLogin } from '@/lib/legal/consent';
import { checkCurrentPassword, passwordChangeMode } from '@/lib/auth/password-check';
import {
  mapAuthError,
  normalizeEmail,
  validateEmail,
  validateNewPassword,
  type AuthFormState,
} from '@/lib/auth/email-password';

const HIDDEN_SIGNUP_CODES = new Set(['user_already_exists', 'email_exists', 'over_email_send_rate_limit']);
const SIGNUP_NOTICE =
  '가입할 수 있는 이메일이면 인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요. 메일이 오지 않으면 이미 가입한 이메일일 수 있으니 로그인하거나 비밀번호를 재설정해 주세요.';
const RESET_NOTICE =
  '가입된 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요. 메일이 오지 않으면 잠시 후 다시 요청해 주세요.';

const PASSWORD_CHECK_ERROR = {
  wrong: '현재 비밀번호가 올바르지 않아요.',
  limited: '비밀번호 확인을 너무 많이 시도했어요. 잠시 후 다시 시도하거나 재설정 메일을 받아 주세요.',
  failed: '현재 비밀번호를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
} as const;

async function requestOrigin(): Promise<string> {
  const h = await headers();
  const origin = h.get('origin');
  if (origin) return origin;
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

function callbackUrl(origin: string, next: string): string {
  return `${origin}/auth/callback${next === '/' ? '' : `?${new URLSearchParams({ next })}`}`;
}

export async function signInWithPasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get('email'));
  const password = String(formData.get('password') ?? '');
  const next = safeReturnPath(String(formData.get('next') ?? ''));
  if (validateEmail(email) || !password) return { error: '이메일과 비밀번호를 입력해 주세요.' };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: mapAuthError(error ?? {}) };

  // 소셜 콜백과 같은 정책: 탈퇴 표시만 남은 계정이면 마무리하고 세션을 버린다.
  const { data: profile } = await supabase.from('profiles').select('deleted_at').eq('id', data.user.id).maybeSingle();
  if (profile && !isAccountActive(profile)) {
    await softDeleteAccount(createAdminClient(), data.user.id).catch(() => {});
    await supabase.auth.signOut();
    redirect('/login?error=account_deleted');
  }

  redirect(await pathAfterLogin(supabase, data.user.id, next));
}

export async function signUpWithPasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get('email'));
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  const next = safeReturnPath(String(formData.get('next') ?? ''));
  const invalid = validateEmail(email) ?? validateNewPassword(password, confirm);
  if (invalid) return { error: invalid };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: callbackUrl(await requestOrigin(), next) },
  });
  // 가입 여부는 알려 주지 않는다. 이미 가입된 이메일은 설정에 따라 오류로 오거나 가짜 사용자로 온다.
  // 이메일별 발송 제한은 메일을 실제로 보내는(아직 가입이 끝나지 않은) 주소에만 걸리므로 이것도 드러내지 않는다.
  if (error && !HIDDEN_SIGNUP_CODES.has(error.code ?? '')) return { error: mapAuthError(error) };

  // 프로젝트가 이메일 확인을 끈 경우 세션이 바로 온다.
  if (data.session) redirect(await pathAfterLogin(supabase, data.session.user.id, next));
  return { notice: SIGNUP_NOTICE };
}

export async function requestPasswordResetAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get('email'));
  const invalid = validateEmail(email);
  if (invalid) return { error: invalid };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: callbackUrl(await requestOrigin(), '/auth/reset-password'),
  });
  // over_request_rate_limit은 이메일과 상관없이 걸린다. 나머지 오류는 가입된 이메일에만 나는 것이 있어 보여 주지 않는다.
  if (error?.code === 'over_request_rate_limit') return { error: mapAuthError(error) };
  if (error) console.error('[auth/password] reset mail failed', error.code);
  return { notice: RESET_NOTICE };
}

export async function updatePasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  const invalid = validateNewPassword(password, confirm);
  if (invalid) return { error: invalid };

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: '재설정 링크가 만료됐어요. 메일을 다시 요청해 주세요.' };

  const mode = await passwordChangeMode(supabase, userData.user.id);
  let current: string | undefined;
  if (mode === 'current') {
    // 화면을 연 뒤 재설정 링크의 유효 시간이 지나면 현재 비밀번호 칸이 없는 채로 온다.
    if (!formData.has('current')) return { error: '재설정 링크가 만료됐어요. 메일을 다시 요청해 주세요.' };
    current = String(formData.get('current') ?? '');
    if (!current) return { error: '현재 비밀번호를 입력해 주세요.' };
    const checked = await checkCurrentPassword(userData.user, current);
    if (checked !== 'ok') return { error: PASSWORD_CHECK_ERROR[checked] };
  }

  const { error } = await supabase.auth.updateUser({ password, ...(current ? { current_password: current } : {}) });
  if (error) return { error: mapAuthError(error) };
  redirect('/');
}
