import { describe, expect, it } from 'vitest';
import {
  MIN_SAMPLE_READERS,
  RANKING_MAX_RANK,
  ROOKIE_MAX_AGE_DAYS,
  ROOKIE_MIN_CHAPTERS,
  ROOKIE_MIN_CHARS,
  buildRankingHref,
  buildRankingSubHref,
  formatRankingPeriodLabel,
  getRankingSortColumn,
  normalizeRankingSearchParams,
} from '@/lib/reader/ranking';

// SQL ranking_config() 참조 구현 (테스트 전용, production TS에는 점수식을 두지 않는다)
function referenceOverallScore(completion: number, retention: number, reached: number): number {
  return (0.5 * completion + 0.5 * retention) * Math.min(1, Math.log(1 + reached) / Math.log(1 + 50));
}

describe('normalizeRankingSearchParams', () => {
  it('기본값과 알 수 없는 값을 정규화한다', () => {
    const p = normalizeRankingSearchParams({ sub: 'x', sort: 'bad', period: 'y', status: 'z', genre: '없는장르' });
    expect(p).toEqual({ sub: 'weekly', genres: [], tags: [], sort: 'overall', period: 'weekly', status: 'all', page: 1 });
  });

  it('유효한 값은 통과시킨다', () => {
    const p = normalizeRankingSearchParams({
      sub: 'rookie', sort: 'continuation', period: 'monthly', status: 'ongoing', genre: '판타지', page: '3',
    });
    expect(p).toEqual({ sub: 'rookie', genres: ['판타지'], tags: [], sort: 'continuation', period: 'monthly', status: 'ongoing', page: 3 });
  });

  it('page를 1~5로 보정한다', () => {
    expect(normalizeRankingSearchParams({ page: 'abc' }).page).toBe(1);
    expect(normalizeRankingSearchParams({ page: '0' }).page).toBe(1);
    expect(normalizeRankingSearchParams({ page: '-4' }).page).toBe(1);
    expect(normalizeRankingSearchParams({ page: '99' }).page).toBe(5);
    expect(normalizeRankingSearchParams({ page: '2.7' }).page).toBe(2);
  });

  it('hall은 다른 쿼리를 무시하고 completed는 status를 잠근다', () => {
    expect(normalizeRankingSearchParams({ sub: 'hall', genre: '판타지', page: '3', sort: 'completion' })).toEqual({
      sub: 'hall', genres: [], tags: [], sort: 'overall', period: 'weekly', status: 'all', page: 1,
    });
    expect(normalizeRankingSearchParams({ sub: 'completed', status: 'ongoing' }).status).toBe('completed');
  });

  it('배열 값은 첫 항목을 쓴다', () => {
    expect(normalizeRankingSearchParams({ sort: ['completion', 'overall'] }).sort).toBe('completion');
  });
});

describe('buildRankingHref', () => {
  it('기본 query를 생략한다', () => {
    expect(buildRankingHref({})).toBe('/ranking');
    expect(buildRankingHref({ sort: 'overall', period: 'weekly', page: 1 })).toBe('/ranking');
  });

  it('변경 시 page를 지운다', () => {
    expect(buildRankingHref({ page: 3, genres: ['판타지'] }, { sort: 'completion' })).toBe(
      '/ranking?genre=%ED%8C%90%ED%83%80%EC%A7%80&sort=completion'
    );
    expect(buildRankingHref({ page: 3 }, { page: 4 })).toBe('/ranking?page=4');
  });

  it('completed는 status를, hall은 모든 필터를 생략한다', () => {
    expect(buildRankingHref({ sub: 'completed', status: 'completed' })).toBe('/ranking?sub=completed');
    expect(buildRankingHref({ sub: 'hall', genres: ['판타지'], tags: ['회귀'], page: 2 })).toBe('/ranking?sub=hall');
  });

  it('서브 이동은 genre·tag·period만 보존한다', () => {
    const cur = { sub: 'weekly', genres: ['무협'], tags: ['회귀'], period: 'monthly', sort: 'completion', status: 'ongoing', page: 3 } as const;
    const href = buildRankingSubHref(cur, 'rookie');
    expect(href).toContain('sub=rookie');
    expect(href).toContain('period=monthly');
    expect(decodeURIComponent(href)).toContain('genre=무협&tag=회귀');
    expect(href).not.toContain('sort=');
    expect(href).not.toContain('status=');
    expect(href).not.toContain('page=');
    expect(buildRankingSubHref(cur, 'hall')).toBe('/ranking?sub=hall');
    expect(buildRankingSubHref(cur, 'weekly')).not.toContain('sub=');
  });
});

describe('getRankingSortColumn', () => {
  it('정렬 열을 고정 매핑한다', () => {
    expect(getRankingSortColumn('overall')).toBe('overall_score');
    expect(getRankingSortColumn('completion')).toBe('completion_rate');
    expect(getRankingSortColumn('continuation')).toBe('retention_rate');
  });
});

describe('formatRankingPeriodLabel', () => {
  const now = '2026-11-18T00:00:00+09:00';
  it('주간', () => {
    expect(
      formatRankingPeriodLabel(
        { periodKind: 'weekly', periodStart: '2026-11-09T15:00:00Z', periodEnd: '2026-11-16T15:00:00Z' },
        now
      )
    ).toBe('지난주(11.10 ~ 11.16) 기준');
  });
  it('연도가 다르면 연도를 포함한다', () => {
    expect(
      formatRankingPeriodLabel(
        { periodKind: 'weekly', periodStart: '2025-12-28T15:00:00Z', periodEnd: '2026-01-04T15:00:00Z' },
        now
      )
    ).toBe('지난주(2025.12.29 ~ 2026.01.04) 기준');
  });
  it('월간', () => {
    expect(
      formatRankingPeriodLabel(
        { periodKind: 'monthly', periodStart: '2026-09-30T15:00:00Z', periodEnd: '2026-10-31T15:00:00Z' },
        now
      )
    ).toBe('지난달(10월) 기준');
  });
  it('전체', () => {
    expect(
      formatRankingPeriodLabel(
        { periodKind: 'all', periodStart: '1970-01-01T00:00:00Z', periodEnd: '2026-11-16T15:00:00Z' },
        now
      )
    ).toBe('전체 누적 · 11.17 기준');
  });
});

describe('상수와 참조 점수식', () => {
  it('SQL ranking_config 사본과 일치한다', () => {
    expect(RANKING_MAX_RANK).toBe(100);
    expect(ROOKIE_MIN_CHAPTERS).toBe(10);
    expect(ROOKIE_MIN_CHARS).toBe(50000);
    expect(ROOKIE_MAX_AGE_DAYS).toBe(90);
    expect(MIN_SAMPLE_READERS).toBe(5);
  });

  it('소수 독자 만점이 다수 독자 중상위 작품보다 아래다', () => {
    const small = referenceOverallScore(1, 1, 5);
    const large = referenceOverallScore(0.7, 0.6, 30);
    expect(small).toBeCloseTo(0.456, 2);
    expect(large).toBeCloseTo(0.567, 2);
    expect(small).toBeLessThan(large);
  });
});
