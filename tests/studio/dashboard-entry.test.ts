import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/actions', () => ({ signOutAction: vi.fn() }));
vi.mock('@/components/layout/admin-menu-link', () => ({ AdminMenuLink: () => null }));

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { StudioDashboardLink, STUDIO_DASHBOARD_HREF } from '@/components/studio/dashboard-entry-link';
import { DashboardMenuItem } from '@/components/layout/account-panel';

describe('StudioDashboardLink', () => {
  it('links to /studio/dashboard with the 대시보드 label', () => {
    expect(STUDIO_DASHBOARD_HREF).toBe('/studio/dashboard');
    const html = renderToStaticMarkup(createElement(StudioDashboardLink));
    expect(html).toMatch(/^<a[^>]*href="\/studio\/dashboard"/);
    expect(html).toContain('>대시보드</a>');
  });
});

describe('DashboardMenuItem', () => {
  it('writer sees exactly one 대시보드 item', () => {
    const html = renderToStaticMarkup(createElement(DashboardMenuItem, { isWriter: true }));
    expect(html.match(/<a /g)?.length).toBe(1);
    expect(html).toContain('href="/studio/dashboard"');
    expect(html.match(/대시보드/g)?.length).toBe(1);
  });

  it('non-writer sees nothing', () => {
    expect(renderToStaticMarkup(createElement(DashboardMenuItem, { isWriter: false }))).toBe('');
  });
});

describe('entry wiring', () => {
  it('/studio page uses StudioDashboardLink and keeps the existing new-work link and list', () => {
    const src = readFileSync(path.resolve(process.cwd(), 'app/studio/page.tsx'), 'utf8');
    expect(src).toMatch(/import\s*\{\s*StudioDashboardLink\s*\}\s*from\s*'@\/components\/studio\/dashboard-entry-link'/);
    expect(src).toContain('<StudioDashboardLink />');
    // dashboard link sits left of (before) 새 작품 만들기 in the header
    expect(src.indexOf('<StudioDashboardLink />')).toBeLessThan(src.indexOf('새 작품 만들기'));
    expect(src).toContain('listWorks(');
  });

  // 31-04 adds the economy / earnings items through DASHBOARD_ROUTES, so the panel still holds no path literals.
  it('account panel renders the dashboard item right after the studio item without hard-coded 31/32 paths', () => {
    const src = readFileSync(path.resolve(process.cwd(), 'components/layout/account-panel.tsx'), 'utf8');
    const studio = src.indexOf("'작품 관리하기'");
    const item = src.indexOf('<DashboardMenuItem isWriter={isWriter} />');
    expect(studio).toBeGreaterThan(-1);
    expect(item).toBeGreaterThan(studio);
    expect(src).not.toContain('/studio/economy');
    expect(src).not.toContain('/studio/earnings');
    expect(src).not.toContain('/settings/writer');
  });
});
