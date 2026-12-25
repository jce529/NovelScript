import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  DashboardWorkCard,
  DashboardWorkGrid,
  buildWorkCardView,
  formatKstMonthDay,
  resolveWorkGridState,
  workHomeHref,
  workSelectionHref,
} from '../../components/studio/dashboard-work-grid';
import type { DashboardChapterRow, DashboardWork } from '../../lib/studio/dashboard-data';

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

function work(partial: Partial<DashboardWork> = {}): DashboardWork {
  const chapters = partial.chapters ?? [
    chapter({ id: 'c1', orderIndex: 1 }),
    chapter({ id: 'c2', orderIndex: 2, priceTier: 1, publishedAt: '2026-12-14T16:30:00Z' }),
  ];
  return {
    id: 'w-1',
    title: '달빛 아래 서고',
    coverImageUrl: null,
    serialStatus: 'ongoing',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-12-14T16:30:00Z',
    lastActivityAt: '2026-12-14T16:30:00Z',
    chapters,
    liveChapterCount: 2,
    latestLiveChapter: { id: 'c2', number: 2, publishedAt: '2026-12-14T16:30:00Z' },
    cardMetrics: {
      status: 'ok',
      summary: { workId: 'w-1', reachedReaders: 12, completionRate: 0.634, retentionRate: 0.415, sampleSufficient: true },
    },
    ...partial,
  };
}

const draft = (): DashboardWork =>
  work({
    id: 'w-draft',
    title: '임시 작품',
    chapters: [chapter({ id: 'd1', orderIndex: 1, published: false, publishedAt: null })],
    liveChapterCount: 0,
    latestLiveChapter: null,
    cardMetrics: { status: 'ok', summary: null },
  });

const noop = () => {};

describe('pure helpers', () => {
  it('builds selection and home hrefs from the owner-scoped DTO id', () => {
    expect(workSelectionHref('w-1')).toBe('/studio/dashboard?work=w-1');
    expect(workSelectionHref('a b&c')).toBe('/studio/dashboard?work=a%20b%26c');
    expect(workHomeHref('w-1')).toBe('/studio/w-1');
  });

  it('formats dates as KST M월 D일 without zero padding', () => {
    // 2026-12-14T16:30Z = 2026-12-15 01:30 KST
    expect(formatKstMonthDay('2026-12-14T16:30:00Z')).toBe('12월 15일');
    expect(formatKstMonthDay('2026-03-04T00:00:00Z')).toBe('3월 4일');
    expect(formatKstMonthDay(null)).toBeNull();
    expect(formatKstMonthDay('not-a-date')).toBeNull();
  });

  it('derives card view via dashboard-derive (chips, latest line, rates)', () => {
    const view = buildWorkCardView(work());
    expect(view.serialChip).toEqual({ label: '연재중', tone: 'indigo' });
    expect(view.priceChip.label).toBe('유료 2화~');
    expect(view.latestLine).toBe('최신 2화 · 12월 15일 업데이트');
    expect(view.ratesLine).toBe('연독률 42% · 완독률 63%');
  });

  it('keeps draft works with 임시저장/미정 chips and no-live copy', () => {
    const view = buildWorkCardView(draft());
    expect(view.serialChip.label).toBe('임시저장');
    expect(view.priceChip.label).toBe('미정');
    expect(view.latestLine).toBe('아직 공개한 회차가 없어요');
    expect(view.ratesLine).toBe('연독률 — · 완독률 —');
  });

  it('hides public rates when sample is insufficient or card metrics failed', () => {
    const low = work({
      cardMetrics: {
        status: 'ok',
        summary: { workId: 'w-1', reachedReaders: 3, completionRate: 0.9, retentionRate: 0.8, sampleSufficient: false },
      },
    });
    expect(buildWorkCardView(low).ratesLine).toBe('연독률 — · 완독률 —');
    expect(buildWorkCardView(work({ cardMetrics: { status: 'error' } })).ratesLine).toBe('연독률 — · 완독률 —');
  });
});

describe('DashboardWorkCard markup', () => {
  it('renders a pressed selection button and a separate 작품 홈으로 link', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkCard, { work: work(), selected: true, onSelect: noop }),
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('href="/studio/w-1"');
    expect(html).toContain('aria-label="달빛 아래 서고 작품 홈으로"');
    expect(html).toContain('작품 홈으로');
    expect(html).toContain('border-primary');
    // 칩·제목·비율이 선택 버튼 안에 있어 접근 가능한 이름에 포함된다.
    const button = html.slice(html.indexOf('<button'), html.indexOf('</button>'));
    for (const text of ['연재중', '유료 2화~', '달빛 아래 서고', '최신 2화 · 12월 15일 업데이트', '연독률 42% · 완독률 63%']) {
      expect(button).toContain(text);
    }
    expect(button).not.toContain('<a');
  });

  it('renders unselected state, the default cover and — for insufficient samples', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkCard, { work: draft(), selected: false, onSelect: noop }),
    );
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain('border-primary');
    expect(html).toContain('data-slot="work-cover-default"');
    expect(html).not.toContain('<img');
    expect(html).toContain('임시저장');
    expect(html).toContain('연독률 — · 완독률 —');
  });

  it('renders a decorative cover image when present', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkCard, {
        work: work({ coverImageUrl: 'https://example.com/c.png' }),
        selected: false,
        onSelect: noop,
      }),
    );
    expect(html).toMatch(/<img[^>]*alt=""/);
    expect(html).toContain('src="https://example.com/c.png"');
    expect(html).toContain('object-cover');
  });
});

describe('DashboardWorkGrid list', () => {
  it('renders every work (drafts included) in an auto-fit grid with one pressed card', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkGrid, {
        works: { status: 'ok', works: [work(), draft()] },
        selectedWorkId: 'w-draft',
        onSelectWork: noop,
        onRetry: noop,
      }),
    );
    expect(html).toContain('작품 목록');
    expect(html).toContain('repeat(auto-fit,minmax(280px,1fr))');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
    expect(html).toContain('href="/studio/w-draft"');
    expect(html).toContain('임시 작품');
    // 버튼 안에 링크가 중첩되지 않는다.
    for (const segment of html.split('<button').slice(1)) {
      expect(segment.slice(0, segment.indexOf('</button>'))).not.toContain('<a');
    }
  });
});

describe('empty and error states', () => {
  it('resolveWorkGridState distinguishes list / empty / error', () => {
    expect(resolveWorkGridState({ status: 'ok', works: [work()] })).toBe('list');
    expect(resolveWorkGridState({ status: 'ok', works: [draft()] })).toBe('list');
    expect(resolveWorkGridState({ status: 'ok', works: [] })).toBe('empty');
    expect(resolveWorkGridState({ status: 'error' })).toBe('error');
    expect(resolveWorkGridState(null)).toBe('error');
  });

  it('renders the board-30 empty panel with a /studio/works/new CTA and no editor tour', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkGrid, {
        works: { status: 'ok', works: [] },
        selectedWorkId: null,
        onSelectWork: noop,
        onRetry: noop,
      }),
    );
    expect(html).toContain('아직 작품이 없어요');
    expect(html).toContain('첫 작품을 만들고 설정집과 회차를 쓰기 시작해 보세요.');
    expect(html).toContain('href="/studio/works/new"');
    expect(html).toContain('새 작품 만들기');
    expect(html).not.toContain('에디터 먼저 둘러보기');
    expect(html).not.toContain('다시 시도');
    expect(html).not.toContain('aria-pressed');
  });

  it('renders the list error block with a 다시 시도 button and no CTA', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkGrid, {
        works: { status: 'error' },
        selectedWorkId: null,
        onSelectWork: noop,
        onRetry: noop,
      }),
    );
    expect(html).toContain('작품을 불러오지 못했어요');
    expect(html).toContain('새로고침해 주세요.');
    expect(html).toMatch(/<button[^>]*>[^<]*다시 시도<\/button>/);
    expect(html).not.toContain('/studio/works/new');
    expect(html).not.toContain('아직 작품이 없어요');
  });

  it('disables 다시 시도 while retrying', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardWorkGrid, {
        works: { status: 'error' },
        selectedWorkId: null,
        onSelectWork: noop,
        onRetry: noop,
        retrying: true,
      }),
    );
    expect(html).toMatch(/<button[^>]*disabled/);
  });
});
