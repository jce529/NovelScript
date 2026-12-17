import { describe, expect, it } from 'vitest';

import type { DashboardChapterRow, DashboardWork, DashboardWorksResult } from '@/lib/studio/dashboard-data';
import { resolveDashboardSelection } from '@/lib/studio/dashboard-selection';

const OWN_A = '11111111-1111-4111-8111-111111111111';
const OWN_B = '22222222-2222-4222-8222-222222222222';
const FOREIGN = '99999999-9999-4999-8999-999999999999';

function chapter(partial: Partial<DashboardChapterRow> & { id: string; orderIndex: number }): DashboardChapterRow {
  return {
    published: true,
    deleted: false,
    adminBlinded: false,
    priceTier: null,
    viewCount: 0,
    publishedAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...partial,
  };
}

function work(id: string, chapters: DashboardChapterRow[]): DashboardWork {
  return {
    id,
    title: `작품 ${id.slice(0, 4)}`,
    coverImageUrl: null,
    serialStatus: 'ongoing',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    lastActivityAt: '2026-12-01T00:00:00Z',
    chapters,
    liveChapterCount: chapters.filter((c) => c.published && !c.deleted && !c.adminBlinded).length,
    latestLiveChapter: null,
    cardMetrics: { status: 'ok', summary: null },
  };
}

// Ordered as the loader returns them: most recent activity first.
const workA = work(OWN_A, [
  chapter({ id: 'a1', orderIndex: 1 }),
  chapter({ id: 'a2', orderIndex: 2 }),
  chapter({ id: 'a3', orderIndex: 3 }),
  chapter({ id: 'a4-draft', orderIndex: 4, published: false }),
]);
const workB = work(OWN_B, [chapter({ id: 'b1', orderIndex: 1 }), chapter({ id: 'b2', orderIndex: 2 })]);
const ok: DashboardWorksResult = { status: 'ok', works: [workA, workB] };

describe('resolveDashboardSelection', () => {
  it('defaults to the most recent work and its last live chapter', () => {
    const r = resolveDashboardSelection({ worksResult: ok });
    expect(r.listState).toBe('list');
    expect(r.work?.id).toBe(OWN_A);
    expect(r.chapter?.id).toBe('a3');
    expect(r.chapter?.number).toBe(3);
    expect(r.showEconomyAside).toBe(true);
  });

  it('honours an owned work id from the URL (case-insensitive, first array value)', () => {
    expect(resolveDashboardSelection({ worksResult: ok, workParam: OWN_B }).work?.id).toBe(OWN_B);
    expect(resolveDashboardSelection({ worksResult: ok, workParam: OWN_B.toUpperCase() }).work?.id).toBe(OWN_B);
    expect(resolveDashboardSelection({ worksResult: ok, workParam: [OWN_B, OWN_A] }).work?.id).toBe(OWN_B);
  });

  it("ignores another author's work id and falls back to the default work", () => {
    const r = resolveDashboardSelection({ worksResult: ok, workParam: FOREIGN, chapterParam: 'b1' });
    expect(r.work?.id).toBe(OWN_A);
    // chapter of a different (own) work is not accepted for the fallback work either
    expect(r.chapter?.id).toBe('a3');
  });

  it('ignores a missing / garbage work id', () => {
    expect(resolveDashboardSelection({ worksResult: ok, workParam: 'nope' }).work?.id).toBe(OWN_A);
    expect(resolveDashboardSelection({ worksResult: ok, workParam: '' }).work?.id).toBe(OWN_A);
    expect(resolveDashboardSelection({ worksResult: ok, workParam: null }).work?.id).toBe(OWN_A);
  });

  it('accepts a live chapter of the selected work', () => {
    const r = resolveDashboardSelection({ worksResult: ok, workParam: OWN_A, chapterParam: 'a1' });
    expect(r.chapter?.id).toBe('a1');
    expect(r.chapter?.number).toBe(1);
  });

  it('falls back to the last live chapter for an invalid chapter', () => {
    // unpublished chapter of the selected work
    expect(resolveDashboardSelection({ worksResult: ok, workParam: OWN_A, chapterParam: 'a4-draft' }).chapter?.id).toBe('a3');
    // chapter belonging to another work
    expect(resolveDashboardSelection({ worksResult: ok, workParam: OWN_A, chapterParam: 'b2' }).chapter?.id).toBe('a3');
    // unknown id
    expect(resolveDashboardSelection({ worksResult: ok, workParam: OWN_B, chapterParam: 'x' }).chapter?.id).toBe('b2');
  });

  it('returns a null chapter when the selected work has no live chapter', () => {
    const drafts = work(OWN_A, [chapter({ id: 'd1', orderIndex: 1, published: false })]);
    const r = resolveDashboardSelection({ worksResult: { status: 'ok', works: [drafts] }, chapterParam: 'd1' });
    expect(r.work?.id).toBe(OWN_A);
    expect(r.chapter).toBeNull();
  });

  it('empty list: no selection but the economy aside stays', () => {
    const r = resolveDashboardSelection({ worksResult: { status: 'ok', works: [] }, workParam: OWN_A });
    expect(r).toEqual({ listState: 'empty', work: null, chapter: null, showEconomyAside: true });
  });

  it('list error: no selection but the economy aside stays', () => {
    const r = resolveDashboardSelection({ worksResult: { status: 'error' }, workParam: OWN_A, chapterParam: 'a1' });
    expect(r).toEqual({ listState: 'error', work: null, chapter: null, showEconomyAside: true });
  });
});
