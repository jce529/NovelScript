import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { headers } from 'next/headers';

/** A-07: opaque identifiers for "count this person once" (0075_view_search_count_dedup.sql).
 * Only HMAC values leave this file; the IP and browser string are never sent or logged. The RPC mixes
 * the chapter or term into them before storing, so stored rows of one person cannot be linked. */
export type CountMarks = { visitor: string; network: string | null };

/** The nearest proxy appends (Vercel overwrites) the address it saw, so only the last entry is
 * trustworthy; anything before it can be typed by the caller. */
export function clientNetwork(forwardedFor: string | null): string {
  const last = forwardedFor?.split(',').at(-1)?.trim() ?? '';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(last);
  const address = mapped ? mapped[1] : last;
  if (isIP(address) === 4) return address;
  if (isIP(address) === 6) return ipv6Prefix(address);
  // Unknown addresses share one bucket: they still count, up to the per-network cap.
  return 'unknown';
}

/** One subscriber usually owns a whole /64, so the last 64 bits must not make a new network. */
function ipv6Prefix(address: string): string {
  const [head, tail] = address.split('%')[0].toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  // An embedded IPv4 tail ("::1.2.3.4") fills two groups.
  const rightLength = right.length + (right.at(-1)?.includes('.') ? 1 : 0);
  const groups = tail === undefined
    ? left
    : [...left, ...Array<string>(Math.max(0, 8 - left.length - rightLength)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Derived from the server-only service key, so no extra secret is needed. Rotating that key only
 * lets each person be counted once more. */
function hash(...parts: string[]): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('count_marks_unavailable');
  const key = createHmac('sha256', secret).update('novelscript:count-marks:v1').digest();
  return createHmac('sha256', key).update(JSON.stringify(parts)).digest('hex');
}

export async function countMarks(userId: string | null): Promise<CountMarks> {
  if (userId) return { visitor: hash('user', userId), network: null };
  const requestHeaders = await headers();
  const network = clientNetwork(requestHeaders.get('x-forwarded-for'));
  return {
    visitor: hash('guest', network, requestHeaders.get('user-agent') ?? ''),
    network: hash('network', network),
  };
}
