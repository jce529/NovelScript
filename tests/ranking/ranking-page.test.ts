(globalThis as { self?: unknown }).self ??= globalThis;
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/ranking',
  useSearchParams: () => new URLSearchParams(''),
}));

import { RankBadge } from '@/components/reader/rank-badge';
import { RatioBadge } from '@/components/reader/ratio-badge';
import { HallOfFameShell } from '@/components/reader/hall-of-fame-shell';
import {
  RankingEmpty,
  resolveRankingEmptyVariant,
} from '@/components/reader/ranking-empty';
import { WorkGrid } from '@/components/reader/work-grid';
import { RankingPage } from '@/components/reader/ranking-page';
import RankingError from '@/app/ranking/error';
import type { RankingListItem, RankingListResult } from '@/lib/discovery/ranking-list';
import {
  DEFAULT_RANKING_PARAMS,
  normalizeRankingSearchParams,
  type NormalizedRankingParams,
} from '@/lib/reader/ranking';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

function params(over: Partial<NormalizedRankingParams> = {}): NormalizedRankingParams {
  return { ...DEFAULT_RANKING_PARAMS, ...over };
}

function items(n: number): RankingListItem[] {
  return Array.from({ length: n }, (_, i) => ({
    rank: i + 1,
    workId: `w${i + 1}`,
    title: `작품${i + 1}`,
    coverImageUrl: null,
    authorName: '작가',
    genre: '판타지',
    publishedChapterCount: 12,
    reachedReaders: 50,
    completionPercent: 61,
    retentionPercent: 78,
  }));
}

function result(over: Partial<RankingListResult> = {}): RankingListResult {
  const list = items(3);
  return {
    items: list,
    total: 3,
    shown: 3,
    page: 1,
    hasMore: false,
    run: {
      periodKind: 'weekly',
      periodStart: '2026-12-07T00:00:00+09:00',
      periodEnd: '2026-12-14T00:00:00+09:00',
      generatedAt: '2026-12-14T00:05:00+09:00',
    },
    emptyKind: null,
    ...over,
  };
}

const NOW = new Date('2026-12-15T00:00:00+09:00');
const render = (p: NormalizedRankingParams, r: RankingListResult | null, err = false) =>
  html(React.createElement(RankingPage, { params: p, result: r, loadError: err, now: NOW }));

/** 조건이 바뀌면 목록을 새로 만들고, "더 보기"로 늘 때는 그대로 둔다. */
function gridKey(node: React.ReactNode): string | null {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<{ children?: React.ReactNode; total?: number }>(child)) continue;
    if (child.type === WorkGrid) return child.key;
    const found = gridKey(child.props.children);
    if (found) return found;
  }
  return null;
}

describe('목록이 바뀔 때의 포커스', () => {
  const key = (over: Partial<NormalizedRankingParams>) =>
    gridKey(RankingPage({ params: params(over), result: result(), now: NOW }));
  it('태그나 장르를 빼면 새 목록이고, 더 보기는 같은 목록이다', () => {
    expect(key({ tags: ['성장'] })).not.toBe(key({}));
    expect(key({ genres: ['판타지'] })).not.toBe(key({}));
    expect(key({ tags: ['성장'], page: 2 })).toBe(key({ tags: ['성장'] }));
  });
});

describe('RankBadge / RatioBadge', () => {
  it('RankBadge는 숫자 aria-hidden + sr-only N위, 24px/32px 클래스', () => {
    const out = html(React.createElement(RankBadge, { rank: 100 }));
    expect(out).toContain('aria-hidden="true">100<');
    expect(out).toContain('class="sr-only">100위<');
    expect(out).toContain('h-6 min-w-6');
    expect(out).toContain('sm:h-8 sm:min-w-8');
    expect(out).toContain('bg-foreground');
    expect(out).not.toContain('bg-primary');
  });

  it('RatioBadge는 모바일 N% + sr-only 연독률, 데스크톱 연독률 N%', () => {
    const out = html(React.createElement(RatioBadge, { percent: 78.4 }));
    expect(out).toContain('78%');
    expect(out).toContain('class="sr-only">연독률 78%<');
    expect(out).not.toContain('sm:hidden');
    expect(out).toContain('hidden sm:inline');
    expect(out).toContain('aria-hidden="true">78%<');
  });

  it('RatioBadge는 null이면 렌더하지 않는다', () => {
    expect(html(React.createElement(RatioBadge, { percent: null }))).toBe('');
  });
});

describe('빈 상태·명예 셸', () => {
  it('판별 규칙: 필터 > rookie/completed > 스냅샷 없음', () => {
    expect(resolveRankingEmptyVariant(params())).toBe('snapshot-missing');
    expect(resolveRankingEmptyVariant(params({ genres: ['판타지'] }))).toBe('filtered');
    expect(resolveRankingEmptyVariant(params({ status: 'ongoing' }))).toBe('filtered');
    expect(resolveRankingEmptyVariant(params({ sub: 'rookie' }))).toBe('rookie');
    expect(resolveRankingEmptyVariant(params({ sub: 'rookie', genres: ['무협'] }))).toBe('filtered');
    expect(resolveRankingEmptyVariant(params({ sub: 'completed', status: 'completed' }))).toBe(
      'completed',
    );
  });

  it('상태별 카피와 CTA가 구별된다', () => {
    const snap = html(React.createElement(RankingEmpty, { variant: 'snapshot-missing' }));
    expect(snap).toContain('아직 집계된 순위가 없어요');
    expect(snap).not.toContain('<a');
    const rookie = html(React.createElement(RankingEmpty, { variant: 'rookie' }));
    expect(rookie).toContain('순위에 오른 신작이 아직 없어요');
    expect(rookie).toContain('href="/ranking"');
    expect(rookie).toContain('주간 랭킹 보기');
    const done = html(React.createElement(RankingEmpty, { variant: 'completed' }));
    expect(done).toContain('순위에 오른 완결작이 아직 없어요');
    const filtered = html(React.createElement(RankingEmpty, { variant: 'filtered' }));
    expect(filtered).toContain('조건에 맞는 작품이 없어요');
    expect(filtered).toContain('장르·태그나 연재 조건을 바꿔 보세요.');
    const err = html(React.createElement(RankingEmpty, { variant: 'error', retryHref: '/ranking?sub=rookie' }));
    expect(err).toContain('role="alert"');
    expect(err).toContain('순위를 불러오지 못했어요');
    expect(err).toContain('href="/ranking?sub=rookie"');
  });

  it('HallOfFameShell은 준비 카피와 /ranking 버튼만 둔다', () => {
    const out = html(React.createElement(HallOfFameShell));
    expect(out).toContain('명예의 전당을 준비하고 있어요');
    expect(out).toContain('href="/ranking"');
    expect(out).toContain('랭킹 보기');
    expect(out).not.toContain('<ul');
    expect(out).not.toContain('aria-pressed');
  });
});

describe('RankingPage', () => {
  it('weekly: h1 하나, 설명·기준일·표본 안내, 순위 1..n, 3셀렉트, 완독률 footer 모바일 숨김', () => {
    const out = render(params(), result());
    expect(out.match(/<h1/g)?.length).toBe(1);
    expect(out).toContain('주간 랭킹');
    expect(out.split('매주 월요일 갱신돼요.').length - 1).toBe(1);
    expect(out).toContain('지난주(12.07 ~ 12.13) 기준');
    expect(out).toContain('도달 독자가 5명 미만인 작품은 순위에 넣지 않아요.');
    expect(out).toContain('완독률과 연독률을 함께 반영한 순서예요.');
    for (const label of ['정렬', '기간', '연재']) expect(out).toContain(`aria-label="${label}"`);
    expect(out).toContain('>1</span>');
    expect(out).toContain('1위');
    expect(out).toContain('3위');
    expect(out).toContain('href="/works/w1"');
    expect(out).toContain('완독률 61%');
    expect(out).toContain('max-sm:hidden');
    expect(out).toContain('data-slot=\"genre-tag-trigger\"');
    expect(out).toContain('장르·태그 전체');
    expect(out).not.toContain('태그검색');
  });

  it('rookie/completed는 전용 설명, completed는 연재 셀렉트 잠금', () => {
    const rookie = render(params({ sub: 'rookie' }), result());
    expect(rookie).toContain('신작 랭킹');
    expect(rookie).toContain('10화 또는 5만 자 이상 연재하고 시작한 지 90일 이내인 신작만 모았어요.');
    const done = render(params({ sub: 'completed', status: 'completed' }), result());
    expect(done).toContain('완결된 작품을 같은 기준으로 줄 세웠어요.');
    expect(done).toContain('aria-disabled="true"');
    expect(done).toContain('완결만');
    const weekly = render(params(), result());
    expect(weekly).not.toContain('aria-disabled="true"');
  });

  it('hall: 필터·그리드 없이 안내 셸만', () => {
    const out = render(params({ sub: 'hall' }), null);
    expect(out).toContain('명예의 전당');
    expect(out).toContain('명예의 전당을 준비하고 있어요');
    expect(out).not.toContain('list-filter-bar');
    expect(out).not.toContain('work-grid');
    expect(out).not.toContain('지난주');
    expect(out.match(/<h1/g)?.length).toBe(1);
  });

  it('sub=completed URL은 서버 정규화에서 status=completed로 강제된다', () => {
    const n = normalizeRankingSearchParams({ sub: 'completed', status: 'ongoing' });
    expect(n.status).toBe('completed');
  });

  it('스냅샷 없음: 기준일 줄 숨김 + 안내', () => {
    const out = render(
      params(),
      result({ items: [], total: 0, shown: 0, run: null, emptyKind: 'snapshot-missing' }),
    );
    expect(out).toContain('아직 집계된 순위가 없어요');
    expect(out).not.toContain('기준');
    expect(out).not.toContain('필터 초기화');
  });

  it('스냅샷 없음은 필터·서브와 무관하게 필터 0건/루키/완결 카드보다 우선한다', () => {
    const missing = {
      items: [],
      total: 0,
      shown: 0,
      run: null,
      emptyKind: 'snapshot-missing' as const,
    };
    const cases = [
      params({ genres: ['무협'] }),
      params({ status: 'ongoing' }),
      params({ sub: 'rookie' }),
      params({ sub: 'rookie', genres: ['무협'] }),
      params({ sub: 'completed', status: 'completed' }),
    ];
    for (const p of cases) {
      const out = render(p, result(missing));
      expect(out).toContain('아직 집계된 순위가 없어요');
      expect(out).toContain('순위는 매주 월요일에 집계돼요. 조금만 기다려 주세요.');
      expect(out).not.toContain('조건에 맞는 작품이 없어요');
      expect(out).not.toContain('순위에 오른 신작이 아직 없어요');
      expect(out).not.toContain('순위에 오른 완결작이 아직 없어요');
      expect(out).not.toContain('필터 초기화');
      expect(out).not.toContain('data-slot="ranking-empty-cta"');
      expect(out).not.toContain('data-slot="ranking-basis"');
    }
  });

  it('필터 0건: 필터 초기화가 현재 서브 행을 보존한 href로 간다', () => {
    const out = render(
      params({ sub: 'rookie', genres: ['무협'] }),
      result({ items: [], total: 0, shown: 0, emptyKind: 'empty' }),
    );
    expect(out).toContain('조건에 맞는 작품이 없어요');
    expect(out).toContain('필터 초기화');
    expect(out).toContain('href="/ranking?sub=rookie"');
  });

  it('신작/완결 0건: 해당 서브 행 빈 상태', () => {
    const empty = { items: [], total: 0, shown: 0, emptyKind: 'empty' as const };
    expect(render(params({ sub: 'rookie' }), result(empty))).toContain('순위에 오른 신작이 아직 없어요');
    expect(render(params({ sub: 'completed', status: 'completed' }), result(empty))).toContain(
      '순위에 오른 완결작이 아직 없어요',
    );
  });

  it('더보기: 다음 page 누적 href, 100위에서는 숨기고 안내 문구', () => {
    const more = render(
      params({ genres: ['판타지'] }),
      result({ items: items(24), total: 60, shown: 24, hasMore: true }),
    );
    expect(more).toContain('data-slot="work-grid-load-more"');

    const capped = render(
      params({ page: 5 }),
      result({ items: items(100), total: 100, shown: 100, page: 5, hasMore: false }),
    );
    expect(capped).not.toContain('work-grid-load-more');
    expect(capped).toContain('순위는 100위까지 보여요.');
    expect(capped).toContain('100위');

    const short = render(params(), result({ items: items(30), total: 30, shown: 30, page: 2 }));
    expect(short).not.toContain('순위는 100위까지 보여요.');
  });

  it('오류: role=alert 재시도 링크, 필터 바 유지', () => {
    const out = render(params({ genres: ['무협'] }), null, true);
    expect(out).toContain('role="alert"');
    expect(out).toContain('순위를 불러오지 못했어요');
    expect(out).toContain('href="/ranking?genre=%EB%AC%B4%ED%98%91"');
    expect(out).toContain('list-filter-bar');
  });
});

describe('loading / error 경계', () => {
  it('error.tsx는 use client + role=alert + 재시도 버튼', () => {
    const out = html(
      React.createElement(RankingError, { error: new Error('x'), retry: () => {} }),
    );
    expect(out).toContain('role="alert"');
    expect(out).toContain('다시 불러오기');
    expect(out).toContain('min-h-11');
    const src = readFileSync(path.join(process.cwd(), 'app/ranking/error.tsx'), 'utf8');
    expect(src.startsWith("'use client'")).toBe(true);
  });

  it('loading.tsx는 aria-busy와 WorkGrid 스켈레톤을 쓴다', () => {
    const src = readFileSync(path.join(process.cwd(), 'app/ranking/loading.tsx'), 'utf8');
    expect(src).toContain('aria-busy="true"');
    expect(src).toContain('loading');
    expect(src).toContain('motion-reduce:animate-none');
  });

  it('page.tsx는 Promise searchParams를 await하고 정규화 후 스냅샷을 읽는다', () => {
    const src = readFileSync(path.join(process.cwd(), 'app/ranking/page.tsx'), 'utf8');
    expect(src).toContain('await searchParams');
    expect(src).toContain('normalizeRankingSearchParams');
    expect(src).toContain("params.sub !== 'hall'");
  });
});

describe('ListFilterBar 모바일 균등 폭', () => {
  it('셀렉트 수와 관계없이 같은 너비로 나눈다', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'components/reader/list-filter-bar.tsx'),
      'utf8',
    );
    expect(src).toContain("'max-sm:min-w-0 max-sm:flex-1'");
    expect(src).toContain('cn(selectTriggerClass, mobileEqualClass)');
  });
});
