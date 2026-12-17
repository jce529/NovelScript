import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { DASHBOARD_ROUTES, resolveByokLink, resolveDashboardLink } from '@/lib/studio/dashboard-routes';

// Guard (Phase 30 contract): each flag must match whether its route file exists. When Phase 31/32 add
// one of these screens without flipping the flag in lib/studio/dashboard-routes.ts, this test fails on purpose.
const ROUTE_FILES = {
  economy: 'app/studio/economy/page.tsx',
  earnings: 'app/studio/earnings/page.tsx',
  writerAi: 'app/settings/writer/ai/page.tsx',
} as const;

describe('DASHBOARD_ROUTES', () => {
  it('defines exactly the three cross-phase destinations with fixed hrefs', () => {
    expect(Object.keys(DASHBOARD_ROUTES).sort()).toEqual(['earnings', 'economy', 'writerAi']);
    expect(DASHBOARD_ROUTES.economy.href).toBe('/studio/economy');
    expect(DASHBOARD_ROUTES.earnings.href).toBe('/studio/earnings');
    expect(DASHBOARD_ROUTES.writerAi.href).toBe('/settings/writer/ai');
  });

  it.each(Object.entries(ROUTE_FILES))('%s flag matches existence of %s', (key, file) => {
    const exists = existsSync(path.resolve(process.cwd(), file));
    expect(DASHBOARD_ROUTES[key as keyof typeof DASHBOARD_ROUTES].enabled).toBe(exists);
  });

  it('resolveByokLink always links to the hub AI key screen (32-07 removed the legacy fallback)', () => {
    expect(DASHBOARD_ROUTES.writerAi.enabled).toBe(true);
    expect(resolveByokLink()).toEqual({ kind: 'link', href: '/settings/writer/ai' });
    expect(resolveByokLink({ href: '/settings/writer/ai', enabled: false })).toEqual({ kind: 'link', href: '/settings/writer/ai' });
    for (const entry of Object.values(DASHBOARD_ROUTES)) expect(entry.href).not.toContain('/studio/settings/');
  });
});

describe('resolveDashboardLink', () => {
  it('enabled entry resolves to a link with the given href', () => {
    expect(resolveDashboardLink({ href: '/studio/economy', enabled: true })).toEqual({
      kind: 'link',
      href: '/studio/economy',
    });
    expect(resolveDashboardLink({ href: '/settings/writer/ai', enabled: true })).toEqual({
      kind: 'link',
      href: '/settings/writer/ai',
    });
  });

  it('disabled entry resolves to a disabled marker without any href', () => {
    const result = resolveDashboardLink({ href: '/studio/earnings', enabled: false });
    expect(result).toEqual({ kind: 'disabled' });
    expect('href' in result).toBe(false);
  });

  it('flipping only the flag turns a disabled entry into a link', () => {
    const entry = DASHBOARD_ROUTES.earnings;
    expect(resolveDashboardLink({ ...entry, enabled: true })).toEqual({ kind: 'link', href: entry.href });
    expect(resolveDashboardLink({ ...entry, enabled: false })).toEqual({ kind: 'disabled' });
  });
});
