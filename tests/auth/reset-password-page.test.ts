import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  mode: vi.fn(),
  redirect: vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); }),
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('@/lib/auth/password-check', () => ({ passwordChangeMode: mocks.mode, checkCurrentPassword: vi.fn() }));

import ResetPasswordPage from '@/app/auth/reset-password/page';
import SignUpPage from '@/app/signup/page';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
});

describe('/auth/reset-password (A-20)', () => {
  it.each([['current', true], ['recovery', false], ['set', false]])('mode %s asks for the current password: %s', async (mode, asks) => {
    mocks.mode.mockResolvedValue(mode);
    const html = renderToStaticMarkup(await ResetPasswordPage());
    expect(html.includes('name="current"')).toBe(asks);
    expect(html).toContain('href="/auth/forgot-password"');
  });

  it('sends a signed-out visitor to the mail form', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(ResetPasswordPage()).rejects.toThrow('REDIRECT:/auth/forgot-password');
  });
});

it('/signup always offers login and password reset, and keeps the return path', async () => {
  const html = renderToStaticMarkup(await SignUpPage({ searchParams: Promise.resolve({ next: '/works' }) }));
  expect(html).toContain('href="/login?next=%2Fworks"');
  expect(html).toContain('href="/auth/forgot-password"');
});
