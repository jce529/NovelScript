'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { SUPPORT_PATH } from '@/lib/legal/routes';
import { buildLinkRedirectTo, LINK_TOAST_COPY } from '@/lib/auth/identity-link';
import { VERIFICATION_PROVIDERS, type VerificationProvider } from '@/lib/auth/verification';

export const LINK_BUTTON_LABEL: Record<VerificationProvider, string> = {
  kakao: '카카오 계정 연결하기',
  google: '구글 계정 연결하기',
};
export const LINK_BUTTON_BUSY = '연결하는 중…';

type LinkAuth = {
  linkIdentity(credentials: { provider: VerificationProvider; options: { redirectTo: string } }): Promise<{ error: unknown }>;
};

/** true when the SDK is leaving for the provider; false on an immediate error (or a non-allowed provider). */
export async function startIdentityLink(
  auth: LinkAuth,
  provider: VerificationProvider,
  origin: string,
  returnTo: string,
): Promise<boolean> {
  if (!VERIFICATION_PROVIDERS.includes(provider)) return false;
  try {
    const { error } = await auth.linkIdentity({
      provider,
      options: { redirectTo: buildLinkRedirectTo(origin, provider, returnTo) },
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Phase 25 (D-03·D-07, UI-SPEC 1): starts manual identity linking with the browser PKCE client.
 * The SDK stores the code verifier and leaves the page; an immediate error (e.g.
 * `manual_linking_disabled`) comes back here, so the busy state is released and a failed toast shown.
 * Only kakao and google are offered; the callback re-validates `next`.
 */
export function IdentityLinkButtons({ returnTo }: { returnTo: string }) {
  const [pending, setPending] = useState<VerificationProvider | null>(null);

  // Back from the provider restores this page from bfcache with the busy state; release it.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(null);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const link = async (provider: VerificationProvider) => {
    if (pending) return;
    setPending(provider);
    const leaving = await startIdentityLink(createClient().auth as unknown as LinkAuth, provider, window.location.origin, returnTo);
    if (!leaving) {
      setPending(null);
      toast.error(LINK_TOAST_COPY.failed, { action: { label: '고객센터', onClick: () => window.location.assign(SUPPORT_PATH) } });
    }
  };

  return (
    <ul className="flex flex-col gap-2">
      {VERIFICATION_PROVIDERS.map((provider) => (
        <li key={provider}>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full font-semibold"
            disabled={pending !== null}
            aria-busy={pending === provider ? true : undefined}
            data-provider={provider}
            onClick={() => void link(provider)}
          >
            {pending === provider ? LINK_BUTTON_BUSY : LINK_BUTTON_LABEL[provider]}
          </Button>
        </li>
      ))}
    </ul>
  );
}
