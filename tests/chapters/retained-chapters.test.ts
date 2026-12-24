import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { getPublicChapter, listPublicChapters } from '../../lib/chapters/actions';
import { unpublishNotice } from '../../lib/chapters/unpublish-notice';
import { listRetainedChapters } from '../../lib/reader/retained-chapters';
import { buildOwnedMeta } from '../../components/reader/library-owned-list';

/** 06 BUG-02: 공개가 중단된 소장 회차의 앱 경계. DB 판정은 owned-retention.database.test.ts. */
const row = (extra: Record<string, unknown> = {}) => ({
  work_id: 'w', work_title: '작품', cover_image_url: null, work_hidden: false, work_blinded: false,
  chapter_id: 'c2', title: '둘째', order_index: 1, price_tier: 30, view_count: 5, blinded: false, blind_reason: null, ...extra,
});

function client(opts: { chapters?: unknown[]; retained?: unknown[]; state?: string; rpcError?: { code: string; message: string } }) {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'order']) query[m] = () => query;
  query.maybeSingle = async () => ({ data: null, error: null });
  query.then = (resolve: (v: unknown) => unknown) => resolve({ data: opts.chapters ?? [], error: null });
  const rpc = vi.fn(async (name: string) => {
    if (name === 'list_retained_chapters') return { data: opts.retained ?? [], error: opts.rpcError ?? null };
    if (name === 'get_chapter_access_state') return { data: { state: opts.state ?? 'readable', entitled: true }, error: null };
    if (name === 'read_chapter_content') return { data: '본문', error: null };
    return { data: [], error: null };
  });
  return { supabase: { from: () => query, rpc } as unknown as SupabaseClient, rpc };
}

describe('retained chapters', () => {
  it('returns null for a hidden chapter the caller does not own', async () => {
    const { supabase, rpc } = client({});
    expect(await getPublicChapter(supabase, { chapterId: 'c2' })).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('read_chapter_content', expect.anything());
  });

  it('opens a hidden chapter the caller owns', async () => {
    const { supabase } = client({ retained: [row()] });
    expect(await getPublicChapter(supabase, { chapterId: 'c2' }))
      .toMatchObject({ id: 'c2', workId: 'w', content: '본문', accessState: 'readable', hidden: true });
  });

  it('never reads the body of a blinded hidden chapter', async () => {
    const { supabase, rpc } = client({ retained: [row({ blinded: true })], state: 'blinded' });
    expect(await getPublicChapter(supabase, { chapterId: 'c2' })).toMatchObject({ content: null, accessState: 'blinded', entitled: true });
    expect(rpc).not.toHaveBeenCalledWith('read_chapter_content', expect.anything());
  });

  it('merges owned hidden chapters into the TOC in chapter order', async () => {
    const chapters = [{ id: 'c1', title: '첫째', order_index: 0, price_tier: null }, { id: 'c3', title: '셋째', order_index: 2, price_tier: 30 }];
    const toc = await listPublicChapters(client({ chapters, retained: [row()] }).supabase, { workId: 'w' });
    expect(toc.map((c) => [c.id, c.hidden ?? false])).toEqual([['c1', false], ['c2', true], ['c3', false]]);
    expect(toc[1]).toMatchObject({ state: 'readable', entitled: true });
  });

  it('keeps the old behavior before 0072 is applied, but surfaces other errors', async () => {
    expect(await listRetainedChapters(client({ rpcError: { code: 'PGRST202', message: 'x' } }).supabase)).toEqual([]);
    await expect(listRetainedChapters(client({ rpcError: { code: '57014', message: 'timeout' } }).supabase)).rejects.toThrow('timeout');
  });

  it('tells the author what unpublishing means for readers who own the chapter', () => {
    expect(unpublishNotice(3)).toContain('소장한 독자가 3명 있어요');
    expect(unpublishNotice(3)).toContain('계속 읽을 수 있고');
    expect(unpublishNotice(0)).not.toContain('소장');
    expect(unpublishNotice(null)).toContain('소장한 독자가 있다면');
  });

  it('marks hidden chapters in the library row', () => {
    expect(buildOwnedMeta({ publicChapterCount: 4, ownedChapterCount: 2 })).toBe('4화 · 소장중 회차 2개');
    expect(buildOwnedMeta({ publicChapterCount: 4, ownedChapterCount: 2, hiddenChapterCount: 1 })).toBe('4화 · 소장중 회차 2개 · 비공개 1개');
    expect(buildOwnedMeta({ publicChapterCount: 0, ownedChapterCount: 2, workHidden: true })).toBe('비공개 작품 · 소장중 회차 2개');
  });
});
