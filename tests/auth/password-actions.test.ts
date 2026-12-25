import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getUser: vi.fn(),
  getClaims: vi.fn(),
  rpc: vi.fn(),
  verify: vi.fn(),
  verifierSignOut: vi.fn(),
  updateUser: vi.fn(),
  profile: vi.fn(),
  softDelete: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ origin: 'http://localhost:3100' }) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signUp: mocks.signUp,
      signOut: mocks.signOut,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      getUser: mocks.getUser,
      getClaims: mocks.getClaims,
      updateUser: mocks.updateUser,
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { signInWithPassword: mocks.verify, signOut: mocks.verifierSignOut } }),
}));
vi.mock('@/lib/auth/account', async () => ({
  ...(await vi.importActual<typeof import('@/lib/auth/account')>('@/lib/auth/account')),
  softDeleteAccount: mocks.softDelete,
}));

import {
  requestPasswordResetAction,
  signInWithPasswordAction,
  signUpWithPasswordAction,
  updatePasswordAction,
} from '@/lib/auth/password-actions';

function form(values: Record<string, string>) {
  const fd = new FormData();
  Object.entries(values).forEach(([k, v]) => fd.set(k, v));
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile.mockResolvedValue({ data: { deleted_at: null } });
  mocks.softDelete.mockResolvedValue(undefined);
});

describe('signInWithPasswordAction', () => {
  it('redirects to the safe next path on success', async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    await expect(
      signInWithPasswordAction({}, form({ email: 'A@b.co', password: 'pw123456', next: '/works' })),
    ).rejects.toThrow('REDIRECT:/works');
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.co', password: 'pw123456' });
  });

  it('rejects an open-redirect next', async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    await expect(
      signInWithPasswordAction({}, form({ email: 'a@b.co', password: 'pw123456', next: '//evil.com' })),
    ).rejects.toThrow('REDIRECT:/');
  });

  it('returns a Korean message for wrong password and unconfirmed email', async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: 'invalid_credentials' } });
    expect((await signInWithPasswordAction({}, form({ email: 'a@b.co', password: 'x' }))).error).toMatch(/올바르지/);
    mocks.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: 'email_not_confirmed' } });
    expect((await signInWithPasswordAction({}, form({ email: 'a@b.co', password: 'x' }))).error).toMatch(/인증/);
  });

  it('signs out and finishes deletion for a soft-deleted account', async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mocks.profile.mockResolvedValue({ data: { deleted_at: '2026-01-01' } });
    await expect(
      signInWithPasswordAction({}, form({ email: 'a@b.co', password: 'pw123456' })),
    ).rejects.toThrow('REDIRECT:/login?error=account_deleted');
    expect(mocks.softDelete).toHaveBeenCalledWith(expect.anything(), 'u1');
    expect(mocks.signOut).toHaveBeenCalled();
  });
});

describe('signUpWithPasswordAction', () => {
  const valid = { email: 'new@b.co', password: 'pw123456', confirm: 'pw123456' };

  it('validates before calling Supabase', async () => {
    expect((await signUpWithPasswordAction({}, form({ ...valid, confirm: 'nope' }))).error).toMatch(/일치/);
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it('sends a confirmation mail with the callback redirect', async () => {
    mocks.signUp.mockResolvedValue({ data: { user: { identities: [{}] }, session: null }, error: null });
    const state = await signUpWithPasswordAction({}, form(valid));
    expect(state.notice).toMatch(/인증 메일/);
    expect(mocks.signUp.mock.calls[0][0].options.emailRedirectTo).toBe('http://localhost:3100/auth/callback');
  });

  it('answers exactly the same for a new and an already registered email (A-20)', async () => {
    mocks.signUp.mockResolvedValue({ data: { user: { identities: [{}] }, session: null }, error: null });
    const fresh = await signUpWithPasswordAction({}, form(valid));
    mocks.signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    expect(await signUpWithPasswordAction({}, form(valid))).toEqual(fresh);
    // over_email_send_rate_limit only hits an address that really gets mail, so it is a signal too.
    for (const code of ['user_already_exists', 'email_exists', 'over_email_send_rate_limit']) {
      mocks.signUp.mockResolvedValue({ data: { user: null, session: null }, error: { code } });
      expect(await signUpWithPasswordAction({}, form(valid)), code).toEqual(fresh);
    }
    expect(fresh.error).toBeUndefined();
    expect(fresh.notice).toMatch(/로그인하거나 비밀번호를 재설정/);
    expect(fresh.notice).not.toContain(valid.email);
  });

  it('still reports failures that do not depend on the account', async () => {
    mocks.signUp.mockResolvedValue({ data: { user: null, session: null }, error: { code: 'weak_password' } });
    expect((await signUpWithPasswordAction({}, form(valid))).error).toMatch(/약해요/);
    mocks.signUp.mockResolvedValue({ data: { user: null, session: null }, error: { code: 'over_request_rate_limit' } });
    expect((await signUpWithPasswordAction({}, form(valid))).error).toMatch(/너무 많아요/);
  });
});

describe('password reset', () => {
  it('does not reveal whether the email exists', async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    const state = await requestPasswordResetAction({}, form({ email: 'x@y.co' }));
    expect(state.notice).toBeDefined();
    mocks.resetPasswordForEmail.mockResolvedValue({ error: { code: 'over_email_send_rate_limit' } });
    expect(await requestPasswordResetAction({}, form({ email: 'x@y.co' }))).toEqual(state);
    expect(mocks.resetPasswordForEmail.mock.calls[0][1].redirectTo).toContain('next=%2Fauth%2Freset-password');
  });

  it('requires a session to update the password', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect((await updatePasswordAction({}, form({ password: 'pw123456', confirm: 'pw123456' }))).error).toMatch(/만료/);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

});

describe('updatePasswordAction asks for the current password (A-20)', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const next = { password: 'new-pw-123', confirm: 'new-pw-123' };
  const session = (method: string, age = 0) =>
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: 'u1', amr: [{ method, timestamp: now() - age }] } } });
  const db = (values: Record<string, unknown>) => mocks.rpc.mockImplementation(async (name: string) => (
    name in values ? { data: values[name], error: null } : { data: null, error: { code: 'PGRST202' } }));

  beforeEach(() => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'a@b.co' } } });
    mocks.updateUser.mockResolvedValue({ error: null });
    mocks.verify.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mocks.verifierSignOut.mockResolvedValue({ error: null });
    session('password');
    db({ account_has_password: true, claim_password_check: true });
  });

  it.each(['otp', 'recovery'])('a fresh reset link (%s) needs no current password, even without the DB functions', async (method) => {
    session(method, 60);
    db({});
    await expect(updatePasswordAction({}, form(next))).rejects.toThrow('REDIRECT:/');
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: next.password });
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it('an old reset-link session is asked again', async () => {
    session('otp', 31 * 60);
    expect((await updatePasswordAction({}, form(next))).error).toMatch(/만료/);
    expect((await updatePasswordAction({}, form({ ...next, current: '' }))).error).toMatch(/현재 비밀번호를 입력/);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('claims of another user do not count as a reset link', async () => {
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: 'u2', amr: [{ method: 'otp', timestamp: now() }] } } });
    expect((await updatePasswordAction({}, form(next))).error).toBeDefined();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('a social-only account sets its first password without a current one', async () => {
    session('oauth');
    db({ account_has_password: false });
    await expect(updatePasswordAction({}, form(next))).rejects.toThrow('REDIRECT:/');
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it('checks the current password, then drops only the check session', async () => {
    await expect(updatePasswordAction({}, form({ ...next, current: 'old-pw-123' }))).rejects.toThrow('REDIRECT:/');
    expect(mocks.verify).toHaveBeenCalledWith({ email: 'a@b.co', password: 'old-pw-123' });
    expect(mocks.verifierSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: next.password, current_password: 'old-pw-123' });
  });

  it('refuses a wrong password, too many tries and a failed check', async () => {
    const attempt = () => updatePasswordAction({}, form({ ...next, current: 'guess' })).then((s) => s.error);
    mocks.verify.mockResolvedValue({ data: { user: null }, error: { code: 'invalid_credentials' } });
    expect(await attempt()).toMatch(/올바르지/);
    mocks.verify.mockClear();
    db({ account_has_password: true, claim_password_check: false });
    expect(await attempt()).toMatch(/너무 많이/);
    db({});
    expect(await attempt()).toMatch(/확인하지 못했어요/);
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});
