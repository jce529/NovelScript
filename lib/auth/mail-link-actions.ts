'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { AuthFormState } from '@/lib/auth/email-password';
import { finishLogin } from '@/lib/auth/finish-login';
import { mailLinkErrorPath, parseMailLink, RESET_PASSWORD_PATH } from '@/lib/auth/mail-link';
import { safeReturnPath } from '@/lib/auth/redirect';

const RETRY: AuthFormState = { error: '지금은 확인하지 못했어요. 잠시 후 다시 눌러 주세요.' };
const DEAD_LINK_CODES = new Set(['otp_expired', 'user_not_found', 'validation_failed']);

/** 메일 링크의 일회용 토큰을 세션으로 바꾼다. PKCE 쿠키가 필요 없어 어느 브라우저에서나 된다.
 * 토큰은 로그나 오류 문구에 남기지 않는다. */
export async function confirmMailLinkAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const link = parseMailLink(formData.get('token_hash'), formData.get('type'));
  if (!link) redirect(mailLinkErrorPath('invalid', formData.get('type') === 'recovery'));

  const recovery = link.type === 'recovery';
  const next = recovery ? RESET_PASSWORD_PATH : safeReturnPath(String(formData.get('next') ?? ''));

  const supabase = await createClient();
  const result = await supabase.auth
    .verifyOtp({ type: link.type, token_hash: link.tokenHash })
    .catch(() => null);
  if (!result) return RETRY;

  const { data, error } = result;
  if (error && DEAD_LINK_CODES.has(error.code ?? '')) redirect(mailLinkErrorPath('expired', recovery));
  if (error || !data.user || !data.session) return RETRY;

  redirect(await finishLogin(supabase, data.user, next));
}
