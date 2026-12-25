import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { writerStartErrorCopy } from '@/lib/auth/form-error-codes';
import { submitWriterUpgrade } from './actions';
import { SiteHeader } from '@/components/layout/site-header';

export default async function WriteStartPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const errorCopy = writerStartErrorCopy((await searchParams).error);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md p-4 md:p-8">
      <h1 className="text-xl font-semibold mb-4">글쓰기 시작하기</h1>
      {errorCopy && <p role="alert" className="text-red-600 mb-2">{errorCopy}</p>}
      <form action={submitWriterUpgrade} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span>필명 (2~20자, 필수, 플랫폼 내 고유해야 함)</span>
          <input name="penName" required minLength={2} maxLength={20} className="border rounded px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span>소개글 (선택)</span>
          <textarea name="bio" className="border rounded px-3 py-2" />
        </label>
        <button type="submit" className="bg-black text-white rounded px-4 py-2">
          작가로 시작하기
        </button>
      </form>
      </main>
    </>
  );
}
