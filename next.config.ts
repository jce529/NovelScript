import type { NextConfig } from "next";

/**
 * A-06: headers for every response. Only `frame-ancestors` is set in the CSP; a script policy is
 * out of scope. `Referrer-Policy` equals the browser default, so Toss and OAuth see no change.
 */
const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

/**
 * 180 days, this host only (no includeSubDomains/preload, which are hard to undo). Left out of
 * `next dev`; browsers ignore it over plain HTTP, so a local production build is safe too.
 */
const HSTS_HEADER = { key: 'Strict-Transport-Security', value: 'max-age=15552000' };

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const common = process.env.NODE_ENV === 'production' ? [...SECURITY_HEADERS, HSTS_HEADER] : SECURITY_HEADERS;
    return [
      { source: '/:path*', headers: common },
      // Must stay after the common rule: for the same key the last matching rule wins.
      ...['/oauth/consent', '/oauth/consent/:path*'].map(source => ({
        source,
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      })),
    ];
  },
};

export default nextConfig;
