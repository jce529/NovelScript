import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConfirmMailLinkForm } from '@/components/auth/ConfirmMailLinkForm';
import { mailLinkErrorPath, nextFromRedirectTo, parseMailLink } from '@/lib/auth/mail-link';

export const metadata: Metadata = { robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 메일 링크가 여는 화면. 메일 보안 검사나 미리보기가 GET만으로 일회용 토큰을 쓰지 않도록
 * 여기서는 확인 버튼만 보여 주고, 실제 확인은 버튼을 누를 때(POST) 한다. */
export default async function ConfirmMailLinkPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const link = parseMailLink(params.token_hash, params.type);
  if (!link) redirect(mailLinkErrorPath('invalid', params.type === 'recovery'));

  const recovery = link.type === 'recovery';
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
      <h1 className="text-xl font-semibold">{recovery ? '비밀번호 재설정' : '이메일 인증'}</h1>
      <p className="text-sm text-muted-foreground">
        {recovery ? '버튼을 누르면 새 비밀번호를 정할 수 있어요.' : '버튼을 누르면 인증이 끝나고 로그인돼요.'}
      </p>
      <ConfirmMailLinkForm link={link} next={nextFromRedirectTo(params.redirect_to)} />
    </main>
  );
}
