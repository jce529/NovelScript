import { redirect } from 'next/navigation';
import { ResetPasswordForm } from '@/components/auth/EmailAuthForms';
import { passwordChangeMode } from '@/lib/auth/password-check';
import { createClient } from '@/lib/supabase/server';

export default async function ResetPasswordPage() {
  // 재설정 메일 링크는 /auth/confirm이나 /auth/callback에서 세션으로 바뀐 뒤 여기로 온다.
  // 이미 로그인한 사람이 주소로 바로 들어오면 현재 비밀번호를 묻는다.
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/auth/forgot-password');
  const mode = await passwordChangeMode(supabase, data.user.id);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
      <h1 className="text-xl font-semibold">새 비밀번호 설정</h1>
      <ResetPasswordForm askCurrent={mode === 'current'} />
    </main>
  );
}
