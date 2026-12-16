import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/actions', () => ({ signOutAction: vi.fn() }));
vi.mock('@/components/layout/admin-menu-link', () => ({ AdminMenuLink: () => null }));

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { EconomyMenuItems } from '@/components/layout/account-panel';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';

describe('EconomyMenuItems (31-04, D-03)', () => {
  beforeEach(() => {
    nav.pathname = '/';
  });

  it('writer sees 경제 관리 and 정산·수익 linking to the DASHBOARD_ROUTES hrefs, 44px rows', () => {
    const html = renderToStaticMarkup(createElement(EconomyMenuItems, { isWriter: true }));
    expect(html.match(/<a /g)?.length).toBe(2);
    expect(html.indexOf(`href="${DASHBOARD_ROUTES.economy.href}"`)).toBeLessThan(html.indexOf(`href="${DASHBOARD_ROUTES.earnings.href}"`));
    expect(html).toContain('>경제 관리</a>');
    expect(html).toContain('>정산·수익</a>');
    expect(html.match(/min-h-11/g)?.length).toBe(2);
    expect(html).not.toContain('aria-current');
  });

  it('non-writer sees nothing', () => {
    expect(renderToStaticMarkup(createElement(EconomyMenuItems, { isWriter: false }))).toBe('');
  });

  it('marks the current screen with aria-current="page"', () => {
    nav.pathname = DASHBOARD_ROUTES.earnings.href;
    const html = renderToStaticMarkup(createElement(EconomyMenuItems, { isWriter: true }));
    expect(html.match(/aria-current="page"/g)?.length).toBe(1);
    expect(html).toMatch(/<a[^>]*href="\/studio\/earnings"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/studio\/earnings"/);
  });

  it('the panel places the items after the dashboard item and imports hrefs instead of literals', () => {
    const src = readFileSync(path.resolve(process.cwd(), 'components/layout/account-panel.tsx'), 'utf8');
    expect(src).toContain("from '@/lib/studio/dashboard-routes'");
    expect(src.indexOf('<EconomyMenuItems isWriter={isWriter} />')).toBeGreaterThan(src.indexOf('<DashboardMenuItem isWriter={isWriter} />'));
    expect(src).not.toMatch(/['"]\/studio\/(economy|earnings)['"]/);
  });
});

describe('cross links keep the period (D-03)', () => {
  it('economy KPI links to earnings and earnings header links to economy, both through hrefWithPeriod', () => {
    const economy = readFileSync(path.resolve(process.cwd(), 'components/studio/economy/economy-view.tsx'), 'utf8');
    const earnings = readFileSync(path.resolve(process.cwd(), 'components/studio/earnings/earnings-view.tsx'), 'utf8');
    expect(economy).toContain('hrefWithPeriod(earnings.href, period)');
    expect(earnings).toContain('hrefWithPeriod(economy.href, period)');
  });
});

describe('AccountPanel closes on navigation', () => {
  it('treats a click inside a link as navigation and anything else as not', async () => {
    const { isPanelNavigationClick } = await import('@/components/layout/account-panel');
    expect(isPanelNavigationClick(null)).toBe(false);
    const src = readFileSync(path.resolve(process.cwd(), 'components/layout/account-panel.tsx'), 'utf8');
    expect(src).toContain('onClick={closeOnLink}');
    expect(src).toMatch(/openOnPath === pathname/);
  });
});
