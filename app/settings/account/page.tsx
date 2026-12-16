import Link from 'next/link';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DeleteAccountButton } from '@/app/account/DeleteAccountButton';
import { getSettingsViewer } from '@/lib/settings/viewer';
import {
  ACCOUNT_COPY,
  LOGIN_METHOD_LABEL,
  VERIFY_IDENTITY_HREF,
  isVerifiedUser,
  loginMethod,
  maskEmail,
} from '@/lib/settings/account-info';

const CARD = 'rounded-lg border border-border bg-card p-4 md:p-6';
const H2 = 'text-xl font-semibold leading-snug';
const ROW = 'flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4';
const DT = 'w-28 shrink-0 text-sm font-semibold text-muted-foreground';
const LINK_BUTTON = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * 32-03 (D-02·D-03·D-08·D-10·D-14): 내 계정, shared by readers and writers. Login method, masked
 * email, verification status (no button until Phase 25 ships), the reader nickname (read-only)
 * and account deletion. No AI key summary here (D-14).
 */
export default async function AccountSettingsPage() {
  const { supabase, user, role } = await getSettingsViewer();
  const isWriter = role === 'writer';

  const [{ data: profile }, { data: wallet }, works] = await Promise.all([
    supabase.from('profiles').select('reader_nickname').eq('id', user.id).maybeSingle(),
    supabase.from('wallets').select('balance').eq('id', user.id).maybeSingle(),
    isWriter
      ? supabase.from('works').select('id', { count: 'exact', head: true }).eq('owner_id', user.id).is('deleted_at', null)
      : Promise.resolve({ count: 0 }),
  ]);

  const verified = isVerifiedUser(user);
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
          <div className={ROW} data-verification={verified ? 'verified' : 'unverified'}>
            <dt className={DT}>본인 확인</dt>
            <dd className="flex min-w-0 flex-col gap-2">
              {verified ? (
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="size-4 text-foreground" aria-hidden />
                  <Badge variant="secondary">완료</Badge>
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-2">
                    <ShieldAlert className="size-4 text-foreground" aria-hidden />
                    <Badge variant="outline">미확인</Badge>
                  </span>
                  <span className="text-sm text-muted-foreground">{ACCOUNT_COPY.unverifiedNotice}</span>
                  {VERIFY_IDENTITY_HREF && (
                    <Link href={VERIFY_IDENTITY_HREF} className={`${LINK_BUTTON} self-start bg-primary text-primary-foreground`}>
                      본인 확인하기
                    </Link>
                  )}
                </>
              )}
            </dd>
          </div>
          {nickname && (
            <div className={ROW}>
              <dt className={DT}>독자 닉네임</dt>
              <dd className="flex min-w-0 flex-col gap-1">
                <span className="break-all text-base">{nickname}</span>
                <span className="text-sm text-muted-foreground">{ACCOUNT_COPY.nicknameNotice}</span>
              </dd>
            </div>
          )}
        </dl>
      </section>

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
