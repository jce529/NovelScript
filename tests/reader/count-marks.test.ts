import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ headers: new Map<string, string>(), rpc: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => ({ get: (name: string) => h.headers.get(name) ?? null }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: h.rpc }) }));

import type { SupabaseClient } from '@supabase/supabase-js';
import { clientNetwork, countMarks } from '../../lib/activity/count-marks';
import { incrementChapterView } from '../../lib/reader/views';

// Built from parts: vitest.config sends any file containing the literal name to the DB project.
const SECRET_ENV = ['SUPABASE', 'SERVICE', 'ROLE', 'KEY'].join('_');
const HASH = /^[0-9a-f]{64}$/;
const CHAPTER = '30000000-0000-4000-8000-000000000001';
const USER = '10000000-0000-4000-8000-000000000001';

function request(ip: string | null, agent = 'Browser A') {
  h.headers.clear();
  if (ip) h.headers.set('x-forwarded-for', ip);
  h.headers.set('user-agent', agent);
}

beforeEach(() => {
  vi.stubEnv(SECRET_ENV, 'unit-secret');
  request('203.0.113.7');
  h.rpc.mockReset().mockResolvedValue({ data: true, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe('clientNetwork (A-07)', () => {
  it('trusts only the last forwarded entry, which the proxy wrote', () => {
    expect(clientNetwork('203.0.113.7')).toBe('203.0.113.7');
    expect(clientNetwork('1.2.3.4, 203.0.113.7')).toBe('203.0.113.7');
  });

  it('groups IPv6 by /64 and unwraps mapped IPv4', () => {
    const prefix = '2001:db8:1:2::/64';
    expect(clientNetwork('2001:db8:1:2::1')).toBe(prefix);
    expect(clientNetwork('2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd')).toBe(prefix);
    expect(clientNetwork('2001:db8:1:3::1')).not.toBe(prefix);
    expect(clientNetwork('::1')).toBe('0:0:0:0::/64');
    expect(clientNetwork('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('puts missing or malformed addresses in one shared bucket', () => {
    for (const value of [null, '', 'garbage', '203.0.113.7, x']) expect(clientNetwork(value)).toBe('unknown');
  });
});

describe('countMarks (A-07)', () => {
  it('guest: same IP and browser repeat the same opaque values', async () => {
    const first = await countMarks(null);
    expect(await countMarks(null)).toEqual(first);
    expect(first.visitor).toMatch(HASH);
    expect(first.network).toMatch(HASH);
    expect(JSON.stringify(first)).not.toMatch(/203\.0\.113\.7|Browser A/);
  });

  it('guest: another browser is another visitor on the same network; a forged prefix changes nothing', async () => {
    const first = await countMarks(null);
    request('203.0.113.7', 'Browser B');
    const other = await countMarks(null);
    expect(other.visitor).not.toBe(first.visitor);
    expect(other.network).toBe(first.network);
    request('9.9.9.9, 203.0.113.7');
    expect(await countMarks(null)).toEqual(first);
  });

  it('signed in: identified by account on any network, with no network value', async () => {
    const first = await countMarks(USER);
    request('198.51.100.1', 'Browser B');
    expect(await countMarks(USER)).toEqual(first);
    expect(first.network).toBeNull();
    expect(first.visitor).not.toContain(USER);
  });

  it('depends on the server secret and refuses to run without it', async () => {
    const first = await countMarks(USER);
    vi.stubEnv(SECRET_ENV, 'another-secret');
    expect((await countMarks(USER)).visitor).not.toBe(first.visitor);
    vi.stubEnv(SECRET_ENV, '');
    await expect(countMarks(USER)).rejects.toThrow('count_marks_unavailable');
  });
});

describe('incrementChapterView (A-07)', () => {
  const session = (canWrite: boolean) => ({
    rpc: vi.fn(async () => ({ data: { can_write: canWrite, reason: canWrite ? 'ok' : 'suspended', sanctioned_until: null }, error: null })),
  });

  it('sends the count through the server-only client with hashed identifiers', async () => {
    const reader = session(true);
    await incrementChapterView(reader as unknown as SupabaseClient, { chapterId: CHAPTER, userId: USER });
    const marks = await countMarks(USER);
    expect(h.rpc).toHaveBeenCalledWith('increment_chapter_view', {
      p_chapter_id: CHAPTER, p_user_id: USER, p_visitor: marks.visitor, p_network: null,
    });
    expect(reader.rpc).not.toHaveBeenCalledWith('increment_chapter_view', expect.anything());
  });

  it('counts a guest with both values', async () => {
    await incrementChapterView(session(true) as unknown as SupabaseClient, { chapterId: CHAPTER });
    expect(h.rpc).toHaveBeenCalledWith('increment_chapter_view', {
      p_chapter_id: CHAPTER, p_user_id: null,
      p_visitor: expect.stringMatching(HASH), p_network: expect.stringMatching(HASH),
    });
  });
});
