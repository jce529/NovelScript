import { describe, expect, it } from 'vitest';
import {
  deriveCardRates,
  deriveCompletionChart,
  deriveDropoffChart,
  deriveOwnerKpis,
  derivePriceChip,
  deriveSampleNote,
  deriveSerialChip,
  listLiveChapters,
  type DashboardChapter,
} from '@/lib/studio/dashboard-derive';
import type { ChapterDropoff, DropoffBuckets, WorkChapterMetric } from '@/lib/reader/reading-metrics';

const ch = (id: string, orderIndex: number, over: Partial<DashboardChapter> = {}): DashboardChapter => ({
  id,
  orderIndex,
  published: true,
  deleted: false,
  adminBlinded: false,
  priceTier: null,
  viewCount: 0,
  ...over,
});

const metric = (
  chapterId: string,
  orderIndex: number,
  reached: number,
  completed: number,
  nextOpened = 0,
): WorkChapterMetric => ({
  chapterId,
  orderIndex,
  reached,
  completed,
  completionRate: reached === 0 ? null : completed / reached,
  nextOpened,
  retentionRate: completed === 0 ? null : nextOpened / completed,
});

describe('chips (D-06, D-07)', () => {
  it('공개 회차 0개면 임시저장/미정', () => {
    const chapters = [ch('a', 1, { published: false }), ch('b', 2, { deleted: true }), ch('c', 3, { adminBlinded: true })];
    expect(deriveSerialChip(chapters, 'ongoing')).toEqual({ label: '임시저장', tone: 'gray' });
    expect(derivePriceChip(chapters).label).toBe('미정');
  });

  it('serial_status에 따라 연재중/완결', () => {
    const chapters = [ch('a', 1)];
    expect(deriveSerialChip(chapters, 'ongoing')).toEqual({ label: '연재중', tone: 'indigo' });
    expect(deriveSerialChip(chapters, 'completed')).toEqual({ label: '완결', tone: 'gray' });
  });

  it('첫 유료 공개 회차 순번(공개 기준 1부터)을 센다', () => {
    const chapters = [
      ch('a', 1, { published: false }),
      ch('b', 2),
      ch('c', 3),
      ch('d', 5, { priceTier: 'T1' }),
      ch('e', 4, { priceTier: 'T1' }),
    ];
    expect(derivePriceChip(chapters)).toMatchObject({ label: '유료 3화~', firstPaidNumber: 3 });
  });

  it('모두 무료면 무료', () => {
    expect(derivePriceChip([ch('a', 1), ch('b', 2, { priceTier: '' })]).label).toBe('무료');
  });

  it('order_index 동률은 id로 정렬', () => {
    expect(listLiveChapters([ch('b', 1), ch('a', 1)]).map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('card rates (D-09)', () => {
  it('표본 부족/null이면 null', () => {
    expect(
      deriveCardRates({ workId: 'w', reachedReaders: 3, completionRate: null, retentionRate: null, sampleSufficient: false }),
    ).toMatchObject({ completionRate: null, retentionPercent: null });
    expect(deriveCardRates(null).completionPercent).toBeNull();
  });
  it('충분하면 공개값을 반올림 표시', () => {
    const r = deriveCardRates({ workId: 'w', reachedReaders: 9, completionRate: 0.666, retentionRate: 0.5, sampleSufficient: true });
    expect(r.completionPercent).toBe(67);
    expect(r.retentionPercent).toBe(50);
  });
});

describe('sample note (D-10)', () => {
  it('1~4명은 표본 적음, 5명 이상은 기준만, 0명은 null', () => {
    expect(deriveSampleNote(2)).toEqual({ label: '독자 2명 기준 · 표본 적음', low: true });
    expect(deriveSampleNote(5)).toEqual({ label: '독자 5명 기준', low: false });
    expect(deriveSampleNote(0)).toBeNull();
  });
});

describe('owner KPIs (D-10)', () => {
  it('1~4명이어도 값을 보이고 가중 합산한다', () => {
    const chapters = [ch('a', 1, { viewCount: 10 }), ch('b', 2, { viewCount: 5 })];
    const kpi = deriveOwnerKpis({
      chapters,
      chapterMetrics: [metric('a', 1, 4, 2, 1), metric('b', 2, 1, 1, 0)],
      summary: { workId: 'w', reachedReaders: 4, completionRate: null, retentionRate: null, sampleSufficient: false },
    });
    expect(kpi.completionRate).toBeCloseTo(3 / 5);
    expect(kpi.retentionRate).toBeCloseTo(1 / 2); // 쌍 a->b만: 1/2
    expect(kpi.totalViews).toBe(15);
    expect(kpi.sample).toEqual({ label: '독자 4명 기준 · 표본 적음', low: true });
  });

  it('독자 수는 회차 reached 합이 아니다 (2명이 3회차 모두 읽음)', () => {
    const chapters = [ch('a', 1), ch('b', 2), ch('c', 3)];
    const metrics = [metric('a', 1, 2, 2, 2), metric('b', 2, 2, 2, 2), metric('c', 3, 2, 2, 0)];
    const withSummary = deriveOwnerKpis({
      chapters,
      chapterMetrics: metrics,
      summary: { workId: 'w', reachedReaders: 2, completionRate: null, retentionRate: null, sampleSufficient: false },
    });
    expect(withSummary.readerCount).toBe(2);
    expect(withSummary.sample?.label).toBe('독자 2명 기준 · 표본 적음');
    expect(deriveOwnerKpis({ chapters, chapterMetrics: metrics }).readerCount).toBe(2);
  });

  it('reachedReaders 없으면 공개 회차 reached 최댓값', () => {
    const kpi = deriveOwnerKpis({
      chapters: [ch('a', 1), ch('b', 2), ch('c', 3, { published: false })],
      chapterMetrics: [metric('a', 1, 3, 1), metric('b', 2, 1, 1), metric('c', 3, 9, 9)],
    });
    expect(kpi.readerCount).toBe(3);
  });

  it('유효 인접쌍: 다음 회차가 블라인드/삭제/미공개면 쌍 제외, 건너뛰지 않음', () => {
    for (const bad of [{ adminBlinded: true }, { deleted: true }, { published: false }] as const) {
      const kpi = deriveOwnerKpis({
        chapters: [ch('a', 1), ch('b', 2, bad), ch('c', 3)],
        chapterMetrics: [metric('a', 1, 4, 4, 4), metric('c', 3, 4, 2, 1)],
      });
      // a->b 불가, c는 마지막. 쌍 없음 -> null
      expect(kpi.retentionRate).toBeNull();
    }
  });

  it('(a) 둘 다 공개면 포함, (c) 마지막 회차 제외', () => {
    const kpi = deriveOwnerKpis({
      chapters: [ch('a', 1), ch('b', 2), ch('c', 3)],
      chapterMetrics: [metric('a', 1, 4, 4, 2), metric('b', 2, 4, 2, 1), metric('c', 3, 4, 4, 0)],
    });
    // 쌍: a->b, b->c. c의 completed(4)는 분모에서 제외. (2+1)/(4+2)
    expect(kpi.retentionRate).toBeCloseTo(3 / 6);
  });

  it('(d) 유효쌍 completed 합 0이면 연독률 null, reached 0이면 완독률 null', () => {
    const kpi = deriveOwnerKpis({
      chapters: [ch('a', 1), ch('b', 2)],
      chapterMetrics: [metric('a', 1, 3, 0), metric('b', 2, 0, 0)],
    });
    expect(kpi.retentionRate).toBeNull();
    expect(kpi.completionRate).toBe(0);
    const none = deriveOwnerKpis({ chapters: [ch('a', 1)], chapterMetrics: [] });
    expect(none.completionRate).toBeNull();
    expect(none.sample).toBeNull();
    expect(none.totalViews).toBe(0);
  });

  it('비공개 회차 조회수는 누적에서 제외', () => {
    const kpi = deriveOwnerKpis({
      chapters: [ch('a', 1, { viewCount: 7 }), ch('b', 2, { viewCount: 99, published: false })],
      chapterMetrics: [],
    });
    expect(kpi.totalViews).toBe(7);
  });
});

describe('completion chart (D-11/D-12)', () => {
  const chapters = [ch('a', 1), ch('b', 2), ch('c', 3), ch('d', 4), ch('e', 5)];

  it('null은 선을 끊고 하락 계산에서 제외한다', () => {
    const chart = deriveCompletionChart(chapters, [
      metric('a', 1, 10, 9),
      metric('b', 2, 10, 8),
      metric('c', 3, 0, 0),
      metric('d', 4, 10, 1),
      metric('e', 5, 10, 1),
    ]);
    expect(chart.segments).toEqual([[0, 1], [3, 4]]);
    expect(chart.nullCount).toBe(1);
    // b->c, c->d 쌍은 제외. a->b 10%p가 최대.
    expect(chart.markerIndex).toBe(1);
    expect(chart.insight?.chip).toBe('2화에서 10%p 하락');
    expect(chart.points[2].y).toBeNull();
    expect(chart.points[0].x).toBeCloseTo(10);
  });

  it('동률은 앞쪽, 단독 점 구간 포함', () => {
    const chart = deriveCompletionChart(chapters.slice(0, 4), [
      metric('a', 1, 10, 8),
      metric('b', 2, 10, 6),
      metric('c', 3, 10, 4),
      metric('d', 4, 10, 5),
    ]);
    expect(chart.markerIndex).toBe(1);
    expect(chart.insight?.note).toBe('이 회차 앞뒤의 전개나 분량을 살펴보세요.');
    expect(chart.highest?.number).toBe(1);
    expect(chart.lowest?.number).toBe(3);
  });

  it('반올림 하락이 1%p 미만이면 마커 없음', () => {
    const chart = deriveCompletionChart(chapters.slice(0, 2), [metric('a', 1, 1000, 500), metric('b', 2, 1000, 496)]);
    expect(chart.markerIndex).toBeNull();
    expect(chart.insight).toEqual({ chip: '뚜렷한 하락이 없어요', note: null });
  });

  it('증가만 있으면 마커 없음, 회차 1개면 인사이트 없음', () => {
    expect(deriveCompletionChart(chapters.slice(0, 2), [metric('a', 1, 10, 3), metric('b', 2, 10, 8)]).markerIndex).toBeNull();
    const one = deriveCompletionChart(chapters.slice(0, 1), [metric('a', 1, 10, 3)]);
    expect(one.insight).toBeNull();
    expect(one.segments).toEqual([[0]]);
  });

  it('공개 회차 0개 또는 전부 null이면 empty', () => {
    expect(deriveCompletionChart([ch('a', 1, { published: false })], []).empty).toBe(true);
    expect(deriveCompletionChart(chapters.slice(0, 2), [metric('a', 1, 0, 0)]).empty).toBe(true);
  });

  it('표시 번호는 공개 회차 기준', () => {
    const chart = deriveCompletionChart(
      [ch('x', 1, { published: false }), ch('a', 2), ch('b', 3)],
      [metric('a', 2, 10, 9), metric('b', 3, 10, 5)],
    );
    expect(chart.insight?.chip).toBe('2화에서 40%p 하락');
  });
});

describe('dropoff chart (D-11/D-12, A3/A4)', () => {
  const dropoff = (buckets: number[], completed: number): ChapterDropoff => ({
    chapterId: 'c1',
    bucketCount: 20,
    buckets: buckets as DropoffBuckets,
    reached: buckets.reduce((s, n) => s + n, 0) + completed,
    completed,
  });
  const zeros = () => new Array<number>(20).fill(0);

  it('21점, 100에서 시작, completed/reached로 끝, 단조 비증가', () => {
    const b = zeros();
    b[0] = 1;
    b[3] = 3;
    b[10] = 2;
    const chart = deriveDropoffChart(dropoff(b, 4), 2);
    expect(chart.points).toHaveLength(21);
    expect(chart.points[0].remaining).toBe(100);
    expect(chart.points[20].remaining).toBeCloseTo(40);
    for (let i = 1; i < 21; i += 1) {
      expect(chart.points[i].remaining).toBeLessThanOrEqual(chart.points[i - 1].remaining);
    }
    expect(chart.points[20].x).toBe(100);
    expect(chart.tableRows).toHaveLength(21);
  });

  it('마커는 (k+1)*5% 위치, 동률은 앞쪽', () => {
    const b = zeros();
    b[3] = 3;
    b[10] = 3;
    const chart = deriveDropoffChart(dropoff(b, 4), 7);
    expect(chart.markerBucket).toBe(3);
    expect(chart.markerIndex).toBe(4);
    expect(chart.markerPositionPercent).toBe(20);
    expect(chart.insight).toEqual({
      chip: '20% 지점에서 30%p 이탈',
      note: '7화 본문에서 독자가 가장 많이 떠난 위치예요. 해당 문단을 살펴보세요.',
    });
  });

  it('1%p 미만이면 마커 없음', () => {
    const b = zeros();
    b[5] = 1;
    const chart = deriveDropoffChart(dropoff(b, 500), 1);
    expect(chart.markerIndex).toBeNull();
    expect(chart.insight).toEqual({ chip: '뚜렷한 이탈 구간이 없어요', note: null });
  });

  it('reached=0이면 데이터 없음', () => {
    const chart = deriveDropoffChart(dropoff(zeros(), 0), 1);
    expect(chart.empty).toBe(true);
    expect(chart.points).toEqual([]);
    expect(chart.insight).toBeNull();
  });
});
