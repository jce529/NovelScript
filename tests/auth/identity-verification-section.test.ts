import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/settings/account',
}));

import { IdentityVerificationSection, IDENTITY_COPY } from '../../components/account/IdentityVerificationSection';
import { duplicateLinkCopy } from '../../components/account/DuplicateLinkAlert';
import type { IdentityVerification } from '../../lib/auth/verification';

const unverified: IdentityVerification = { verified: false, providers: [] };
const render = (props: Partial<React.ComponentProps<typeof IdentityVerificationSection>> = {}) =>
  renderToStaticMarkup(
    React.createElement(IdentityVerificationSection, {
      verification: unverified,
      isWriter: false,
      returnTo: '/settings/account',
      ...props,
    }),
  );

describe('IdentityVerificationSection (AUTH-09)', () => {
  it('is an anchorable, labelled section that clears a fixed header', () => {
    const html = render();
    expect(html).toMatch(/<section[^>]*id="identity-verification"/);
    expect(html).toContain('aria-labelledby="identity-verification-heading"');
    expect(html).toMatch(/<h2[^>]*id="identity-verification-heading"[^>]*>본인 확인<\/h2>/);
    expect(html).toContain('scroll-mt-20');
    expect(html).not.toContain('<h1');
    expect(html).not.toContain('<main');
  });

  it('shows an email-only reader the unverified state, both buttons (kakao first) and the help line', () => {
    const html = render();
    expect(html).toContain(IDENTITY_COPY.unverifiedBadge);
    expect(html).toContain(IDENTITY_COPY.unverified);
    expect(html.replace(/<[^>]+>/g, '')).toContain(IDENTITY_COPY.help);
    expect(html).toContain('href="/support"');
    expect(html).not.toContain(IDENTITY_COPY.unverifiedWriter);
    expect(html.indexOf('카카오 계정 연결하기')).toBeLessThan(html.indexOf('구글 계정 연결하기'));
    expect(html).toContain('data-provider="kakao"');
    expect(html).toContain('data-provider="google"');
  });

  it('adds the paid-publish line for writers', () => {
    expect(render({ isWriter: true })).toContain(IDENTITY_COPY.unverifiedWriter);
  });

  it('shows a verified account only its connected providers, no push to connect more', () => {
    const html = render({ verification: { verified: true, providers: ['google'] }, isWriter: true });
    expect(html).toContain(IDENTITY_COPY.verifiedBadge);
    expect(html).toContain(IDENTITY_COPY.verified);
    expect(html).toContain('data-connected="google"');
    expect(html).not.toContain('data-connected="kakao"');
    expect(html).not.toContain('연결하기');
    expect(html).not.toContain(IDENTITY_COPY.help);
    expect(html).not.toContain(IDENTITY_COPY.unverifiedWriter);
  });

  it('treats a phone-confirmed account as verified with no provider rows', () => {
    const html = render({ verification: { verified: true, providers: [] } });
    expect(html).toContain(IDENTITY_COPY.verifiedBadge);
    expect(html).not.toContain('data-connected');
    expect(html).not.toContain('연결하기');
  });

  it('has no phone, unlink or merge UI', () => {
    for (const props of [{}, { verification: { verified: true, providers: ['kakao', 'google'] } as IdentityVerification }]) {
      const html = render(props);
      expect(html).not.toMatch(/번호|휴대폰|해제하기|연결 해제|합치기/);
    }
  });
});

describe('duplicate link guidance (AUTH-10, D-10·D-11)', () => {
  it('shows the alert with three steps and a 44px close button, keeping the link buttons', () => {
    const html = render({ alreadyLinkedProvider: 'kakao' });
    expect(html).toContain('role="alert"');
    expect(html).toContain('이 카카오 계정은 다른 NovelScript 계정에 연결돼 있어요');
    expect(html.slice(html.indexOf('<ol'), html.indexOf('</ol>')).match(/<li>/g)?.length).toBe(3);
    expect(html).toContain('탈퇴하면 연결이 풀려요. 탈퇴한 계정은 되돌릴 수 없어요.');
    expect(html).toContain('aria-label="안내 닫기"');
    expect(html).toContain('size-11');
    expect(html).toContain('카카오 계정 연결하기');
  });

  it('names the provider in the title and step 2', () => {
    const copy = duplicateLinkCopy('google');
    expect(copy.title).toBe('이 구글 계정은 다른 NovelScript 계정에 연결돼 있어요');
    expect(copy.steps[1]).toBe('구글 계정이 연결된 NovelScript 계정으로 로그인해 보세요.');
  });

  it('never shows the alert on a verified account', () => {
    expect(render({ verification: { verified: true, providers: ['kakao'] }, alreadyLinkedProvider: 'google' })).not.toContain('role="alert"');
  });
});

describe('IdentityLinkButtons contract', () => {
  const src = readFileSync('components/account/IdentityLinkButtons.tsx', 'utf8');
  it('uses the browser client linkIdentity with the shared redirect builder', () => {
    expect(src.startsWith("'use client'")).toBe(true);
    expect(src).toContain('createClient().auth');
    expect(src).toContain('window.location.origin, returnTo');
    expect(src).toMatch(/aria-busy/);
    expect(src).toContain('toast.error(LINK_TOAST_COPY.failed, {');
    expect(src).not.toContain('signInWithOAuth');
  });
});

describe('duplicate alert survives the query cleanup (review fix)', () => {
  it('keeps the alert mounted at the same position whether or not the provider prop is present', () => {
    const src = readFileSync('components/account/IdentityVerificationSection.tsx', 'utf8');
    expect(src).toContain('{!verified && <DuplicateLinkAlert provider={alreadyLinkedProvider} />}');
    const alert = readFileSync('components/account/DuplicateLinkAlert.tsx', 'utf8');
    expect(alert).toContain('useState(initialProvider)');
    expect(render({ alreadyLinkedProvider: null })).not.toContain('role="alert"');
  });

  it('releases the busy link button on a bfcache restore', () => {
    const src = readFileSync('components/account/IdentityLinkButtons.tsx', 'utf8');
    expect(src).toMatch(/event\.persisted\) setPending\(null\)/);
    expect(src).toContain("addEventListener('pageshow'");
  });
});
