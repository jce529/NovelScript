import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { getIdentityVerification, isVerificationProvider } from '../../lib/auth/verification';

const ids = (...providers: string[]) => providers.map((provider) => ({ provider })) as never;

describe('getIdentityVerification (Phase 25 D-16)', () => {
  it('treats an email-only account as unverified', () => {
    expect(getIdentityVerification({ identities: ids('email'), phone_confirmed_at: undefined })).toEqual({
      verified: false,
      providers: [],
    });
  });

  it('verifies a kakao or google identity and lists them kakao first', () => {
    expect(getIdentityVerification({ identities: ids('email', 'kakao') })).toEqual({ verified: true, providers: ['kakao'] });
    expect(getIdentityVerification({ identities: ids('google', 'email', 'kakao') })).toEqual({
      verified: true,
      providers: ['kakao', 'google'],
    });
  });

  it('verifies a confirmed phone without listing it as a provider', () => {
    expect(getIdentityVerification({ identities: ids('email'), phone_confirmed_at: '2026-12-01T00:00:00Z' })).toEqual({
      verified: true,
      providers: [],
    });
  });

  it('ignores other providers and missing users', () => {
    expect(getIdentityVerification({ identities: ids('github', 'phone') })).toEqual({ verified: false, providers: [] });
    expect(getIdentityVerification({ identities: undefined } as never)).toEqual({ verified: false, providers: [] });
    expect(getIdentityVerification(null)).toEqual({ verified: false, providers: [] });
  });

  it('allows only kakao and google as link providers', () => {
    expect(isVerificationProvider('kakao')).toBe(true);
    expect(isVerificationProvider('google')).toBe(true);
    expect(isVerificationProvider('email')).toBe(false);
    expect(isVerificationProvider('github')).toBe(false);
    expect(isVerificationProvider(undefined)).toBe(false);
  });
});

describe('drift guard against 0052 user_is_verified', () => {
  const sql = readFileSync('supabase/migrations/0052_verified_completion.sql', 'utf8');
  const body = sql.slice(sql.search(/function\s+public\.user_is_verified/i), sql.search(/revoke\s+all\s+on\s+function\s+public\.user_is_verified/i));

  it('still verifies by google/kakao identity', () => {
    expect(body).toMatch(/provider\s+in\s*\(\s*'google'\s*,\s*'kakao'\s*\)/i);
  });

  it('still verifies by a confirmed phone', () => {
    expect(body).toMatch(/phone_confirmed_at\s+is\s+not\s+null/i);
  });
});
