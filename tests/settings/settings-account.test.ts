import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
  permanentRedirect: vi.fn((to: string) => {
    throw new Error(`PERMANENT:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: nav.redirect,
  permanentRedirect: nav.permanentRedirect,
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/settings/account',
}));
vi.mock('@/app/account/actions', () => ({ deleteAccountAction: vi.fn() }));
// The dialog body renders in a portal only when open; check the props the page hands over.
vi.mock('@/app/account/DeleteAccountButton', () => ({
  DeleteAccountButton: (props: Record<string, unknown>) =>
    React.createElement('div', { 'data-delete': JSON.stringify(props) }, '계정 탈퇴하기'),
}));

type SessionUser = {
  id: string;
  email?: string;
  app_metadata: Record<string, unknown>;
  identities?: { provider: string }[];
  phone_confirmed_at?: string | null;
};
let user: SessionUser | null;
let role = 'reader';
let nickname: string | null = '읽는사람';
let balance = 1234;
let worksCount = 3;
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }), signOut: async () => ({}) },
    from: (table: string) => ({
      select: (cols: string) => {
        const chain = {
          eq: () => chain,
          is: () => Promise.resolve({ count: worksCount }),
          maybeSingle: async () => {
            if (table === 'wallets') return { data: { balance } };
            if (cols.includes('deleted_at')) return { data: { role, deleted_at: null } };
            return { data: { reader_nickname: nickname } };
          },
        };
        return chain;
      },
    }),
  }),
}));

let hasPassword: boolean | null = true;
vi.mock('@/lib/auth/password-check', () => ({ accountHasPassword: async () => hasPassword }));

import { renderToStaticMarkup } from 'react-dom/server';
import AccountSettingsPage from '../../app/settings/account/page';
import AccountPage from '../../app/account/page';
import {
  accountRedirectTarget,
  isVerifiedUser,
  loginMethod,
  maskEmail,
} from '../../lib/settings/account-info';

const render = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(React.createElement(React.Fragment, null, await AccountSettingsPage({ searchParams: Promise.resolve(query) })));

beforeEach(() => {
  nav.redirect.mockClear();
  nav.permanentRedirect.mockClear();
  user = { id: 'u1', email: 'abcdef@gmail.com', app_metadata: { provider: 'email' }, identities: [{ provider: 'email' }] };
  role = 'reader';
  nickname = '읽는사람';
  balance = 1234;
  worksCount = 3;
});

describe('account info helpers', () => {
  it('reads the login method from the session provider', () => {
    expect(loginMethod({ app_metadata: { provider: 'kakao' } } as never)).toBe('kakao');
    expect(loginMethod({ app_metadata: { provider: 'google' } } as never)).toBe('google');
    expect(loginMethod({ app_metadata: {} } as never)).toBe('email');
  });

  it('masks the email local part', () => {
    expect(maskEmail('abcdef@gmail.com')).toBe('ab***@gmail.com');
    expect(maskEmail('a@x.kr')).toBe('a***@x.kr');
    expect(maskEmail(undefined)).toBe('-');
    expect(maskEmail('')).toBe('-');
  });

  it('uses the user_is_verified rule: google/kakao identity or a confirmed phone', () => {
    expect(isVerifiedUser({ identities: [{ provider: 'email' }] } as never)).toBe(false);
    expect(isVerifiedUser({ identities: [{ provider: 'email' }, { provider: 'kakao' }] } as never)).toBe(true);
    expect(isVerifiedUser({ identities: [], phone_confirmed_at: '2026-01-01T00:00:00Z' } as never)).toBe(true);
  });
});

describe('/settings/account', () => {
  it('shows a reader the writer-start card, login method, masked email, unverified state and nickname', async () => {
    const html = await render();
    expect(html).toContain('작가로 시작하기');
    expect(html).toContain('href="/write/start"');
    expect(html).toContain('>이메일<');
    expect(html).toContain('ab***@gmail.com');
    expect(html).not.toContain('abcdef@gmail.com');
    expect(html).toContain('data-verification="unverified"');
    expect(html).toContain('확인 필요');
    expect(html).toContain('카카오 계정 연결하기');
    expect(html).not.toContain('작가는 본인 확인 후 유료 회차를 발행할 수 있어요.');
    expect(html).toContain('읽는사람');
    expect(html).toContain('독자 닉네임은 나중에 계정 설정에서 바꿀 수 있어요.');
    expect(html).toContain('data-delete="{&quot;isWriter&quot;:false,&quot;worksCount&quot;:0,&quot;balance&quot;:1234}"');
  });

  it.each([[true, true], [false, false], [null, false]])('password change link: hasPassword %s -> shown %s', async (value, shown) => {
    hasPassword = value;
    expect((await render()).includes('href="/auth/reset-password"')).toBe(shown);
    hasPassword = true;
  });

  it('puts the Phase 25 section right after the login account card, without the old status row', async () => {
    const html = await render();
    const login = html.indexOf('id="login-account-heading"');
    const section = html.indexOf('id="identity-verification"');
    const deletion = html.indexOf('id="delete-account-heading"');
    expect(login).toBeGreaterThan(-1);
    expect(section).toBeGreaterThan(login);
    expect(deletion).toBeGreaterThan(section);
    expect(html).not.toContain('본인 확인하기');
    expect(html).not.toContain('>미확인<');
    expect(html.match(/data-verification=/g)?.length).toBe(1);
  });

  it('returns the link flow to a safe next and shows the duplicate-link guidance', async () => {
    const html = await render({ next: '/studio/w1/chapters/c1', identity_error: 'already_linked', provider: 'google' });
    expect(html).toContain('role="alert"');
    expect(html).toContain('이 구글 계정은 다른 NovelScript 계정에 연결돼 있어요');
    const evil = await render({ next: 'https://evil.example', identity_error: 'already_linked', provider: 'github' });
    expect(evil).not.toContain('role="alert"');
  });

  it('shows 완료 for a verified (social) account and the social login label', async () => {
    user = { id: 'u1', email: 'k@kakao.com', app_metadata: { provider: 'kakao' }, identities: [{ provider: 'kakao' }] };
    const html = await render();
    expect(html).toContain('>카카오<');
    expect(html).toContain('data-verification="verified"');
    expect(html).toContain('확인됨');
    expect(html).toContain('data-connected="kakao"');
    expect(html).not.toContain('연결하기');
  });

  it('shows a writer no writer-start card, no nickname row, works count in the deletion summary and no AI key summary', async () => {
    role = 'writer';
    const html = await render();
    expect(html).not.toContain('작가로 시작하기');
    expect(html).not.toContain('독자 닉네임');
    expect(html).toContain('data-delete="{&quot;isWriter&quot;:true,&quot;worksCount&quot;:3,&quot;balance&quot;:1234}"');
    expect(html).not.toContain('ai-providers');
    expect(html).not.toContain('AI 키');
    expect(html.match(/<h2/g)?.length).toBe(3);
    expect(html).toContain('작가는 본인 확인 후 유료 회차를 발행할 수 있어요.');
    expect(html).not.toContain('<h1');
  });

  it('hides the nickname row when the reader has none', async () => {
    nickname = null;
    expect(await render()).not.toContain('독자 닉네임');
  });
});

describe('/account redirect', () => {
  it('permanently redirects to /settings/account', async () => {
    await expect(AccountPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('PERMANENT:/settings/account');
  });

  it('forwards only the Phase 25 return keys', async () => {
    const target = accountRedirectTarget({
      next: '/works/1', identity: 'linked', identity_error: 'already_linked', provider: 'kakao', evil: 'x', saved: '1',
    });
    expect(target).toBe('/settings/account?next=%2Fworks%2F1&identity=linked&identity_error=already_linked&provider=kakao');
    await expect(AccountPage({ searchParams: Promise.resolve({ identity: 'linked', other: 'y' }) }))
      .rejects.toThrow('PERMANENT:/settings/account?identity=linked');
  });

  it('keeps the first value of a repeated key', () => {
    expect(accountRedirectTarget({ next: ['/a', '/b'] })).toBe('/settings/account?next=%2Fa');
  });
});
