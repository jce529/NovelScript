import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { LINK_TOAST_COPY, readAlreadyLinked, readLinkResult, stripLinkResult } from '../../lib/auth/identity-link';

const q = (s: string) => new URLSearchParams(s);

describe('readLinkResult (UI-SPEC 2)', () => {
  it('shows success only when the server says verified', () => {
    expect(readLinkResult(q('identity=linked'), true)).toEqual({ toast: 'linked', consume: true });
    expect(readLinkResult(q('identity=linked'), false)).toEqual({ toast: null, consume: true });
  });

  it('shows a neutral cancel toast and an error toast for failures', () => {
    expect(readLinkResult(q('identity_error=cancelled'), false)).toEqual({ toast: 'cancelled', consume: true });
    expect(readLinkResult(q('identity_error=failed'), true)).toEqual({ toast: 'failed', consume: true });
  });

  it('leaves already_linked to the inline section alert', () => {
    expect(readLinkResult(q('identity_error=already_linked&provider=kakao'), false)).toEqual({ toast: null, consume: true });
    expect(readAlreadyLinked(q('identity_error=already_linked&provider=kakao'))).toBe('kakao');
    expect(readAlreadyLinked(q('identity_error=already_linked&provider=github'))).toBeNull();
    expect(readAlreadyLinked(q('identity_error=failed&provider=kakao'))).toBeNull();
  });

  it('ignores unknown values and pages without a result', () => {
    expect(readLinkResult(q('identity=pwned'), true)).toEqual({ toast: null, consume: true });
    expect(readLinkResult(q('identity_error=<script>'), true)).toEqual({ toast: null, consume: true });
    expect(readLinkResult(q('next=%2Fa'), true)).toEqual({ toast: null, consume: false });
    expect(readLinkResult(q(''), true)).toEqual({ toast: null, consume: false });
  });

  it('strips only the result keys so a reload does not toast again', () => {
    const cleaned = stripLinkResult('/settings/account?next=%2Fstudio%2Fw&identity=linked#identity-verification');
    expect(cleaned).toBe('/settings/account?next=%2Fstudio%2Fw#identity-verification');
    expect(readLinkResult(new URL(cleaned, 'https://x.invalid').searchParams, true).consume).toBe(false);
  });

  it('uses the UI-SPEC copy', () => {
    expect(LINK_TOAST_COPY).toEqual({
      linked: '본인 확인을 마쳤어요',
      cancelled: '연결을 취소했어요. 필요하면 다시 연결할 수 있어요.',
      failed: '계정을 연결하지 못했어요. 잠시 후 다시 시도해 주세요. 계속 안 되면 문의해 주세요.',
    });
  });
});

describe('LinkResultToast component', () => {
  const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
  const replace = vi.hoisted(() => vi.fn());
  const state = vi.hoisted(() => ({ search: '' }));
  vi.mock('sonner', () => ({ toast: toastMock }));
  vi.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams(state.search),
    usePathname: () => '/settings/account',
    useRouter: () => ({ replace }),
  }));

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is a client component that renders nothing', async () => {
    const src = readFileSync('components/account/LinkResultToast.tsx', 'utf8');
    expect(src.startsWith("'use client'")).toBe(true);
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { LinkResultToast } = await import('../../components/account/LinkResultToast');
    state.search = 'identity=linked';
    expect(renderToStaticMarkup(React.createElement(LinkResultToast, { verified: true }))).toBe('');
  });
});
