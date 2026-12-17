/**
 * 30-03 (HUB-01, HUB-02): 작가 대시보드의 칩·표본 문구·KPI·그래프 수학을 고정하는 순수 함수 모듈.
 * 렌더링·네트워크·DB 접근은 없다. 30-04 로더가 RPC DTO(lib/reader/reading-metrics.ts)와 전체 회차
 * 목록(`DashboardChapter[]`)을 넘기면 30-05/06 UI가 결과를 그대로 그린다.
 *
 * 규칙 요약(D-05~D-12, UI-SPEC A3/A4):
 *  - 공개(live) 회차 = published && deleted 아님 && admin_blinded 아님 (0054 live_chapters).
 *  - 유효 인접쌍 = 전체 회차를 (orderIndex, id)로 정렬했을 때 live 회차와 바로 다음 회차가 모두 live
 *    (0054 ordered_chapters/lead). 다음 공개 회차로 건너뛰지 않는다.
 *  - 비율은 0~1 그대로 유지하고, 반올림은 표시용 필드(`*Percent`, `dropRounded`)에만 적용한다.
 */

import {
  DROPOFF_BUCKET_COUNT,
  type ChapterDropoff,
  type WorkChapterMetric,
  type WorkReadingMetrics,
} from '../reader/reading-metrics';
import { MIN_SAMPLE_READERS } from '../reader/completion';

/** 30-04 로더가 채우는 최소 회차 필드(비공개·삭제·블라인드 포함 전체 목록). */
export type DashboardChapter = {
  id: string;
  orderIndex: number;
  published: boolean;
  /** deleted_at이 null이 아니면 true. */
  deleted: boolean;
  adminBlinded: boolean;
  /** 유료 회차의 price_tier. 무료면 null/undefined/빈 문자열. */
  priceTier?: string | number | null;
  viewCount: number;
};

export type SerialStatus = 'ongoing' | 'completed';
export type ChipTone = 'indigo' | 'gray';
export type Chip = { label: string; tone: ChipTone };

/** 표시 값은 소수 비율(0~1) 그대로 두되 퍼센트 표시용 반올림 정수를 같이 준다. */
const toPercent = (rate: number): number => rate * 100;
const roundPercent = (percent: number): number => Math.round(percent);

export function isLiveChapter(chapter: DashboardChapter): boolean {
  return chapter.published && !chapter.deleted && !chapter.adminBlinded;
}

const compareChapters = (a: DashboardChapter, b: DashboardChapter): number =>
  a.orderIndex !== b.orderIndex ? a.orderIndex - b.orderIndex : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** `order_index, id` 정렬 복사본(비공개 포함 전체). */
export function sortChapters(chapters: readonly DashboardChapter[]): DashboardChapter[] {
  return [...chapters].sort(compareChapters);
}

export type LiveChapter = DashboardChapter & {
  /** 공개 회차 정렬 기준 1부터 센 표시 번호(`N화`). */
  number: number;
};

/** 공개 회차만 정렬해 `number`(1부터)를 붙인다. */
export function listLiveChapters(chapters: readonly DashboardChapter[]): LiveChapter[] {
  return sortChapters(chapters)
    .filter(isLiveChapter)
    .map((chapter, index) => ({ ...chapter, number: index + 1 }));
}

/** D-06 연재 상태 칩. */
export function deriveSerialChip(chapters: readonly DashboardChapter[], serialStatus: SerialStatus): Chip {
  if (!chapters.some(isLiveChapter)) return { label: '임시저장', tone: 'gray' };
  return serialStatus === 'completed' ? { label: '완결', tone: 'gray' } : { label: '연재중', tone: 'indigo' };
}

const hasPriceTier = (tier: DashboardChapter['priceTier']): boolean =>
  tier !== null && tier !== undefined && !(typeof tier === 'string' && tier.trim() === '');

/** D-07 무료/유료 칩. `firstPaidNumber`는 공개 회차 기준 1부터 센 번호. */
export function derivePriceChip(chapters: readonly DashboardChapter[]): Chip & { firstPaidNumber: number | null } {
  const live = listLiveChapters(chapters);
  if (live.length === 0) return { label: '미정', tone: 'gray', firstPaidNumber: null };
  const firstPaid = live.find((chapter) => hasPriceTier(chapter.priceTier));
  if (!firstPaid) return { label: '무료', tone: 'gray', firstPaidNumber: null };
  return { label: `유료 ${firstPaid.number}화~`, tone: 'gray', firstPaidNumber: firstPaid.number };
}

/** D-09 카드 비율: 공개 요약 값만 사용. 표본 부족/null이면 null(표시 `—`). */
export function deriveCardRates(summary: WorkReadingMetrics | null | undefined): {
  completionRate: number | null;
  retentionRate: number | null;
  completionPercent: number | null;
  retentionPercent: number | null;
} {
  const usable = summary != null && summary.sampleSufficient;
  const completionRate = usable ? summary.completionRate : null;
  const retentionRate = usable ? summary.retentionRate : null;
  return {
    completionRate,
    retentionRate,
    completionPercent: completionRate === null ? null : roundPercent(toPercent(completionRate)),
    retentionPercent: retentionRate === null ? null : roundPercent(toPercent(retentionRate)),
  };
}

/** 표본 문구. 독자 0명이면 null. */
export function deriveSampleNote(readerCount: number): { label: string; low: boolean } | null {
  if (!Number.isFinite(readerCount) || readerCount <= 0) return null;
  const low = readerCount < MIN_SAMPLE_READERS;
  return { label: low ? `독자 ${readerCount}명 기준 · 표본 적음` : `독자 ${readerCount}명 기준`, low };
}

export type OwnerKpis = {
  readerCount: number;
  /** 0~1 또는 null(분모 0). */
  completionRate: number | null;
  retentionRate: number | null;
  completionPercent: number | null;
  retentionPercent: number | null;
  totalViews: number;
  sample: { label: string; low: boolean } | null;
};

/**
 * D-10 본인 KPI. 공개 sample suppression을 재사용하지 않는다(1~4명이어도 값 표시).
 *  - 평균 완독률 = sum(completed)/sum(reached), 공개 회차 대상.
 *  - 연독률 = 유효 인접쌍 sum(nextOpened)/sum(completed).
 *  - 독자 N = work_reading_metrics.reachedReaders, 없으면 공개 회차 reached 최댓값(합산 금지).
 *  - 누적 조회 = 공개 회차 view_count 합.
 */
export function deriveOwnerKpis(input: {
  chapters: readonly DashboardChapter[];
  chapterMetrics: readonly WorkChapterMetric[];
  summary?: WorkReadingMetrics | null;
}): OwnerKpis {
  const sorted = sortChapters(input.chapters);
  const metricById = new Map(input.chapterMetrics.map((metric) => [metric.chapterId, metric]));

  let reachedSum = 0;
  let completedSum = 0;
  let reachedMax = 0;
  let totalViews = 0;
  let pairCompleted = 0;
  let pairNextOpened = 0;

  sorted.forEach((chapter, index) => {
    if (!isLiveChapter(chapter)) return;
    totalViews += chapter.viewCount;
    const metric = metricById.get(chapter.id);
    const reached = metric?.reached ?? 0;
    const completed = metric?.completed ?? 0;
    reachedSum += reached;
    completedSum += completed;
    reachedMax = Math.max(reachedMax, reached);

    const next = sorted[index + 1];
    if (next && isLiveChapter(next)) {
      pairCompleted += completed;
      pairNextOpened += metric?.nextOpened ?? 0;
    }
  });

  const readerCount = input.summary?.reachedReaders ?? reachedMax;
  const completionRate = reachedSum > 0 ? completedSum / reachedSum : null;
  const retentionRate = pairCompleted > 0 ? pairNextOpened / pairCompleted : null;

  return {
    readerCount,
    completionRate,
    retentionRate,
    completionPercent: completionRate === null ? null : roundPercent(toPercent(completionRate)),
    retentionPercent: retentionRate === null ? null : roundPercent(toPercent(retentionRate)),
    totalViews,
    sample: deriveSampleNote(readerCount),
  };
}

// ---------------------------------------------------------------------------
// 그래프
// ---------------------------------------------------------------------------

const TIE_EPSILON = 1e-9;

export type CompletionPoint = {
  chapterId: string;
  /** 공개 회차 기준 1부터 센 표시 번호. */
  number: number;
  /** 0~100 또는 null(도달 0). */
  value: number | null;
  valuePercent: number | null;
  reached: number;
  completed: number;
  /** SVG 좌표(0~100). x = (i+0.5)/N*100, y = 100-value. null이면 y도 null. */
  x: number;
  y: number | null;
};

export type CompletionChart = {
  empty: boolean;
  points: CompletionPoint[];
  /** null이 아닌 점의 연속 구간(points 인덱스 배열). 길이 1이면 단독 점. */
  segments: number[][];
  /** 최대 하락의 뒤쪽 점 인덱스. 없으면 null. */
  markerIndex: number | null;
  dropRounded: number | null;
  insight: { chip: string; note: string } | { chip: string; note: null } | null;
  nullCount: number;
  highest: CompletionPoint | null;
  lowest: CompletionPoint | null;
};

/** D-11/D-12 모드 1: 회차별 완독률 꺾은선. */
export function deriveCompletionChart(
  chapters: readonly DashboardChapter[],
  chapterMetrics: readonly WorkChapterMetric[],
): CompletionChart {
  const live = listLiveChapters(chapters);
  const metricById = new Map(chapterMetrics.map((metric) => [metric.chapterId, metric]));
  const total = live.length;

  const points: CompletionPoint[] = live.map((chapter, i) => {
    const metric = metricById.get(chapter.id);
    const rate = metric?.completionRate ?? null;
    const value = rate === null ? null : toPercent(rate);
    return {
      chapterId: chapter.id,
      number: chapter.number,
      value,
      valuePercent: value === null ? null : roundPercent(value),
      reached: metric?.reached ?? 0,
      completed: metric?.completed ?? 0,
      x: ((i + 0.5) / total) * 100,
      y: value === null ? null : 100 - value,
    };
  });

  const segments: number[][] = [];
  let current: number[] = [];
  points.forEach((point, i) => {
    if (point.value === null) {
      if (current.length > 0) segments.push(current);
      current = [];
    } else {
      current.push(i);
    }
  });
  if (current.length > 0) segments.push(current);

  let markerIndex: number | null = null;
  let bestDrop = -Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1].value;
    const cur = points[i].value;
    if (prev === null || cur === null) continue;
    const drop = prev - cur;
    if (drop > bestDrop + TIE_EPSILON) {
      bestDrop = drop;
      markerIndex = i;
    }
  }

  let dropRounded: number | null = null;
  let insight: CompletionChart['insight'] = null;
  if (markerIndex !== null) {
    dropRounded = roundPercent(bestDrop);
    if (dropRounded >= 1) {
      insight = {
        chip: `${points[markerIndex].number}화에서 ${dropRounded}%p 하락`,
        note: '이 회차 앞뒤의 전개나 분량을 살펴보세요.',
      };
    } else {
      markerIndex = null;
      insight = { chip: '뚜렷한 하락이 없어요', note: null };
    }
  } else if (points.filter((p) => p.value !== null).length >= 2) {
    insight = { chip: '뚜렷한 하락이 없어요', note: null };
  }

  const valued = points.filter((p) => p.value !== null);
  let highest: CompletionPoint | null = null;
  let lowest: CompletionPoint | null = null;
  for (const p of valued) {
    if (highest === null || (p.value as number) > (highest.value as number)) highest = p;
    if (lowest === null || (p.value as number) < (lowest.value as number)) lowest = p;
  }

  return {
    empty: total === 0 || valued.length === 0,
    points,
    segments,
    markerIndex,
    dropRounded,
    insight,
    nullCount: points.length - valued.length,
    highest,
    lowest,
  };
}

export type DropoffPoint = {
  /** 0..20. 위치 = k*5%. */
  k: number;
  positionPercent: number;
  /** 남은 독자 비율(0~100). */
  remaining: number;
  remainingRounded: number;
  x: number;
  y: number;
};

export type DropoffChart = {
  /** reached === 0이면 true(데이터 없음). */
  empty: boolean;
  reached: number;
  completed: number;
  /** 21점. empty면 빈 배열. */
  points: DropoffPoint[];
  /** drop[k] = buckets[k]/reached*100 (k=0..19). empty면 빈 배열. */
  drops: number[];
  /** 마커가 놓이는 점 인덱스 k+1. 없으면 null. */
  markerIndex: number | null;
  /** 마커 구간 k(0..19). */
  markerBucket: number | null;
  markerPositionPercent: number | null;
  dropRounded: number | null;
  insight: { chip: string; note: string } | { chip: string; note: null } | null;
  /** 스크린리더 표: 5% 단위 위치/남은 독자 비율/해당 구간 이탈 %p. */
  tableRows: { positionPercent: number; remaining: number; drop: number | null }[];
};

/** D-11/D-12 모드 2: 남은 독자 비율 곡선과 최대 이탈 구간. `chapterNumber`는 공개 회차 표시 번호. */
export function deriveDropoffChart(dropoff: ChapterDropoff, chapterNumber: number): DropoffChart {
  const { reached, completed, buckets } = dropoff;
  if (reached <= 0) {
    return {
      empty: true,
      reached,
      completed,
      points: [],
      drops: [],
      markerIndex: null,
      markerBucket: null,
      markerPositionPercent: null,
      dropRounded: null,
      insight: null,
      tableRows: [],
    };
  }

  const points: DropoffPoint[] = [];
  let lost = 0;
  for (let k = 0; k <= DROPOFF_BUCKET_COUNT; k += 1) {
    const remaining = ((reached - lost) / reached) * 100;
    points.push({
      k,
      positionPercent: k * 5,
      remaining,
      remainingRounded: roundPercent(remaining),
      x: k * 5,
      y: 100 - remaining,
    });
    if (k < DROPOFF_BUCKET_COUNT) lost += buckets[k];
  }

  const drops = buckets.map((count) => (count / reached) * 100);

  // 정수 버킷으로 비교해 부동소수 오차 없이 동률은 앞쪽 우선.
  let markerBucket = 0;
  for (let k = 1; k < DROPOFF_BUCKET_COUNT; k += 1) {
    if (buckets[k] > buckets[markerBucket]) markerBucket = k;
  }
  const dropRounded = roundPercent(drops[markerBucket]);

  let markerIndex: number | null = null;
  let markerPositionPercent: number | null = null;
  let insight: DropoffChart['insight'];
  let finalBucket: number | null = null;
  if (dropRounded >= 1) {
    markerIndex = markerBucket + 1;
    finalBucket = markerBucket;
    markerPositionPercent = (markerBucket + 1) * 5;
    insight = {
      chip: `${markerPositionPercent}% 지점에서 ${dropRounded}%p 이탈`,
      note: `${chapterNumber}화 본문에서 독자가 가장 많이 떠난 위치예요. 해당 문단을 살펴보세요.`,
    };
  } else {
    insight = { chip: '뚜렷한 이탈 구간이 없어요', note: null };
  }

  const tableRows = points.map((point, k) => ({
    positionPercent: point.positionPercent,
    remaining: point.remainingRounded,
    drop: k < DROPOFF_BUCKET_COUNT ? roundPercent(drops[k]) : null,
  }));

  return {
    empty: false,
    reached,
    completed,
    points,
    drops,
    markerIndex,
    markerBucket: finalBucket,
    markerPositionPercent,
    dropRounded,
    insight,
    tableRows,
  };
}
