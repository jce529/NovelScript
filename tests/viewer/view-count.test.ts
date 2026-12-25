import { describe, it, expect, afterAll, vi } from 'vitest';
import { adminClient, anonClient, createTestUser, deleteTestUser } from '../helpers/db';
import { incrementChapterView } from '../../lib/reader/views';

const request = vi.hoisted(() => ({ ip: '' }));
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => (name === 'x-forwarded-for' ? request.ip : 'view-count.test') }),
}));

describe('incrementChapterView (A-07: once per person per 24 hours)', () => {
  const admin = adminClient();
  const users: string[] = [];

  afterAll(async () => {
    for (const id of users) {
      await deleteTestUser(id).catch(() => {});
    }
  });

  async function createWorkWithPublishedAndUnpublishedChapter() {
    const owner = await createTestUser();
    users.push(owner.id);

    const { data: workId, error } = await admin.rpc('create_work', {
      p_owner_id: owner.id,
      p_title: '테스트 작품',
      p_synopsis: null,
      p_cover_image_url: null,
      p_genre: null,
    });
    if (error) throw error;

    const { data: publishedChapter, error: pubErr } = await admin
      .from('chapters')
      .insert({ work_id: workId as string, title: '1화', order_index: 1 })
      .select('id')
      .single();
    if (pubErr) throw pubErr;
    await admin.from('chapters').update({ is_published: true }).eq('id', publishedChapter!.id);

    const { data: unpublishedChapter, error: unpubErr } = await admin
      .from('chapters')
      .insert({ work_id: workId as string, title: '2화', order_index: 2 })
      .select('id')
      .single();
    if (unpubErr) throw unpubErr;

    return {
      workId: workId as string,
      chapterId: publishedChapter!.id as string,
      unpublishedChapterId: unpublishedChapter!.id as string,
    };
  }

  it('increments view_count by exactly 1 on a published chapter, called anonymously', async () => {
    const { chapterId } = await createWorkWithPublishedAndUnpublishedChapter();

    await incrementChapterView(anonClient(), { chapterId });

    const { data } = await admin.from('chapters').select('view_count').eq('id', chapterId).single();
    expect(data!.view_count).toBe(1);
  });

  it('stays at 1 when the same guest reopens and rises for a guest on another network', async () => {
    const { chapterId } = await createWorkWithPublishedAndUnpublishedChapter();

    request.ip = '203.0.113.7';
    await incrementChapterView(anonClient(), { chapterId });
    await incrementChapterView(anonClient(), { chapterId });
    request.ip = '198.51.100.9';
    await incrementChapterView(anonClient(), { chapterId });

    const { data } = await admin.from('chapters').select('view_count').eq('id', chapterId).single();
    expect(data!.view_count).toBe(2);
  });

  it('does not throw and does not change view_count for an unpublished chapter', async () => {
    const { unpublishedChapterId } = await createWorkWithPublishedAndUnpublishedChapter();

    await expect(incrementChapterView(anonClient(), { chapterId: unpublishedChapterId })).resolves.toBeUndefined();

    const { data } = await admin.from('chapters').select('view_count').eq('id', unpublishedChapterId).single();
    expect(data!.view_count).toBe(0);
  });
});
