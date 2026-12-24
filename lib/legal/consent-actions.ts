'use server';

import { redirect } from 'next/navigation';
import { safeReturnPath } from '@/lib/auth/redirect';
import { createClient } from '@/lib/supabase/server';
import { needsConsent, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal/consent';
import { consentPath } from '@/lib/legal/routes';

export interface ConsentFormState {
  error?: string;
}

const SAVE_ERROR = '동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';

export async function getConsentRequiredAction(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return data.user ? await needsConsent(supabase, data.user.id) : false;
  } catch {
    return false;
  }
}

export async function acceptConsentAction(_prev: ConsentFormState, formData: FormData): Promise<ConsentFormState> {
  const next = safeReturnPath(String(formData.get('next') ?? ''));
  if (!['age', 'terms', 'privacy'].every((name) => formData.get(name) === 'on')) {
    return { error: '필수 항목을 모두 확인해 주세요.' };
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/login?${new URLSearchParams({ next: consentPath(next) })}`);

  const { error } = await supabase.rpc('accept_terms', {
    p_terms_version: TERMS_VERSION,
    p_privacy_version: PRIVACY_VERSION,
    p_age_confirmed: true,
  });
  if (error) return { error: SAVE_ERROR };
  redirect(next);
}

export async function declineConsentAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}
