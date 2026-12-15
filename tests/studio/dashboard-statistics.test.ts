import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { DashboardChapterRow, DashboardSelection, DashboardWork } from '../../lib/studio/dashboard-data';
import type { ChapterDropoff, DropoffBuckets, WorkChapterMetric } from '../../lib/reader/reading-metrics';
import {
  initialStatisticsState,
  isStatisticsMode,
  onChapterPicked,
  onModeChanged,
  onWorkChanged,
} from '../../lib/studio/dashboard-statistics-state';
import { DashboardStatistics, DashboardStatisticsView } from '../../components/studio/dashboard-statistics';

// ---------------------------------------------------------------------------
// fixtures
// ---------------------------------------------------------------------------

const chapter = (id: string, orderIndex: number, over: Partial<DashboardChapterRow> = {}): DashboardChapterRow => ({
  id,
  orderIndex,
  published: true,
  deleted: false,
  adminBlinded: false,
  priceTier: null,
  viewCount: 0,
  publishedAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...over,
});

const metric = (chapterId: string, orderIndex: number, reached: number, completed: number, nextOpened = 0): WorkChapterMetric => ({
  chapterId,
  orderIndex,
  reached,
  completed,
  completionRate: reached > 0 ? completed / reached : null,
  nextOpened,
  retentionRate: completed > 0 ? nextOpened / completed : null,
});

const CHAPTERS: DashboardChapterRow[] = [
  chapter('c1', 1, { viewCount: 1000 }),
  chapter('c2', 2, { viewCount: 200 }),
  chapter('cx', 3, { published: false, viewCount: 999 }),
  chapter('c3', 4, { viewCount: 30 }),
  chapter('c4', 5, { viewCount: 4 }),
];

const work = (over: Partial<DashboardWork> = {}): DashboardWork => ({
  id: 'w1',
  title: '달빛 서고',
  coverImageUrl: null,
  serialStatus: 'ongoing',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  lastActivityAt: '2026-12-01T00:00:00Z',
  chapters: CHAPTERS,
  liveChapterCount: 4,
  latestLiveChapter: { id: 'c4', number: 4, publishedAt: '2026-12-01T00:00:00Z' },
  cardMetrics: {
    status: 'ok',
    summary: { workId: 'w1', reachedReaders: 10, completionRate: 0.6, retentionRate: 0.5, sampleSufficient: true },
  },
  ...over,
});

const METRICS: WorkChapterMetric[] = [
  metric('c1', 1, 10, 8, 8),
  metric('c2', 2, 10, 4, 0),
  metric('c3', 4, 0, 0, 0),
  metric('c4', 5, 5, 3, 0),
];

const buckets = (entries: Record<number, number>): DropoffBuckets =>
  Array.from({ length: 20 }, (_, k) => entries[k] ?? 0) as DropoffBuckets;

const dropoff = (chapterId: string, reached: number, completed: number, b: Record<number, number>): ChapterDropoff => ({
  chapterId,
  bucketCount: 20,
  buckets: buckets(b),
  reached,
  completed,
});

const selection = (over: Partial<DashboardSelection> = {}): DashboardSelection => ({
  work: work(),
  chapter: { ...CHAPTERS[4], number: 4 },
  stats: { status: 'ok', chapterMetrics: METRICS },
  bookmarks: { status: 'ok', count: 3128 },
  dropoff: { status: 'ok', chapterId: 'c4', dropoff: dropoff('c4', 10, 4, { 3: 4, 10: 2 }) },
  ...over,
});

const noop = () => {};
const handlers = { onModeChange: noop, onChapterPick: noop, onRetryStats: noop, onRetryDropoff: noop };

const view = (props: Partial<Parameters<typeof DashboardStatisticsView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(DashboardStatisticsView, {
      selection: selection(),
      mode: 'completion',
      chapterId: 'c4',
      ...handlers,
      ...props,
    })
  );

const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

// ---------------------------------------------------------------------------
// Task 1: 순수 상태 전환
// ---------------------------------------------------------------------------

describe('dashboard statistics state', () => {
  it('starts in completion mode on the last live chapter', () => {
    expect(initialStatisticsState(CHAPTERS)).toEqual({ mode: 'completion', chapterId: 'c4' });
  });

  it('keeps a preferred chapter only when it is live', () => {
    expect(initialStatisticsState(CHAPTERS, 'c2')).toEqual({ mode: 'completion', chapterId: 'c2' });
    expect(initialStatisticsState(CHAPTERS, 'cx')).toEqual({ mode: 'completion', chapterId: 'c4' });
    expect(initialStatisticsState(CHAPTERS, 'nope')).toEqual({ mode: 'completion', chapterId: 'c4' });
  });

  it('has no chapter when the work has no live chapters', () => {
    expect(initialStatisticsState([chapter('d1', 1, { published: false })])).toEqual({
      mode: 'completion',
      chapterId: null,
    });
    expect(initialStatisticsState([])).toEqual({ mode: 'completion', chapterId: null });
  });

  it('chapter pick switches to dropoff mode with that chapter', () => {
    const start = initialStatisticsState(CHAPTERS);
    expect(onChapterPicked(start, 'c2')).toEqual({ mode: 'dropoff', chapterId: 'c2' });
  });

  it('mode change keeps the chapter', () => {
    const picked = onChapterPicked(initialStatisticsState(CHAPTERS), 'c1');
    expect(onModeChanged(picked, 'completion')).toEqual({ mode: 'completion', chapterId: 'c1' });
    expect(onModeChanged(picked, 'dropoff')).toEqual({ mode: 'dropoff', chapterId: 'c1' });
  });

  it('work change resets to completion mode and the new work last live chapter', () => {
    const picked = onChapterPicked(initialStatisticsState(CHAPTERS), 'c1');
    const other = [chapter('o1', 1), chapter('o2', 2), chapter('o3', 3, { deleted: true })];
    expect(onWorkChanged(picked, other)).toEqual({ mode: 'completion', chapterId: 'o2' });
  });

  it('guards tab values', () => {
    expect(isStatisticsMode('completion')).toBe(true);
    expect(isStatisticsMode('dropoff')).toBe(true);
    expect(isStatisticsMode('other')).toBe(false);
    expect(isStatisticsMode(null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Task 1: KPI·탭·표본·오류 마크업
// ---------------------------------------------------------------------------

describe('DashboardStatisticsView', () => {
  it('renders title, description and tabs labelled 그래프 종류', () => {
    const html = view();
    expect(html).toContain('달빛 서고 · 통계');
    expect(html).toContain('스크롤 끝까지 읽은 독자의 비율이에요. 전체 기간 기준.');
    expect(html).toContain('aria-label="그래프 종류"');
    expect(html).toContain('회차별 완독률');
    expect(html).toContain('회차 내 이탈 구간');
    expect(count(html, /role="tab"/g)).toBe(2);
  });

  it('renders four KPIs in order with formatted values', () => {
    const html = view();
    const labels = ['연독률 (다음 화로 이어 읽음)', '평균 완독률', '누적 조회', '선호작'];
    const positions = labels.map((label) => html.indexOf(label));
    positions.forEach((p) => expect(p).toBeGreaterThan(-1));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // 연독률: 유효 인접쌍(c1→c2, c3→c4; c2 다음은 비공개 cx라 제외) 8/(8+0) = 100%, 평균 완독률 = 15/25 = 60%
    expect(html).toContain('>100%<');
    expect(html).toContain('>60%<');
    // 공개 회차 조회 합(비공개 cx 제외) 1000+200+30+4
    expect(html).toContain('>1,234<');
    expect(html).toContain('>3,128<');
    expect(html).toContain('<dl');
    expect(html).toContain('독자 10명 기준');
    expect(html).not.toContain('표본 적음');
  });

  it('puts aria-live only on heading, KPI and insight regions', () => {
    const html = view();
    expect(count(html, /aria-live="polite"/g)).toBe(3);
    expect(html).not.toMatch(/<svg[^>]*aria-live/);
  });

  it('shows small-sample amber note but keeps the numbers', () => {
    const html = view({
      selection: selection({
        work: work({
          cardMetrics: {
            status: 'ok',
            summary: { workId: 'w1', reachedReaders: 3, completionRate: 0.6, retentionRate: 0.5, sampleSufficient: false },
          },
        }),
      }),
    });
    expect(html).toContain('독자 3명 기준 · 표본 적음');
    expect(html).toContain('bg-amber-100');
    expect(html).toContain('>60%<');
    expect(count(html, /표본 적음/g)).toBe(1);
  });

  it('shows — and 데이터 없음 when no reader reached', () => {
    const zero = CHAPTERS.map((c) => metric(c.id, c.orderIndex, 0, 0));
    const html = view({
      selection: selection({
        work: work({ cardMetrics: { status: 'ok', summary: null } }),
        stats: { status: 'ok', chapterMetrics: zero },
      }),
    });
    expect(count(html, />—</g)).toBe(2);
    expect(html).toContain('데이터 없음');
    expect(html).toContain('발행한 회차가 생기면 통계가 쌓여요.');
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain('독자 0명');
  });

  it('shows — and 데이터 없음 when the work has no live chapters', () => {
    const drafts = [chapter('d1', 1, { published: false })];
    const html = view({
      selection: selection({
        work: work({ chapters: drafts, liveChapterCount: 0, latestLiveChapter: null, cardMetrics: { status: 'ok', summary: null } }),
        chapter: null,
        stats: { status: 'ok', chapterMetrics: [] },
        bookmarks: { status: 'ok', count: 0 },
        dropoff: null,
      }),
      chapterId: null,
    });
    expect(count(html, />—</g)).toBe(2);
    expect(html).toContain('>0<');
    expect(html).toContain('데이터 없음');
    expect(html).not.toContain('role="img"');
  });

  it('stats failure renders an in-card error with retry and no KPIs', () => {
    const html = view({ selection: selection({ stats: { status: 'error' } }) });
    expect(html).toContain('통계를 불러오지 못했어요');
    expect(html).toContain('잠시 후 다시 시도해 주세요. 계속되면 새로고침해 주세요.');
    expect(html).toContain('다시 시도');
    expect(html).toContain('달빛 서고 · 통계');
    expect(html).not.toContain('평균 완독률');
    expect(html).not.toContain('role="img"');
  });

  it('bookmark failure only blanks the 선호작 KPI', () => {
    const html = view({ selection: selection({ bookmarks: { status: 'error' } }) });
    expect(html).toContain('>100%<');
    expect(count(html, />—</g)).toBe(1);
  });

  it('dropoff failure only replaces the chart area', () => {
    const html = view({
      mode: 'dropoff',
      chapterId: 'c4',
      selection: selection({ dropoff: { status: 'error', chapterId: 'c4' } }),
    });
    expect(html).toContain('이 회차의 이탈 구간을 불러오지 못했어요.');
    expect(html).toContain('다시 시도');
    expect(html).not.toContain('통계를 불러오지 못했어요');
    expect(html).toContain('평균 완독률');
    // 다른 회차 버튼은 계속 동작한다.
    expect(count(html, /aria-pressed="(true|false)"/g)).toBe(4);
    expect(html).not.toContain('role="img"');
  });

  it('dropoff mode shows axis labels and pressed chapter buttons', () => {
    const html = view({ mode: 'dropoff', chapterId: 'c4' });
    for (const label of ['본문 시작', '25%', '50%', '75%', '본문 끝', '회차:']) expect(html).toContain(label);
    expect(count(html, /aria-pressed="true"/g)).toBe(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="4화"|aria-label="4화"[^>]*aria-pressed="true"/);
    expect(html).toContain('20% 지점에서 40%p 이탈');
    expect(html).toContain('4화 본문에서 독자가 가장 많이 떠난 위치예요. 해당 문단을 살펴보세요.');
  });

  it('dropoff mode adds a small-sample chip for 1-4 readers of the chapter', () => {
    const html = view({
      mode: 'dropoff',
      chapterId: 'c4',
      selection: selection({ dropoff: { status: 'ok', chapterId: 'c4', dropoff: dropoff('c4', 3, 1, { 0: 2 }) } }),
    });
    expect(html).toContain('독자 3명 기준 · 표본 적음');
  });

  it('dropoff mode shows a skeleton while the picked chapter loads', () => {
    const html = view({ mode: 'dropoff', chapterId: 'c2' });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('motion-reduce:animate-none');
  });

  it('completion mode renders chapter buttons with 44px mobile targets and accessible names', () => {
    const html = view();
    expect(html).toContain('aria-label="2화 이탈 구간 보기, 완독률 40%"');
    expect(html).toContain('aria-label="3화 이탈 구간 보기, 완독률 없음"');
    expect(html).toContain('min-h-11');
    expect(html).toContain('2화에서 40%p 하락');
    expect(html).toContain('이 회차 앞뒤의 전개나 분량을 살펴보세요.');
  });

  it('stats pending shows a reduced-motion skeleton with aria-busy', () => {
    const html = view({ statsPending: true });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('animate-pulse');
    expect(html).toContain('motion-reduce:animate-none');
    expect(html).not.toContain('평균 완독률');
  });

  it('never leaks reader identifiers', () => {
    const html = view();
    expect(html).not.toMatch(/user_?id|reader_?id/i);
  });
});

describe('DashboardStatistics (stateful wrapper)', () => {
  it('starts on the completion tab with the selected chapter', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardStatistics, {
        selection: selection(),
        onChapterPick: noop,
        onRetryStats: noop,
        onRetryDropoff: noop,
      })
    );
    expect(html).toContain('2화에서 40%p 하락');
    expect(html).not.toContain('본문 시작');
  });
});
