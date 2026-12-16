import { permanentRedirect } from 'next/navigation';
import { accountRedirectTarget } from '@/lib/settings/account-info';

/**
 * 32-03 (D-02): the old account page moved into the settings hub. Permanent redirect; only the
 * Phase 25 return keys (`next`, `identity`, `identity_error`, `provider`) are forwarded. The URL
 * fragment is kept by the browser across the redirect.
 */
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  permanentRedirect(accountRedirectTarget(await searchParams));
}
