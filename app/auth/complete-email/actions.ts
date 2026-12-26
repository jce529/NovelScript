'use server';

import { redirect } from 'next/navigation';
import { completeEmailErrorCode, isHiddenEmailCode } from '@/lib/auth/form-error-codes';
import { createClient } from '@/lib/supabase/server';

export async function submitEmail(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  if (!email || !email.includes('@')) {
    redirect('/auth/complete-email?error=invalid');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({ email });
  // 다른 사람이 쓰는 이메일인지는 알려 주지 않는다.
  if (error && !isHiddenEmailCode(error.code)) {
    redirect(`/auth/complete-email?error=${completeEmailErrorCode(error.code)}`);
  }

  // 프로젝트가 이메일 확인을 끈 경우 바로 등록된다.
  if (data.user?.email?.toLowerCase() === email.toLowerCase()) redirect('/settings/account');
  redirect('/auth/complete-email?sent=1');
}
