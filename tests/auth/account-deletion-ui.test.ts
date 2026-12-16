import { describe, expect, it, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  deleteAction: vi.fn(),
  exchange: vi.fn(),
  signOut: vi.fn(),
  profile: vi.fn(),
  softDelete: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/app/account/actions', () => ({ deleteAccountAction: mocks.deleteAction }));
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

type MockProps = { children?: React.ReactNode; render?: React.ReactNode; initialFocus?: unknown; [key: string]: unknown };
vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children }: MockProps) => React.createElement('div', null, children),
  DialogTrigger: ({ children, render }: MockProps) => render ?? children,
  DialogContent: ({ children, initialFocus }: MockProps) => React.createElement('div', { 'data-initial-focus': String(!!initialFocus) }, children),
  DialogDescription: ({ children }: MockProps) => React.createElement('p', null, children),
  DialogFooter: ({ children }: MockProps) => React.createElement('div', null, children),
  DialogHeader: ({ children }: MockProps) => React.createElement('div', null, children),
  DialogTitle: ({ children }: MockProps) => React.createElement('h3', null, children),
  DialogClose: ({ children, render }: MockProps) => render ?? children,
}));
vi.mock('@/components/ui/button', () => ({ Button: ({ children, ...props }: MockProps) => React.createElement('button', props, children) }));

import { DeleteAccountButton, deletionSummary } from '@/app/account/DeleteAccountButton';
import { isDeleteConfirmation } from '@/lib/settings/account-info';
import { GET } from '@/app/auth/callback/route';

beforeEach(() => vi.clearAllMocks());

describe('DeleteAccountButton', () => {
  it('asks for confirmation before deleting and never calls the action on render', () => {
    const html = renderToStaticMarkup(React.createElement(DeleteAccountButton, { isWriter: true }));
    expect(html).toContain('계정 탈퇴하기');
    expect(html).toContain('정말 탈퇴할까요?');
    expect(html).toContain('탈퇴하면 되돌릴 수 없어요.');
    expect(html).toContain('등록한 AI API 키');
    expect(html).toContain('data-initial-focus="true"');
    expect(html).toContain('>취소<');
    expect(html).toContain('>탈퇴하기<');
    expect(mocks.deleteAction).not.toHaveBeenCalled();
  });

  it('adds the deletion summary and a 탈퇴 input, with the delete button disabled until it matches', () => {
    const html = renderToStaticMarkup(React.createElement(DeleteAccountButton, { isWriter: true, worksCount: 1200, balance: 35 }));
    expect(html).toContain('작품 1,200개, 잔액 35토큰이 삭제돼요.');
    expect(html).toContain('확인을 위해 아래에 탈퇴를 입력해 주세요.');
    const input = html.match(/<input[^>]*name="confirmation"[^>]*>/)![0];
    expect(input).toContain('autoComplete="off"');
    expect(input).toContain('placeholder="탈퇴"');
    const button = html.match(/<button[^>]*>탈퇴하기<\/button>/)![0];
    expect(button).toContain('disabled=""');
    expect(html).toContain('결제·토큰 사용 기록은 법적·정산 목적으로 남아요.');
    expect(html).not.toContain('연재 중');
  });

  it('summarises only the balance for readers', () => {
    expect(deletionSummary({ isWriter: false, worksCount: 4, balance: 0 })).toBe('잔액 0토큰이 삭제돼요.');
    expect(deletionSummary({ isWriter: true, worksCount: 0, balance: 0 })).toBe('작품 0개, 잔액 0토큰이 삭제돼요.');
  });
});

describe('탈퇴 confirmation', () => {
  it('accepts exactly 탈퇴 after trimming', () => {
    expect(isDeleteConfirmation('탈퇴')).toBe(true);
    expect(isDeleteConfirmation('  탈퇴 ')).toBe(true);
    for (const value of ['', '탈 퇴', '탈퇴함', '탈퇴.', '퇴탈', null, undefined, 1]) {
      expect(isDeleteConfirmation(value)).toBe(false);
    }
  });

  it('the server action rechecks the phrase after the session and never deletes on a mismatch', async () => {
    const { deleteAccountAction } = await vi.importActual<typeof import('@/app/account/actions')>('@/app/account/actions');
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    for (const value of ['', '탈퇴함', '탈 퇴']) {
      expect(await deleteAccountAction(value)).toEqual({ ok: false, message: '확인 문구가 맞지 않아요. 탈퇴를 입력해 주세요.' });
    }
    expect(mocks.softDelete).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();

    mocks.softDelete.mockResolvedValue(undefined);
    mocks.signOut.mockResolvedValue({});
    expect(await deleteAccountAction(' 탈퇴 ')).toEqual({ ok: true });
    expect(mocks.softDelete).toHaveBeenCalledWith({ marker: 'admin' }, 'u1');
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it('keeps the existing failure message when deletion fails', async () => {
    const { deleteAccountAction } = await vi.importActual<typeof import('@/app/account/actions')>('@/app/account/actions');
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    mocks.softDelete.mockRejectedValue(new Error('boom'));
    expect(await deleteAccountAction('탈퇴')).toEqual({ ok: false, message: '탈퇴를 끝내지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
  });

  it('omits the API key notice for readers', () => {
    const html = renderToStaticMarkup(React.createElement(DeleteAccountButton, { isWriter: false }));
    expect(html).not.toContain('AI API 키');
  });
});

describe('auth callback for deleted accounts', () => {
  const request = () => new Request('http://localhost:3000/auth/callback?code=abc');

  it('finishes a legacy half-deleted account, drops the session and returns to /login', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mocks.profile.mockResolvedValue({ data: { deleted_at: '2026-10-09T00:00:00Z' } });
    mocks.softDelete.mockResolvedValue(undefined);

    const response = await GET(request());

    expect(mocks.softDelete).toHaveBeenCalledWith({ marker: 'admin' }, 'u1');
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(response.headers.get('location')).toBe('http://localhost:3000/login?error=account_deleted');
  });

  it('still signs the session out when finishing the deletion fails', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mocks.profile.mockResolvedValue({ data: { deleted_at: '2026-10-09T00:00:00Z' } });
    mocks.softDelete.mockRejectedValue(new Error('boom'));

    const response = await GET(request());

    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(response.headers.get('location')).toContain('/login?error=account_deleted');
  });

  it('lets an active account through to its destination', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: { id: 'u2', email: 'a@b.c', app_metadata: {}, identities: [] } }, error: null });
    mocks.profile.mockResolvedValue({ data: { deleted_at: null } });

    const response = await GET(request());

    expect(mocks.softDelete).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(response.headers.get('location')).not.toContain('error=account_deleted');
  });
});
