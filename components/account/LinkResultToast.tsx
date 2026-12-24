'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { SUPPORT_PATH } from '@/lib/legal/routes';
import { LINK_TOAST_COPY, readLinkResult, stripLinkResult } from '@/lib/auth/identity-link';

/**
 * Phase 25 (D-07·D-12, UI-SPEC 2): reads the identity-link result query once, shows one toast and
 * strips only `identity`, `identity_error`, `provider` (other keys and the hash stay). A reload
 * after that shows nothing.
 *
 * `verified` MUST come from the server `getUser()` (getIdentityVerification); the query alone never
 * produces a success toast.
 *
 * Caller contract (Next 16): this uses `useSearchParams`, so render it inside a `<Suspense>`
 * boundary (fallback `null`) to keep the rest of the page statically renderable.
 */
export function LinkResultToast({ verified }: { verified: boolean }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    const result = readLinkResult(params, verified);
    if (!result.consume) return;
    handled.current = true;
    if (result.toast === 'linked') toast.success(LINK_TOAST_COPY.linked, { duration: 4000 });
    else if (result.toast === 'cancelled') toast(LINK_TOAST_COPY.cancelled);
    else if (result.toast === 'failed') toast.error(LINK_TOAST_COPY.failed, { action: { label: '고객센터', onClick: () => router.push(SUPPORT_PATH) } });
    const query = params.toString();
    const cleaned = stripLinkResult(`${pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    router.replace(cleaned, { scroll: false });
  }, [params, pathname, router, verified]);

  return null;
}
