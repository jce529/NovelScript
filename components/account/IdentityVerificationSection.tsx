import { Suspense } from 'react';
import { Check, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DuplicateLinkAlert } from '@/components/account/DuplicateLinkAlert';
import { IdentityLinkButtons } from '@/components/account/IdentityLinkButtons';
import { SupportText } from '@/components/legal/support-text';
import { LinkResultToast } from '@/components/account/LinkResultToast';
import { IDENTITY_SECTION_ID } from '@/lib/auth/identity-link';
import type { IdentityVerification, VerificationProvider } from '@/lib/auth/verification';

export const IDENTITY_COPY = {
  heading: '본인 확인',
  verifiedBadge: '확인됨',
  unverifiedBadge: '확인 필요',
  unverified: '카카오나 구글 계정을 연결하면 본인 확인이 끝나요. 확인하면 내 완독이 랭킹·작품 지표에 반영돼요.',
  unverifiedWriter: '작가는 본인 확인 후 유료 회차를 발행할 수 있어요.',
  verified: '본인 확인이 끝났어요. 내 완독이 랭킹·작품 지표에 반영돼요.',
  connected: '연결됨',
  help: '이메일 인증만으로는 본인 확인이 되지 않아요. 한 번 연결한 계정은 화면에서 해제할 수 없고, 해제가 필요하면 문의해 주세요.',
} as const;

const PROVIDER_LABEL: Record<VerificationProvider, string> = { kakao: '카카오', google: '구글' };

export interface IdentityVerificationSectionProps {
  /** From the server `getUser()` via getIdentityVerification (D-16). */
  verification: IdentityVerification;
  isWriter: boolean;
  /** Validated start path the link flow returns to. */
  returnTo: string;
  /** `identity_error=already_linked&provider=…` from the callback, allow-listed by the page. */
  alreadyLinkedProvider?: VerificationProvider | null;
  className?: string;
}

/**
 * Phase 25 (AUTH-09·AUTH-10, D-04~D-06): the self-contained 본인 확인 section. Presentational only:
 * the page loads the user and passes the verdict. No page layout, h1 or header, so the settings
 * hub can host it as is. Phone verification is hidden (D-02); there is no unlink or merge (D-08).
 */
export function IdentityVerificationSection({
  verification,
  isWriter,
  returnTo,
  alreadyLinkedProvider = null,
  className = 'rounded-lg border border-border bg-card p-4 md:p-6',
}: IdentityVerificationSectionProps) {
  const { verified, providers } = verification;

  return (
    <section
      id={IDENTITY_SECTION_ID}
      aria-labelledby="identity-verification-heading"
      data-verification={verified ? 'verified' : 'unverified'}
      className={`${className} flex scroll-mt-20 flex-col gap-4`}
    >
      <Suspense fallback={null}>
        <LinkResultToast verified={verified} />
      </Suspense>

      <div className="flex items-center justify-between gap-2">
        <h2 id="identity-verification-heading" className="text-xl font-semibold leading-snug">
          {IDENTITY_COPY.heading}
        </h2>
        {verified ? (
          <Badge variant="secondary" className="shrink-0 font-semibold">
            <ShieldCheck aria-hidden />
            {IDENTITY_COPY.verifiedBadge}
          </Badge>
        ) : (
          <Badge variant="outline" className="shrink-0 font-semibold">
            <ShieldAlert aria-hidden />
            {IDENTITY_COPY.unverifiedBadge}
          </Badge>
        )}
      </div>

      {/* Always mounted while unverified so the guidance survives the query cleanup (UI-SPEC 3). */}
      {!verified && <DuplicateLinkAlert provider={alreadyLinkedProvider} />}

      {verified ? (
        <>
          <p className="text-sm leading-normal">{IDENTITY_COPY.verified}</p>
          {providers.length > 0 && (
            <ul className="flex flex-col gap-2">
              {providers.map((provider) => (
                <li
                  key={provider}
                  data-connected={provider}
                  className="flex min-h-11 items-center justify-between rounded-md bg-secondary px-4 text-sm"
                >
                  <span>{PROVIDER_LABEL[provider]}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                    <Check className="size-4" aria-hidden />
                    {IDENTITY_COPY.connected}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-sm leading-normal">{IDENTITY_COPY.unverified}</p>
            {isWriter && <p className="text-xs text-muted-foreground">{IDENTITY_COPY.unverifiedWriter}</p>}
          </div>
          <IdentityLinkButtons returnTo={returnTo} />
          <p className="text-xs leading-normal text-muted-foreground"><SupportText>{IDENTITY_COPY.help}</SupportText></p>
        </>
      )}
    </section>
  );
}
