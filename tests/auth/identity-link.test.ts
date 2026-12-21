import { describe, expect, it } from 'vitest';
import {
  alreadyLinkedPath,
  buildLinkRedirectTo,
  classifyLinkError,
  identityVerificationHref,
  linkReturnPath,
  parseLinkProvider,
  stripLinkResult,
  withLinkResult,
} from '../../lib/auth/identity-link';

describe('classifyLinkError (AUTH-10, D-12)', () => {
  it('maps GoTrue callback errors', () => {
    expect(classifyLinkError({ error: 'server_error', error_code: 'identity_already_exists' })).toBe('already_linked');
    expect(classifyLinkError({ error: 'access_denied' })).toBe('cancelled');
    expect(classifyLinkError({ error: 'access_denied', error_code: '' })).toBe('cancelled');
    expect(classifyLinkError({ error: 'access_denied', error_code: 'provider_disabled' })).toBe('failed');
    expect(classifyLinkError({ error: 'server_error' })).toBe('failed');
    expect(classifyLinkError({ error_code: 'something_else' })).toBe('failed');
  });

  it('returns null without any error', () => {
    expect(classifyLinkError({})).toBeNull();
    expect(classifyLinkError({ error: null, error_code: null })).toBeNull();
  });
});

describe('return paths', () => {
  it('defaults missing or unsafe next to the account screen', () => {
    expect(linkReturnPath(null)).toBe('/settings/account');
    expect(linkReturnPath('')).toBe('/settings/account');
    expect(linkReturnPath('https://evil.example/x')).toBe('/settings/account');
    expect(linkReturnPath('//evil.example')).toBe('/settings/account');
    expect(linkReturnPath('/%2F%2Fevil.example')).toBe('/settings/account');
    expect(linkReturnPath('/studio/w1/chapters/c1')).toBe('/studio/w1/chapters/c1');
  });

  it('merges results while preserving other query keys and the hash', () => {
    expect(withLinkResult('/studio/w1/chapters/c1?tab=x#top', { identity: 'linked' })).toBe(
      '/studio/w1/chapters/c1?tab=x&identity=linked#top',
    );
    expect(withLinkResult('/settings/account?identity=linked', { identity_error: 'cancelled' })).toBe(
      '/settings/account?identity_error=cancelled',
    );
    expect(withLinkResult('https://evil.example', { identity_error: 'failed' })).toBe('/settings/account?identity_error=failed');
    expect(withLinkResult('/a?provider=kakao&identity_error=x&keep=1', null)).toBe('/a?keep=1');
  });

  it('strips only the link result keys', () => {
    expect(stripLinkResult('/a?keep=1&identity=linked&provider=kakao#h')).toBe('/a?keep=1#h');
    expect(stripLinkResult('/settings/account?next=%2Fstudio%2Fw&identity_error=already_linked')).toBe(
      '/settings/account?next=%2Fstudio%2Fw',
    );
  });

  it('sends duplicate links to the account section, carrying the original start path', () => {
    expect(alreadyLinkedPath('/studio/w1/chapters/c1', 'kakao')).toBe(
      '/settings/account?next=%2Fstudio%2Fw1%2Fchapters%2Fc1&identity_error=already_linked&provider=kakao#identity-verification',
    );
    expect(alreadyLinkedPath('/settings/account', 'google')).toBe(
      '/settings/account?identity_error=already_linked&provider=google#identity-verification',
    );
  });

  it('builds the publish-screen link to the section', () => {
    expect(identityVerificationHref('/studio/w1/chapters/c1')).toBe(
      '/settings/account?next=%2Fstudio%2Fw1%2Fchapters%2Fc1#identity-verification',
    );
    expect(identityVerificationHref()).toBe('/settings/account#identity-verification');
    expect(identityVerificationHref('https://evil.example')).toBe('/settings/account#identity-verification');
  });

  it('builds linkIdentity redirectTo with intent, provider and a safe next', () => {
    expect(buildLinkRedirectTo('http://localhost:3000', 'kakao', '/studio/w1/chapters/c1')).toBe(
      'http://localhost:3000/auth/callback?intent=link&provider=kakao&next=%2Fstudio%2Fw1%2Fchapters%2Fc1',
    );
    expect(buildLinkRedirectTo('http://localhost:3000', 'google', '//evil')).toBe(
      'http://localhost:3000/auth/callback?intent=link&provider=google&next=%2Fsettings%2Faccount',
    );
  });

  it('allow-lists providers', () => {
    expect(parseLinkProvider('kakao')).toBe('kakao');
    expect(parseLinkProvider('google')).toBe('google');
    expect(parseLinkProvider('github')).toBeNull();
    expect(parseLinkProvider(null)).toBeNull();
  });
});
