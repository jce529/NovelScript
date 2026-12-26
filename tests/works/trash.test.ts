import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const access = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/write-access', async (original) => ({
  ...(await original<typeof import('@/lib/auth/write-access')>()), checkWriteAccess: access,
}));

import { deleteChapter, deleteWork, getWorkDeleteSummary, listTrash, restoreChapter, restoreWork } from '@/lib/works/trash';
import { chapterDeleteLines, HAS_CHILD_BRANCHES_NOTICE, trashMeta, trashTitle, workDeleteLines } from '@/lib/works/trash-view';
import { ageRatingLabel, ageRatingShortLabel, isAgeRating } from '@/lib/works/age-rating';
import { REPORT_CATEGORIES, reportCategoriesFor } from '@/lib/reader/reports';

const client = (data: unknown, message?: string) => {
  const rpc = vi.fn(async () => ({ data, error: message ? { message } : null }));
  return { supabase: { rpc } as unknown as SupabaseClient, rpc };
};
const ids = { ownerId: 'o', workId: 'w', chapterId: 'c' };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  access.mockResolvedValue({ ok: true });
});

describe('delete and restore', () => {
  it.each([
    [deleteWork, 'delete_work', { p_work_id: 'w' }], [restoreWork, 'restore_work', { p_work_id: 'w' }],
    [deleteChapter, 'delete_chapter', { p_chapter_id: 'c' }], [restoreChapter, 'restore_chapter', { p_chapter_id: 'c' }],
  ])('calls the matching RPC', async (fn, name, args) => {
    const { supabase, rpc } = client(null);
    expect(await fn(supabase, ids)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(name, args);
  });

  it('refuses a suspended writer before the RPC', async () => {
    access.mockResolvedValueOnce({ ok: false, code: 'suspended', error: '정지' });
    const { supabase, rpc } = client(null);
    expect((await deleteWork(supabase, ids)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['trash_expired', '30일이 지나서'], ['trash_not_found', '휴지통에서 찾을 수 없어요'],
    ['trash_parent_deleted', '먼저 되살려'], ['world_branch_has_children', '갈라진 작품을 먼저 삭제'], ['secret detail', '잠시 후 다시'],
  ])('explains %s in plain words', async (code, copy) => {
    const result = await restoreWork(client(null, code).supabase, ids);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining(copy) });
    expect(JSON.stringify(result)).not.toContain('secret detail');
  });

  it('returns null, not zero, when the summary is unknown', async () => {
    expect(await getWorkDeleteSummary(client(null, 'down').supabase, 'w')).toBeNull();
    expect(await getWorkDeleteSummary(client([{ chapter_count: 12, holder_count: 3, has_child_branches: false }]).supabase, 'w'))
      .toEqual({ chapterCount: 12, holderCount: 3, hasChildBranches: false });
    await expect(listTrash(client(null, 'down').supabase)).rejects.toThrow('trash_unavailable');
  });
});

describe('copy', () => {
  it('shows the chapter count and the holders in the confirm dialog', () => {
    const text = workDeleteLines({ chapterCount: 12, holderCount: 3, hasChildBranches: false }).join(' ');
    expect(text).toContain('회차 12개');
    expect(text).toContain('30일');
    expect(text).toContain('소장한 독자 3명');
    expect(workDeleteLines({ chapterCount: 0, holderCount: 0, hasChildBranches: false }).join(' ')).not.toContain('소장');
    expect(workDeleteLines(null).join(' ')).toContain('소장한 독자가 있다면');
    expect(workDeleteLines({ chapterCount: 1, holderCount: 0, hasChildBranches: true })).toEqual([HAS_CHILD_BRANCHES_NOTICE]);
    expect(chapterDeleteLines(2).join(' ')).toContain('소장한 독자 2명');
    expect(chapterDeleteLines(null).join(' ')).toContain('소장한 독자가 있다면');
  });

  it('names trash rows with the Korean date', () => {
    const item = { kind: 'work' as const, workId: 'w', chapterId: null, workTitle: '검은 등대', chapterTitle: null, chapterCount: 12, deletedAt: '2026-12-24T16:00:00Z', daysLeft: 30 };
    expect(trashMeta(item)).toBe('작품 · 회차 12개 · 12월 25일에 삭제');
    expect(trashTitle({ ...item, kind: 'chapter', chapterTitle: '3화' })).toBe('검은 등대 · 3화');
  });

  it('labels only the three ratings', () => {
    expect(['all', '12', '15'].map((r) => ageRatingLabel(r))).toEqual(['전체', '12세 이상', '15세 이상']);
    expect(ageRatingShortLabel('15')).toBe('15세');
    for (const value of ['19', '', null, undefined]) {
      expect(isAgeRating(value)).toBe(false);
      expect(ageRatingLabel(value)).toBeNull();
    }
  });

  it('offers the cover reason for works only', () => {
    expect(reportCategoriesFor(null)).toEqual([...REPORT_CATEGORIES]);
    expect(reportCategoriesFor('c')).not.toContain('부적절한 표지');
    expect(reportCategoriesFor('c')).toHaveLength(REPORT_CATEGORIES.length - 1);
  });
});
