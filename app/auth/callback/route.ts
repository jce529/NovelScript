import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { needsEmailCompletion } from '@/lib/auth/email-guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { isAccountActive, softDeleteAccount } from '@/lib/auth/account';
import { safeReturnPath } from '@/lib/auth/redirect';
import {
  alreadyLinkedPath,
  classifyLinkError,
  linkReturnPath,
  parseLinkProvider,
  withLinkResult,
} from '@/lib/auth/identity-link';
import { getIdentityVerification } from '@/lib/auth/verification';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');

  if (searchParams.get('intent') === 'link') return linkCallback(searchParams, origin);

  const next = safeReturnPath(searchParams.get('next'));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      // BUG-01: 예전 방식으로 deleted_at만 찍힌 채 auth가 남은 계정이면, 여기서 탈퇴를 마무리
      // (멱등)하고 세션을 버린다. 다음 로그인부터는 새 계정으로 가입된다.
      const { data: profile } = await supabase.from('profiles').select('deleted_at').eq('id', data.user.id).maybeSingle();
      if (profile && !isAccountActive(profile)) {
        await softDeleteAccount(createAdminClient(), data.user.id).catch(() => {});
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=account_deleted`);
      }
      if (needsEmailCompletion(data.user)) {
        return NextResponse.redirect(`${origin}/auth/complete-email`);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/auth/auth-code-error`);
}

/**
 * Phase 25: return from `linkIdentity`. Every query value is untrusted: `next` is re-validated,
 * `provider` is allow-listed and provider error text is never reflected into the redirect.
 * Errors arrive without `code`, so they are classified before any code exchange.
 */
async function linkCallback(searchParams: URLSearchParams, origin: string) {
  const next = linkReturnPath(searchParams.get('next'));
  const provider = parseLinkProvider(searchParams.get('provider'));
  const failure = classifyLinkError({ error: searchParams.get('error'), error_code: searchParams.get('error_code') });

  if (failure === 'already_linked') {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    // GoTrue also answers identity_already_exists when the identity is already on THIS account:
    // that is not a conflict, just go back.
    if (provider && getIdentityVerification(data.user).providers.includes(provider)) {
      return NextResponse.redirect(`${origin}${withLinkResult(next, null)}`);
    }
    if (provider) return NextResponse.redirect(`${origin}${alreadyLinkedPath(next, provider)}`);
    return NextResponse.redirect(`${origin}${withLinkResult(next, { identity_error: 'failed' })}`);
  }
  if (failure) return NextResponse.redirect(`${origin}${withLinkResult(next, { identity_error: failure })}`);

  const code = searchParams.get('code');
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const { data: profile } = await supabase.from('profiles').select('deleted_at').eq('id', data.user.id).maybeSingle();
      if (profile && !isAccountActive(profile)) {
        await softDeleteAccount(createAdminClient(), data.user.id).catch(() => {});
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=account_deleted`);
      }
      if (needsEmailCompletion(data.user)) {
        return NextResponse.redirect(`${origin}/auth/complete-email`);
      }
      return NextResponse.redirect(`${origin}${withLinkResult(next, { identity: 'linked' })}`);
    }
  }

  return NextResponse.redirect(`${origin}${withLinkResult(next, { identity_error: 'failed' })}`);
}
