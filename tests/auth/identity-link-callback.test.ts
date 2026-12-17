import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  exchange: vi.fn(),
  signOut: vi.fn(),
  profile: vi.fn(),
  softDelete: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { exchangeCodeForSession: mocks.exchange, signOut: mocks.signOut, getUser: mocks.getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ marker: 'admin' }) }));
vi.mock('@/lib/auth/account', async () => ({
  ...(await vi.importActual<typeof import('@/lib/auth/account')>('@/lib/auth/account')),
  softDeleteAccount: mocks.softDelete,
}));

import { GET } from '@/app/auth/callback/route';

const ORIGIN = 'http://localhost:3000';
const call = async (query: string) => {
  const res = await GET(new Request(`${ORIGIN}/auth/callback?${query}`));
  return res.headers.get('location');
};
const linkQuery = (extra: string, next = '/studio/w1/chapters/c1') =>
  `intent=link&provider=kakao&next=${encodeURIComponent(next)}&${extra}`;
const emailUser = { id: 'u1', email: 'a@b.c', identities: [{ provider: 'email' }] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile.mockResolvedValue({ data: { deleted_at: null } });
  mocks.getUser.mockResolvedValue({ data: { user: emailUser } });
  mocks.softDelete.mockResolvedValue(undefined);
});

describe('/auth/callback intent=link (AUTH-09·AUTH-10)', () => {
  it('returns to the start path with identity=linked after the code exchange', async () => {
    mocks.exchange.mockResolvedValue({
      data: { user: { ...emailUser, identities: [{ provider: 'email' }, { provider: 'kakao' }] } },
      error: null,
    });
    expect(await call(linkQuery('code=abc'))).toBe(`${ORIGIN}/studio/w1/chapters/c1?identity=linked`);
    expect(mocks.exchange).toHaveBeenCalledWith('abc');
  });

  it('keeps the query and hash of next', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: emailUser }, error: null });
    expect(await call(linkQuery('code=abc', '/settings/account?x=1#identity-verification'))).toBe(
      `${ORIGIN}/settings/account?x=1&identity=linked#identity-verification`,
    );
  });

  it('sends an identity owned by another account to the account section', async () => {
    const location = await call(
      linkQuery('error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user'),
    );
    expect(location).toBe(
      `${ORIGIN}/settings/account?next=%2Fstudio%2Fw1%2Fchapters%2Fc1&identity_error=already_linked&provider=kakao#identity-verification`,
    );
    expect(location).not.toContain('Identity');
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('just returns when the identity already belongs to this account', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { ...emailUser, identities: [{ provider: 'kakao' }] } } });
    expect(await call(linkQuery('error=server_error&error_code=identity_already_exists'))).toBe(
      `${ORIGIN}/studio/w1/chapters/c1`,
    );
  });

  it('treats a duplicate with an unknown provider as a generic failure', async () => {
    expect(await call('intent=link&provider=github&next=%2Fsettings%2Faccount&error_code=identity_already_exists')).toBe(
      `${ORIGIN}/settings/account?identity_error=failed`,
    );
  });

  it('classifies cancel and other provider errors without a code', async () => {
    expect(await call(linkQuery('error=access_denied&error_description=User+denied'))).toBe(
      `${ORIGIN}/studio/w1/chapters/c1?identity_error=cancelled`,
    );
    expect(await call(linkQuery('error=server_error&error_description=Error+getting+user+email'))).toBe(
      `${ORIGIN}/studio/w1/chapters/c1?identity_error=failed`,
    );
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('fails safely on a bad code or no code', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: null }, error: { message: 'bad' } });
    expect(await call(linkQuery('code=bad'))).toBe(`${ORIGIN}/studio/w1/chapters/c1?identity_error=failed`);
    expect(await call(linkQuery(''))).toBe(`${ORIGIN}/studio/w1/chapters/c1?identity_error=failed`);
  });

  it('never redirects to an external or malformed next', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: emailUser }, error: null });
    for (const next of ['https://evil.example', '//evil.example', '/\\evil', '/%2F%2Fevil.example']) {
      const location = await call(`intent=link&provider=kakao&next=${encodeURIComponent(next)}&code=abc`);
      expect(location).toBe(`${ORIGIN}/settings/account?identity=linked`);
    }
  });

  it('still finishes a half-deleted account on a link return', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: emailUser }, error: null });
    mocks.profile.mockResolvedValue({ data: { deleted_at: '2026-12-01T00:00:00Z' } });
    expect(await call(linkQuery('code=abc'))).toBe(`${ORIGIN}/login?error=account_deleted`);
    expect(mocks.softDelete).toHaveBeenCalled();
    expect(mocks.signOut).toHaveBeenCalled();
  });
});

describe('/auth/callback login flow is unchanged', () => {
  it('returns to next after a normal login', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: emailUser }, error: null });
    expect(await call('code=abc&next=%2Flibrary')).toBe(`${ORIGIN}/library`);
  });

  it('keeps the code-error page for login errors without a code', async () => {
    expect(await call('error=access_denied')).toBe(`${ORIGIN}/auth/auth-code-error`);
  });

  it('defaults an unsafe login next to /', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: emailUser }, error: null });
    expect(await call('code=abc&next=https%3A%2F%2Fevil.example')).toBe(`${ORIGIN}/`);
  });
});
