import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); } }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: m.rpc }) }));

import AuthorLayout from '@/app/author/[authorId]/layout';

const ID = '00000000-0000-4000-8000-000000000001';
const open = (authorId = ID) => AuthorLayout({ params: Promise.resolve({ authorId }), children: 'page' });
const profile = [{ pen_name: '작가', pen_name_bio: null }];
const stats = (work_count: number) => [{ work_count, ongoing_count: work_count, completed_count: 0, subscriber_count: 0 }];
const answer = (p: object, s: object) =>
  m.rpc.mockImplementation(async (name: string) => (name === 'get_public_author_profile' ? p : s));

describe('작가 주소의 404', () => {
  beforeEach(() => m.rpc.mockReset());

  it('형식이 틀리면 DB를 부르지 않고 404', async () => {
    await expect(open('bad')).rejects.toThrow('NOT_FOUND');
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it('없는 작가는 404', async () => {
    answer({ data: [], error: null }, { data: [], error: null });
    await expect(open()).rejects.toThrow('NOT_FOUND');
  });
  it('공개 작품이 없는 작가도 404', async () => {
    answer({ data: profile, error: null }, { data: stats(0), error: null });
    await expect(open()).rejects.toThrow('NOT_FOUND');
  });
  it('정상 작가는 그대로 연다', async () => {
    answer({ data: profile, error: null }, { data: stats(1), error: null });
    expect(await open()).toBe('page');
  });
  it.each([
    ['프로필', { data: null, error: { message: 'x' } }, { data: stats(1), error: null }],
    ['통계', { data: profile, error: null }, { data: null, error: { message: 'x' } }],
    ['둘 다', { data: null, error: { message: 'x' } }, { data: null, error: { message: 'x' } }],
  ])('DB 장애(%s)는 404로 숨기지 않는다', async (_name, p, s) => {
    answer(p, s);
    expect(await open()).toBe('page');
  });
});
