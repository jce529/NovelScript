import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/** BUG-01(Phase 24): 실제 @supabase/ssr 클라이언트에 쿠키 저장소와 fetch만 가짜로 준다. */
const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  fetch: vi.fn(),
  softDelete: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...mocks.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => (value ? mocks.jar.set(name, value) : mocks.jar.delete(name)),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ marker: 'admin' }) }));
vi.mock('@/lib/auth/account', async () => ({
  ...(await vi.importActual<typeof import('@/lib/auth/account')>('@/lib/auth/account')),
  softDeleteAccount: mocks.softDelete,
}));

import { GET } from '@/app/auth/callback/route';
import AuthCodeErrorPage from '@/app/auth/auth-code-error/page';
import ConfirmMailLinkPage from '@/app/auth/confirm/page';
import { confirmMailLinkAction } from '@/lib/auth/mail-link-actions';
import { nextFromRedirectTo, parseMailLink } from '@/lib/auth/mail-link';

const ORIGIN = 'http://localhost:3000';
const HASH = 'pkce_0123456789abcdef';

let user: { id: string; email: string };
let deletedAt: string | null;
let verify: () => Response;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const authError = (status: number, code: string) => () =>
  json({ code: status, error_code: code, msg: 'secret provider text' }, status);
const requests = (path: string) => mocks.fetch.mock.calls.filter(([url]) => String(url).includes(path));

function form(values: Record<string, string>) {
  const fd = new FormData();
  Object.entries(values).forEach(([k, v]) => fd.set(k, v));
  return fd;
}
const confirm = (values: Record<string, string>) =>
  confirmMailLinkAction({}, form({ token_hash: HASH, type: 'email', next: '/', ...values }));
const callback = async (query: string) =>
  (await GET(new Request(`${ORIGIN}/auth/callback?${query}`))).headers.get('location');
const confirmPage = async (params: Record<string, string | string[]>) =>
  renderToStaticMarkup(await ConfirmMailLinkPage({ searchParams: Promise.resolve(params) }));
const errorPage = async (params: Record<string, string>) =>
  renderToStaticMarkup(await AuthCodeErrorPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.jar.clear();
  mocks.softDelete.mockResolvedValue(undefined);
  user = { id: 'u1', email: 'a@b.co' };
  deletedAt = null;
  verify = () =>
    json({ access_token: 'h.e.s', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user });
  mocks.fetch.mockImplementation(async (url: string) => {
    if (String(url).includes('/auth/v1/verify')) return verify();
    if (String(url).includes('/rest/v1/profiles')) return json([{ deleted_at: deletedAt }]);
    return json({});
  });
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.invalid');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('confirming in a browser without the PKCE cookie', () => {
  it('signs up: verifies the hash, stores a session and returns to next', async () => {
    await expect(confirm({ next: '/library' })).rejects.toThrow(/^REDIRECT:\/library$/);
    expect(requests('/auth/v1/verify')).toHaveLength(1);
    expect(JSON.parse(requests('/auth/v1/verify')[0]![1].body)).toMatchObject({ type: 'email', token_hash: HASH });
    expect([...mocks.jar.keys()].some((name) => name.includes('auth-token'))).toBe(true);
  });

  it('recovery always continues to the new password screen', async () => {
    await expect(confirm({ type: 'recovery', next: '/library' })).rejects.toThrow(/^REDIRECT:\/auth\/reset-password$/);
    expect(JSON.parse(requests('/auth/v1/verify')[0]![1].body)).toMatchObject({ type: 'recovery' });
    expect(mocks.jar.size).toBeGreaterThan(0);
  });

  it('explains an expired or reused token without the provider text', async () => {
    verify = authError(403, 'otp_expired');
    await expect(confirm({})).rejects.toThrow(/^REDIRECT:\/auth\/auth-code-error\?reason=expired$/);
    await expect(confirm({ type: 'recovery' })).rejects.toThrow(
      /^REDIRECT:\/auth\/auth-code-error\?reason=expired&flow=recovery$/,
    );
  });

  it('lets the user press again after a temporary failure', async () => {
    for (const failure of [authError(429, 'over_request_rate_limit'), authError(500, 'unexpected_failure')]) {
      verify = failure;
      const state = await confirm({});
      expect(state.error).toMatch(/잠시 후/);
      expect(state.error).not.toContain('secret');
    }
    mocks.fetch.mockRejectedValue(new TypeError('network'));
    expect((await confirm({})).error).toMatch(/잠시 후/);
  });

  it('rejects other types and malformed hashes before calling Supabase', async () => {
    for (const type of ['signup', 'magiclink', 'invite', 'email_change', '']) {
      await expect(confirm({ type })).rejects.toThrow('reason=invalid');
    }
    await expect(confirm({ token_hash: 'a b' })).rejects.toThrow('reason=invalid');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('never leaves the site', async () => {
    for (const next of ['https://evil.example', '//evil.example', '/\\evil', '/%2F%2Fevil.example']) {
      await expect(confirm({ next })).rejects.toThrow(/^REDIRECT:\/$/);
    }
  });

  it('applies the deleted-account and missing-email policies', async () => {
    user = { id: 'u1', email: '' };
    await expect(confirm({})).rejects.toThrow(/^REDIRECT:\/auth\/complete-email$/);
    deletedAt = '2026-12-01T00:00:00Z';
    await expect(confirm({})).rejects.toThrow('REDIRECT:/login?error=account_deleted');
    expect(mocks.softDelete).toHaveBeenCalledWith({ marker: 'admin' }, 'u1');
    expect(mocks.jar.size).toBe(0);
  });
});

describe('/auth/confirm page', () => {
  it('does not use the token on GET, only renders the button', async () => {
    const html = await confirmPage({
      token_hash: HASH,
      type: 'email',
      redirect_to: `${ORIGIN}/auth/callback?next=%2Flibrary`,
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(html).toContain('이메일 인증하기');
    expect(html).toMatch(/name="next" value="\/library"/);
  });

  it('renders the recovery wording', async () => {
    expect(await confirmPage({ token_hash: HASH, type: 'recovery' })).toContain('비밀번호 재설정 계속하기');
  });

  it('rejects missing, repeated or unknown parameters', async () => {
    await expect(confirmPage({ type: 'email' })).rejects.toThrow('reason=invalid');
    await expect(confirmPage({ token_hash: [HASH, HASH], type: 'email' })).rejects.toThrow('reason=invalid');
    await expect(confirmPage({ token_hash: HASH, type: 'invite' })).rejects.toThrow('reason=invalid');
    expect(parseMailLink('a'.repeat(257), 'email')).toBeNull();
  });

  it('takes only a safe next out of redirect_to', () => {
    expect(nextFromRedirectTo('https://any.example/auth/callback?next=%2Fworks%3Fa%3D1')).toBe('/works?a=1');
    expect(nextFromRedirectTo(`${ORIGIN}/auth/callback?next=https%3A%2F%2Fevil.example`)).toBe('/');
    expect(nextFromRedirectTo('https://evil.example/path')).toBe('/');
    expect(nextFromRedirectTo('http://[')).toBe('/');
    expect(nextFromRedirectTo(undefined)).toBe('/');
  });
});

describe('links from the old template', () => {
  it('reports the missing cookie without calling /token', async () => {
    expect(await callback('code=abc')).toBe(`${ORIGIN}/auth/auth-code-error?reason=other_browser`);
    expect(await callback('code=abc&next=%2Fauth%2Freset-password')).toBe(
      `${ORIGIN}/auth/auth-code-error?reason=other_browser&flow=recovery`,
    );
    expect(requests('/token')).toHaveLength(0);
  });

  it('reports a reused link', async () => {
    expect(await callback('error=access_denied&error_code=otp_expired&error_description=x')).toBe(
      `${ORIGIN}/auth/auth-code-error?reason=expired`,
    );
  });

  it('keeps the plain error page for other errors', async () => {
    expect(await callback('error=access_denied')).toBe(`${ORIGIN}/auth/auth-code-error`);
    expect(await callback('error=server_error&error_code=%3Cscript%3E')).toBe(`${ORIGIN}/auth/auth-code-error`);
  });
});

describe('/auth/auth-code-error page', () => {
  it('suggests login without claiming that verification succeeded', async () => {
    const html = await errorPage({ reason: 'other_browser' });
    expect(html).toContain('끝났을 수 있어요');
    expect(html).toContain('href="/login"');
  });

  it('offers a new mail for recovery', async () => {
    for (const reason of ['other_browser', 'expired', 'invalid']) {
      expect(await errorPage({ reason, flow: 'recovery' })).toContain('href="/auth/forgot-password"');
    }
  });

  it('never prints query text', async () => {
    const html = await errorPage({ reason: 'INJECTED', flow: 'INJECTED', error_description: 'INJECTED' });
    expect(html).not.toContain('INJECTED');
    expect(html).toContain('로그인에 실패했습니다');
  });
});
