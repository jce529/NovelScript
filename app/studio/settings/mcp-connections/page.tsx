import { redirect } from 'next/navigation';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';

/**
 * 32-07 (D-04): AI 커넥터 moved to the settings hub. This old address only redirects and keeps its
 * query string. ConnectionCards and the disconnect action in this folder are reused by the hub page.
 */
export default async function McpConnectionsSettingsRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') query.set(key, first);
  }
  const target = `${DASHBOARD_ROUTES.writerAi.href}/connectors`;
  const qs = query.toString();
  redirect(qs ? `${target}?${qs}` : target);
}
