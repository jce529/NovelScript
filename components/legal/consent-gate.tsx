'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getConsentRequiredAction } from '@/lib/legal/consent-actions';
import { consentPath, isConsentExempt } from '@/lib/legal/routes';
import { createClient } from '@/lib/supabase/client';

/**
 * 이미 로그인해 있던 회원에게도 동의 화면을 한 번 보여 준다. 새 로그인은 서버가 바로 보낸다
 * (lib/legal/consent.ts pathAfterLogin). 화면을 막지 않고, 확인하지 못하면 그대로 둔다.
 * 로그인하지 않은 방문자는 브라우저의 세션만 보고 서버를 부르지 않는다.
 */
export function ConsentGate() {
  const pathname = usePathname();
  const router = useRouter();
  const consentedUser = useRef<string | null>(null);

  useEffect(() => {
    if (isConsentExempt(pathname)) return;
    let stale = false;
    void (async () => {
      try {
        const { data } = await createClient().auth.getSession();
        const userId = data.session?.user.id;
        if (!userId || consentedUser.current === userId) return;
        const required = await getConsentRequiredAction();
        if (!required) consentedUser.current = userId;
        else if (!stale) router.replace(consentPath(`${window.location.pathname}${window.location.search}`));
      } catch {
        // 다음 이동 때 다시 확인한다.
      }
    })();
    return () => { stale = true; };
  }, [pathname, router]);

  return null;
}
