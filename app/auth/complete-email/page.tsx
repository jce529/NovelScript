import Link from 'next/link';
import { COMPLETE_EMAIL_NOTICE, completeEmailErrorCopy } from '@/lib/auth/form-error-codes';
import { submitEmail } from './actions';

export default async function CompleteEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; sent?: string | string[] }>;
}) {
  const query = await searchParams;
  const errorCopy = completeEmailErrorCopy(query.error);
  const sent = !errorCopy && query.sent === '1';

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
      <h1 className="text-xl font-semibold">이메일을 입력해주세요</h1>
      <p className="text-gray-500 max-w-sm text-center">
        카카오 계정에서 이메일 정보를 받아오지 못했어요. 서비스를 이용하려면 이메일을 등록해 주세요.
      </p>
      {errorCopy && <p role="alert" className="text-red-600">{errorCopy}</p>}
      {sent && <p role="status" className="max-w-sm text-center text-sm">{COMPLETE_EMAIL_NOTICE}</p>}
      <form action={submitEmail} className="flex flex-col gap-2">
        <input type="email" name="email" required placeholder="you@example.com" className="border rounded px-3 py-2" />
        <button type="submit" className="bg-black text-white rounded px-4 py-2">확인</button>
      </form>
      {sent && <Link href="/settings/account" className="inline-flex min-h-11 items-center text-sm underline">계정 설정으로 가기</Link>}
    </main>
  );
}
