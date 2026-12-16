import { redirect } from 'next/navigation';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';

/**
 * 32-07 (D-04): AI 키 관리 moved to the settings hub. This old address only redirects, keeping the
 * `saved` / `error` feedback query. The key cards and actions in this folder are still used by the
 * hub page.
 */
export default async function AiProvidersSettingsRedirect({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[]; error?: string | string[] }>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of ['saved', 'error'] as const) {
    const value = params[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') query.set(key, first);
  }
  const qs = query.toString();
  redirect(qs ? `${DASHBOARD_ROUTES.writerAi.href}?${qs}` : DASHBOARD_ROUTES.writerAi.href);
}
