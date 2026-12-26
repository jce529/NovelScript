import Link from 'next/link';
import { DeleteAccountButton } from '@/app/account/DeleteAccountButton';
import { IdentityVerificationSection } from '@/components/account/IdentityVerificationSection';
import { getSettingsViewer } from '@/lib/settings/viewer';
import { getIdentityVerification } from '@/lib/auth/verification';
import { accountHasPassword } from '@/lib/auth/password-check';
import { linkReturnPath, readAlreadyLinked } from '@/lib/auth/identity-link';
import { ACCOUNT_COPY, LOGIN_METHOD_LABEL, loginMethod, maskEmail } from '@/lib/settings/account-info';

const CARD = 'rounded-lg border border-border bg-card p-4 md:p-6';
const H2 = 'text-xl font-semibold leading-snug';
const ROW = 'flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4';
const DT = 'w-28 shrink-0 text-sm font-semibold text-muted-foreground';
const LINK_BUTTON = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * 32-03 (D-02·D-03·D-08·D-10·D-14): 내 계정, shared by readers and writers. Login method, masked
 * email, the reader nickname (read-only) and account deletion. No AI key summary here (D-14).
 *
 * Phase 25 (D-04·D-07, user decision 2026-12-17): the 본인 확인 section sits right below the login
 * account card and replaces the hub's verification row, so the status shows in one place. `next`
 * is the validated start screen the link flow returns to (default: this screen).
 */
export default async function AccountSettingsPage({ searchParams }: { searchParams?: Promise<SearchParams> } = {}) {
  const query: SearchParams = (await searchParams) ?? {};
  const first = (key: string) => {
    const value = query[key];
    return (Array.isArray(value) ? value[0] : value) ?? null;
  };

  const { supabase, user, role } = await getSettingsViewer();
  const isWriter = role === 'writer';

  const [{ data: profile }, { data: wallet }, works, hasPassword] = await Promise.all([
    supabase.from('profiles').select('reader_nickname').eq('id', user.id).maybeSingle(),
    supabase.from('wallets').select('balance').eq('id', user.id).maybeSingle(),
    isWriter
      ? supabase.from('works').select('id', { count: 'exact', head: true }).eq('owner_id', user.id).is('deleted_at', null)
      : Promise.resolve({ count: 0 }),
    accountHasPassword(user.id),
  ]);

  const verification = getIdentityVerification(user);
  const returnTo = linkReturnPath(first('next'));
  const alreadyLinkedProvider = readAlreadyLinked({ get: first });
  const nickname = !isWriter ? profile?.reader_nickname ?? null : null;

  return (
    <>
      {!isWriter && (
        <section aria-labelledby="writer-start-heading" className={CARD}>
          <h2 id="writer-start-heading" className={H2}>작가로 시작하기</h2>
          <p className="mt-1 text-sm text-muted-foreground">{ACCOUNT_COPY.writerStart}</p>
          <Link href="/write/start" className={`${LINK_BUTTON} mt-4 border border-border hover:bg-muted`}>글쓰기 시작하기</Link>
        </section>
      )}

      <section aria-labelledby="login-account-heading" className={CARD}>
        <h2 id="login-account-heading" className={H2}>로그인 계정</h2>
        <dl className="mt-2 divide-y divide-border">
          <div className={ROW}>
            <dt className={DT}>로그인 방식</dt>
            <dd className="text-base">{LOGIN_METHOD_LABEL[loginMethod(user)]}</dd>
          </div>
          <div className={ROW}>
            <dt className={DT}>이메일</dt>
            <dd className="min-w-0 break-all text-base">{maskEmail(user.email)}</dd>
          </div>
          {hasPassword && (
            <div className={ROW}>
              <dt className={DT}>비밀번호</dt>
              <dd className="text-base">
                <Link href="/auth/reset-password" className="-my-2.5 inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  비밀번호 변경
                </Link>
              </dd>
            </div>
          )}
          {nickname && (
            <div className={ROW}>
              <dt className={DT}>독자 닉네임</dt>
              <dd className="flex min-w-0 flex-col gap-1">
                <span className="text-base">{nickname}</span>
                <span className="text-sm text-muted-foreground">{ACCOUNT_COPY.nicknameNotice}</span>
              </dd>
            </div>
          )}
        </dl>
      </section>

      <IdentityVerificationSection
        verification={verification}
        isWriter={isWriter}
        returnTo={returnTo}
        alreadyLinkedProvider={alreadyLinkedProvider}
        className={CARD}
      />

      <section aria-labelledby="delete-account-heading" className={CARD}>
        <h2 id="delete-account-heading" className={H2}>계정 탈퇴</h2>
        <p className="mt-1 text-sm text-muted-foreground">탈퇴하면 되돌릴 수 없어요.</p>
        <div className="mt-2">
          <DeleteAccountButton
            isWriter={isWriter}
            worksCount={works.count ?? 0}
            balance={Number(wallet?.balance ?? 0)}
          />
        </div>
      </section>
    </>
  );
}
