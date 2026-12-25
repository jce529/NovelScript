import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config';

/** Next applies matching rules in order; for the same key the last one wins. */
async function headersFor(path: string) {
  const result: Record<string, string> = {};
  for (const rule of await nextConfig.headers!()) {
    const base = rule.source.replace(/\/:path\*$/, '');
    const matches = rule.source.endsWith('/:path*') ? path === (base || '/') || path.startsWith(`${base}/`) : path === rule.source;
    if (matches) for (const { key, value } of rule.headers) result[key] = value;
  }
  return result;
}

afterEach(() => vi.unstubAllEnvs());

describe('security headers (A-06)', () => {
  it.each(['/', '/login', '/api/payments/toss/success', '/mcp', '/oauth/consentx'])('%s gets the common headers', async (path) => {
    expect(await headersFor(path)).toMatchObject({
      'Content-Security-Policy': "frame-ancestors 'self'",
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
  });

  it.each(['/oauth/consent', '/oauth/consent/x'])('%s keeps the stricter framing rule', async (path) => {
    expect(await headersFor(path)).toMatchObject({
      'Content-Security-Policy': "frame-ancestors 'none'",
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
    });
  });

  it('sends HSTS only in production, without hard-to-undo options', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(await headersFor('/')).not.toHaveProperty('Strict-Transport-Security');
    vi.stubEnv('NODE_ENV', 'production');
    expect((await headersFor('/'))['Strict-Transport-Security']).toMatch(/^max-age=\d+$/);
    expect(await headersFor('/oauth/consent')).toHaveProperty('Strict-Transport-Security');
  });

  it('hides X-Powered-By', () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
