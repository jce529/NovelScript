import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  user: null as null | { id: string; identities?: { provider: string }[]; phone_confirmed_at?: string | null },
  publish: vi.fn(),
  chapterRow: { id: 'c1', title: 't', is_published: false, price_tier: 30, work_id: 'w1' } as Record<string, unknown> | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/write-access', async () => ({
  ...(await vi.importActual<typeof import('@/lib/auth/write-access')>('@/lib/auth/write-access')),
  checkWriteAccess: async () => ({ ok: true }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user } }) },
    from: () => {
      const chain = { select: () => chain, eq: () => chain, is: () => chain, maybeSingle: async () => ({ data: h.chapterRow }) };
      return chain;
    },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));
vi.mock('@/lib/access/actions', () => ({ readChapterContent: vi.fn(async () => 'body') }));
vi.mock('@/lib/ai/providers/byok-models', () => ({ loadConnectedByokModels: vi.fn(async () => []) }));
vi.mock('@/lib/ai/providers/settings', () => ({
  resolveDefaultProviderModel: vi.fn(async () => ({ selection: null, fallback: null })),
}));
vi.mock('@/lib/chapters/actions', async () => {
  const real = await vi.importActual<typeof import('@/lib/chapters/actions')>('@/lib/chapters/actions');
  return { ...real, publishChapter: h.publish };
});

import { publishChapter, VERIFICATION_REQUIRED_PAID_MESSAGE } from '../../lib/chapters/actions';
import { getChapterAction, publishChapterAction } from '@/app/studio/[workId]/chapters/[chapterId]/actions';

const emailOnly = { id: 'o', identities: [{ provider: 'email' }] };
const kakao = { id: 'o', identities: [{ provider: 'email' }, { provider: 'kakao' }] };

beforeEach(() => {
  vi.clearAllMocks();
  h.user = emailOnly;
  h.publish.mockResolvedValue({ ok: true, chapterId: 'c1' });
});

describe('VERIFICATION_REQUIRED_PAID_MESSAGE (D-14)', () => {
  it('points to social linking and no longer mentions phone verification', () => {
    expect(VERIFICATION_REQUIRED_PAID_MESSAGE).toBe(
      '카카오·구글 계정을 연결해 본인 확인을 마친 계정만 유료 회차를 발행할 수 있어요. 무료로 발행하거나 본인 확인 후 다시 시도해 주세요.',
    );
    expect(VERIFICATION_REQUIRED_PAID_MESSAGE).not.toContain('번호');
  });
});

describe('publishChapter verification gate (0051)', () => {
  function fakeSupabase(updateError: { message: string } | null) {
    const owned = { eq: () => owned, is: () => owned, maybeSingle: async () => ({ data: { id: 'c1' } }) };
    return {
      from: () => ({
        select: () => owned,
        update: () => ({ eq: async () => ({ error: updateError }) }),
      }),
    } as never;
  }

  it('maps the DB gate error to the message and the verificationRequired signal', async () => {
    const real = await vi.importActual<typeof import('@/lib/chapters/actions')>('@/lib/chapters/actions');
    const res = await real.publishChapter(fakeSupabase({ message: 'verification_required_for_paid' }), {
      ownerId: 'o', chapterId: 'c1', priceTier: 30,
    });
    expect(res).toEqual({ ok: false, error: VERIFICATION_REQUIRED_PAID_MESSAGE, verificationRequired: true });
    expect(publishChapter).toBe(h.publish);
  });
});

describe('publishChapterAction (AUTH-11, works without 0051)', () => {
  it('refuses a paid publish from an unverified account without touching the chapter', async () => {
    const res = await publishChapterAction('w1', 'c1', 30);
    expect(res).toEqual({ ok: false, error: VERIFICATION_REQUIRED_PAID_MESSAGE, verificationRequired: true });
    expect(h.publish).not.toHaveBeenCalled();
  });

  it('lets an unverified account publish for free', async () => {
    expect(await publishChapterAction('w1', 'c1', null)).toEqual({ ok: true, chapterId: 'c1' });
    expect(h.publish).toHaveBeenCalledWith(expect.anything(), { ownerId: 'o', chapterId: 'c1', priceTier: null });
  });

  it('lets a social-verified or phone-verified account publish paid', async () => {
    h.user = kakao;
    expect((await publishChapterAction('w1', 'c1', 30)).ok).toBe(true);
    h.user = { id: 'o', identities: [{ provider: 'email' }], phone_confirmed_at: '2026-12-01T00:00:00Z' };
    expect((await publishChapterAction('w1', 'c1', 50)).ok).toBe(true);
    expect(h.publish).toHaveBeenCalledTimes(2);
  });

  it('passes the DB trigger signal through when the server check is bypassed', async () => {
    h.user = kakao;
    h.publish.mockResolvedValue({ ok: false, error: VERIFICATION_REQUIRED_PAID_MESSAGE, verificationRequired: true });
    expect((await publishChapterAction('w1', 'c1', 30)).verificationRequired).toBe(true);
  });
});

describe('getChapterAction isVerified (D-13·D-16)', () => {
  it('reports the server verification state with the chapter', async () => {
    expect((await getChapterAction('c1'))?.isVerified).toBe(false);
    h.user = kakao;
    expect((await getChapterAction('c1'))?.isVerified).toBe(true);
  });
});
