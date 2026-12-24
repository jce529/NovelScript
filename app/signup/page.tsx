import { SignUpForm } from '@/components/auth/EmailAuthForms';
import { safeReturnPath } from '@/lib/auth/redirect';

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
      <h1 className="text-xl font-semibold">이메일로 가입</h1>
      <SignUpForm next={safeReturnPath(next)} />
    </main>
  );
}
