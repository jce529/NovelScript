import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ db: vi.fn(), user: null as { id: string } | null }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: m.user } }) }, from: m.db, rpc: m.db }),
}));

import WorkPage from '@/app/works/[workId]/page';
import WorldTreePage from '@/app/works/[workId]/world-tree/page';
import ViewerPage from '@/app/works/[workId]/chapters/[chapterId]/page';
import StudioWorkLayout from '@/app/studio/[workId]/layout';
import StudioWorkPage from '@/app/studio/[workId]/page';
import StudioChaptersPage from '@/app/studio/[workId]/chapters/page';
import StudioSettingsPage from '@/app/studio/[workId]/settings/page';
import StudioReviewPage from '@/app/studio/[workId]/review/page';
import StudioProposalPage from '@/app/studio/[workId]/review/[proposalId]/page';
import StudioWorldPage from '@/app/studio/[workId]/world/page';
import StudioTimelinePage from '@/app/studio/[workId]/world/timeline/page';
import ChapterEditorLayout from '@/app/studio/[workId]/chapters/[chapterId]/layout';
import KbNodeEditorLayout from '@/app/studio/[workId]/kb/[nodeId]/layout';
import { getPublicWork } from '@/lib/works/actions';

const OK = '00000000-0000-4000-8000-000000000001';
const BAD = 'not-a-uuid';
const searchParams = Promise.resolve({});
const p = <T extends object>(value: T) => Promise.resolve(value);

const cases: Array<[string, () => Promise<unknown>]> = [
  ['works/[workId]', () => WorkPage({ params: p({ workId: BAD }) })],
  ['works/[workId]/world-tree', () => WorldTreePage({ params: p({ workId: BAD }) })],
  ['viewer: 작품·회차 모두 잘못됨', () => ViewerPage({ params: p({ workId: BAD, chapterId: BAD }) })],
  ['viewer: 작품만 잘못됨', () => ViewerPage({ params: p({ workId: BAD, chapterId: OK }) })],
  ['viewer: 회차만 잘못됨', () => ViewerPage({ params: p({ workId: OK, chapterId: BAD }) })],
  ['studio layout', () => StudioWorkLayout({ params: p({ workId: BAD }), children: null })],
  ['studio home', () => StudioWorkPage({ params: p({ workId: BAD }) })],
  ['studio chapters', () => StudioChaptersPage({ params: p({ workId: BAD }) })],
  ['studio settings', () => StudioSettingsPage({ params: p({ workId: BAD }) })],
  ['studio world', () => StudioWorldPage({ params: p({ workId: BAD }), searchParams })],
  ['studio timeline', () => StudioTimelinePage({ params: p({ workId: BAD }), searchParams })],
  ['studio chapter editor', () => ChapterEditorLayout({ params: p({ workId: OK, chapterId: BAD }), children: null })],
  ['studio kb editor', () => KbNodeEditorLayout({ params: p({ workId: OK, nodeId: BAD }), children: null })],
];

describe('주소의 ID 형식 확인', () => {
  beforeEach(() => { m.db.mockReset(); m.user = { id: OK }; });

  it.each(cases)('%s: 형식이 틀리면 DB를 부르지 않고 404', async (_name, open) => {
    await expect(open()).rejects.toThrow('NOT_FOUND');
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each([
    ['review', () => StudioReviewPage({ params: p({ workId: BAD }), searchParams })],
    ['review/[proposalId]', () => StudioProposalPage({ params: p({ workId: OK, proposalId: BAD }) })],
  ])('studio %s: 형식이 틀리면 404', async (_name, open) => {
    m.db.mockImplementation(() => { throw new Error('DB'); });
    await expect(open()).rejects.toThrow('NOT_FOUND');
  });

  it('편집 화면은 형식이 맞으면 그대로 연다', async () => {
    expect(await ChapterEditorLayout({ params: p({ workId: OK, chapterId: OK }), children: 'x' })).toBe('x');
    expect(await KbNodeEditorLayout({ params: p({ workId: OK, nodeId: OK }), children: 'x' })).toBe('x');
  });
});

describe('getPublicWork', () => {
  const client = (result: object) => {
    const q: Record<string, unknown> = {};
    q.select = () => q; q.eq = () => q; q.is = () => q; q.maybeSingle = async () => result;
    return { from: () => q } as never;
  };

  it('없는 작품은 null이다', async () => {
    expect(await getPublicWork(client({ data: null, error: null }), { workId: OK })).toBeNull();
  });

  it('DB 장애는 없는 작품으로 숨기지 않고, DB 문구도 담지 않는다', async () => {
    const failed = getPublicWork(client({ data: null, error: { message: 'connection refused' } }), { workId: OK });
    await expect(failed).rejects.toThrow('public_work_unavailable');
  });
});
