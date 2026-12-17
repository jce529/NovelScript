import { beforeEach, describe, expect, it, vi } from 'vitest';

const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT:${to}`);
});
let pathname = '/settings/account';
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to), usePathname: () => pathname }));

const signOut = vi.fn(async () => ({ error: null }));
let user: { id: string; email?: string } | null = { id: 'u1' };
let profile: { role: string; deleted_at: string | null } | null = { role: 'reader', deleted_at: null };
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }), signOut },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile }) }) }),
    }),
  }),
}));
vi.mock('@/components/layout/site-header', () => ({ SiteHeader: () => null }));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SettingsNav } from '../../components/settings/settings-nav';
import { SETTINGS_MENU, activeSettingsHref, visibleSettingsMenu } from '../../components/settings/settings-menu';
import SettingsLayout from '../../app/settings/layout';
import SettingsIndexPage from '../../app/settings/page';
import WriterSettingsLayout from '../../app/settings/writer/layout';

async function rejectsTo(p: Promise<unknown> | (() => unknown), to: string) {
  await expect(typeof p === 'function' ? Promise.resolve().then(p) : p).rejects.toThrow(`REDIRECT:${to}`);
}

beforeEach(() => {
  redirect.mockClear();
  signOut.mockClear();
  user = { id: 'u1' };
  profile = { role: 'reader', deleted_at: null };
  pathname = '/settings/account';
});

describe('settings menu contract', () => {
  it('defines {group,label,href,icon,roles} rows: 계정 2 shared, 작가 4 writer-only', () => {
    expect(SETTINGS_MENU.map((i) => [i.group, i.href])).toEqual([
      ['account', '/settings/account'],
      ['account', '/settings/wallet'],
      ['writer', '/settings/writer'],
      ['writer', '/settings/writer/ai'],
      ['writer', '/settings/writer/ai/connectors'],
      ['writer', '/settings/writer/works'],
    ]);
    for (const item of SETTINGS_MENU) {
      expect(item.label).toBeTruthy();
      expect(item.icon).toBeTruthy();
      expect(item.roles.length).toBeGreaterThan(0);
    }
    expect(visibleSettingsMenu('reader').map((i) => i.href)).toEqual(['/settings/account', '/settings/wallet']);
    expect(visibleSettingsMenu('writer')).toHaveLength(6);
  });

  it('marks the longest matching href as current', () => {
    expect(activeSettingsHref('/settings/writer/ai/connectors')).toBe('/settings/writer/ai/connectors');
    expect(activeSettingsHref('/settings/writer/ai')).toBe('/settings/writer/ai');
    expect(activeSettingsHref('/settings/writer')).toBe('/settings/writer');
    expect(activeSettingsHref('/settings/wallet')).toBe('/settings/wallet');
    expect(activeSettingsHref('/settings')).toBeNull();
  });
});

describe('SettingsNav', () => {
  it('shows a reader only the 계정 group (no 작가 group in the DOM)', () => {
    const html = renderToStaticMarkup(createElement(SettingsNav, { role: 'reader' }));
    expect(html).toContain('aria-label="설정 메뉴"');
    expect(html).toContain('href="/settings/account"');
    expect(html).toContain('href="/settings/wallet"');
    expect(html).not.toContain('/settings/writer');
    expect(html).not.toContain('>작가<');
    expect(html).not.toContain('AI');
  });

  it('shows a writer both groups with the 6 items and short chip labels', () => {
    const html = renderToStaticMarkup(createElement(SettingsNav, { role: 'writer' }));
    for (const item of SETTINGS_MENU) expect(html).toContain(`href="${item.href}"`);
    expect(html).toContain('>계정<');
    expect(html).toContain('>작가<');
    for (const chip of ['내 계정', '지갑', '작가 프로필', 'AI 키', 'AI 커넥터', '작품']) expect(html).toContain(chip);
  });

  it('marks the current path with aria-current=page in both the side menu and the chips', () => {
    pathname = '/settings/writer/ai/connectors';
    const html = renderToStaticMarkup(createElement(SettingsNav, { role: 'writer' }));
    const current = html.match(/<a[^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(2);
    for (const tag of current) expect(tag).toContain('href="/settings/writer/ai/connectors"');
  });

  it('keeps 44px targets and focus rings on every link', () => {
    const html = renderToStaticMarkup(createElement(SettingsNav, { role: 'writer' }));
    const links = html.match(/<a [^>]*>/g) ?? [];
    expect(links).toHaveLength(12);
    for (const tag of links) {
      expect(tag).toContain('min-h-11');
      expect(tag).toContain('focus-visible:outline-2');
    }
  });

  it('the side menu column stretches so its sticky box stays in view on long screens', () => {
    const html = renderToStaticMarkup(createElement(SettingsNav, { role: 'writer' }));
    expect(html).toMatch(/<nav[^>]*class="[^"]*md:self-stretch[^"]*"[^>]*data-settings-nav="side"/);
    expect(html).toContain('sticky top-[72px]');
  });
});

describe('settings shell guards', () => {
  it('sends a visitor without a session to /login', async () => {
    user = null;
    await rejectsTo(SettingsLayout({ children: null }), '/login');
  });

  it('signs out a soft-deleted account and sends it to /login', async () => {
    profile = { role: 'writer', deleted_at: '2026-12-01T00:00:00Z' };
    await rejectsTo(SettingsLayout({ children: null }), '/login');
    expect(signOut).toHaveBeenCalled();
  });

  it('renders the shell with the single h1 for an active account', async () => {
    const html = renderToStaticMarkup(await SettingsLayout({ children: createElement('p', null, 'body') }));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('>설정</h1>');
    expect(html).toContain('data-settings-main');
    expect(html).toContain('<p>body</p>');
  });

  it('/settings opens the first menu item', async () => {
    await rejectsTo(() => SettingsIndexPage(), '/settings/account');
  });

  it('sends a reader on any writer URL to /settings/account', async () => {
    for (const path of ['/settings/writer', '/settings/writer/ai', '/settings/writer/ai/connectors', '/settings/writer/works']) {
      pathname = path;
      await rejectsTo(WriterSettingsLayout({ children: null }), '/settings/account');
    }
  });

  it('renders writer screens for a writer', async () => {
    profile = { role: 'writer', deleted_at: null };
    const html = renderToStaticMarkup(await WriterSettingsLayout({ children: createElement('p', null, 'writer body') }));
    expect(html).toBe('<p>writer body</p>');
  });

  it('applies the session check on writer URLs too', async () => {
    user = null;
    await rejectsTo(WriterSettingsLayout({ children: null }), '/login');
  });
});
