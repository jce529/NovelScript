import { ForgotPasswordForm } from '@/components/auth/EmailAuthForms';

export default function ForgotPasswordPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
      <h1 className="text-xl font-semibold">비밀번호 찾기</h1>
      <ForgotPasswordForm />
    </main>
  );
}
