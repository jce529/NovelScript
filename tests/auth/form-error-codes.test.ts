import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  upgrade: vi.fn(),
  redirect: vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); }),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { updateUser: mocks.updateUser, getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  }),
}));
vi.mock('@/lib/auth/writer', () => ({ upgradeToWriter: mocks.upgrade }));
vi.mock('@/components/layout/site-header', () => ({ SiteHeader: () => null }));

import { submitEmail } from '@/app/auth/complete-email/actions';
import CompleteEmailPage from '@/app/auth/complete-email/page';
import { submitWriterUpgrade } from '@/app/write/start/actions';
import WriteStartPage from '@/app/write/start/page';
import { FORM_ERROR_FALLBACK, completeEmailErrorCopy, writerStartErrorCopy } from '@/lib/auth/form-error-codes';

const FORGED = 'You won a prize';

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => vi.clearAllMocks());

describe('error copy from the URL (A-10)', () => {
  it.each([completeEmailErrorCopy, writerStartErrorCopy])('shows only fixed copy', (copy) => {
    expect(copy(undefined)).toBeNull();
    expect(copy('')).toBeNull();
    for (const value of [FORGED, ['invalid', FORGED], 'constructor', '__proto__', 'toString']) {
      expect(copy(value)).toBe(FORM_ERROR_FALLBACK);
    }
  });

  it.each([
    ['complete-email', CompleteEmailPage],
    ['write/start', WriteStartPage],
  ])('%s page never renders the query value', async (_name, Page) => {
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ error: FORGED }) }));
    expect(html).not.toContain(FORGED);
    expect(html).toContain(FORM_ERROR_FALLBACK);
    expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }))).not.toContain('role="alert"');
  });
});

describe('actions send codes, not messages', () => {
  it.each([
    ['email_address_invalid', 'invalid'],
    ['unexpected_failure', 'failed'],
    [undefined, 'failed'],
  ])('auth error %s becomes %s', async (code, expected) => {
    mocks.updateUser.mockResolvedValue({ error: { code, message: 'English provider error' } });
    await expect(submitEmail(form({ email: 'a@example.com' }))).rejects.toThrow(
      new RegExp(`^REDIRECT:/auth/complete-email\\?error=${expected}$`),
    );
  });

  // A-17: 가입 화면과 같은 규칙. 다른 사람이 쓰는 이메일인지 응답으로 알 수 없어야 한다.
  it.each([
    ['sent', { data: { user: { email: null } }, error: null }],
    ['email_exists', { data: { user: null }, error: { code: 'email_exists' } }],
    ['user_already_exists', { data: { user: null }, error: { code: 'user_already_exists' } }],
    ['over_email_send_rate_limit', { data: { user: null }, error: { code: 'over_email_send_rate_limit' } }],
  ])('%s ends on the same notice', async (_name, result) => {
    mocks.updateUser.mockResolvedValue(result);
    await expect(submitEmail(form({ email: 'a@example.com' }))).rejects.toThrow(/^REDIRECT:\/auth\/complete-email\?sent=1$/);
  });

  it('goes on to settings when the address was registered at once', async () => {
    mocks.updateUser.mockResolvedValue({ data: { user: { email: 'a@example.com' } }, error: null });
    await expect(submitEmail(form({ email: 'A@example.com' }))).rejects.toThrow(/^REDIRECT:\/settings\/account$/);
  });

  it('the notice never says the address is taken', async () => {
    const html = renderToStaticMarkup(await CompleteEmailPage({ searchParams: Promise.resolve({ sent: '1' }) }));
    expect(html).toContain('등록할 수 있는 이메일이면');
    expect(html).not.toMatch(/이미 사용|이미 가입/);
  });

  it('writer start sends the result code only', async () => {
    mocks.upgrade.mockResolvedValue({ ok: false, code: 'pen_name_taken', error: 'db text' });
    await expect(submitWriterUpgrade(form({ penName: '필명' }))).rejects.toThrow(/^REDIRECT:\/write\/start\?error=pen_name_taken$/);
    expect(writerStartErrorCopy('pen_name_taken')).toContain('필명');
  });
});
