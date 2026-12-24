import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConsentForm } from '@/components/legal/consent-form';
import { safeReturnPath } from '@/lib/auth/redirect';
import { needsConsent } from '@/lib/legal/consent';
import { consentPath } from '@/lib/legal/routes';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: '가입 동의', robots: { index: false, follow: false } };

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next: raw } = await searchParams;
  const next = safeReturnPath(typeof raw === 'string' ? raw : null);

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/login?${new URLSearchParams({ next: consentPath(next) })}`);
  if (!(await needsConsent(supabase, data.user.id))) redirect(next);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-4 py-8">
      <h1 className="text-xl font-semibold">가입을 마무리해 주세요</h1>
      <p className="text-sm leading-relaxed break-keep">
        서비스를 이용하려면 아래 내용에 동의해야 해요. 지금 문서는 법률 검토 전 초안이고, 확정되면 다시 안내할게요.
      </p>
      <ConsentForm next={next} />
    </main>
  );
}
