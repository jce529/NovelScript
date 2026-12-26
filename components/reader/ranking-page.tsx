import { Suspense } from 'react';
import { ListFilterBar, type ListFilterOption } from '@/components/reader/list-filter-bar';
import { HallOfFameShell, HALL_OF_FAME_COPY } from '@/components/reader/hall-of-fame-shell';
import { RankBadge } from '@/components/reader/rank-badge';
import { RatioBadge } from '@/components/reader/ratio-badge';
import { RankingEmpty, resolveRankingEmptyVariant } from '@/components/reader/ranking-empty';
import { SeriesCard } from '@/components/reader/series-card';
import { WorkGrid } from '@/components/reader/work-grid';
import type { RankingListResult } from '@/lib/discovery/ranking-list';
import {
  RANKING_MAX_PAGE,
  RANKING_MAX_RANK,
  RANKING_SAMPLE_NOTICE,
  RANKING_SORT_DESCRIPTIONS,
  ROOKIE_MAX_AGE_DAYS,
  ROOKIE_MIN_CHAPTERS,
  ROOKIE_MIN_CHARS,
  buildRankingHref,
  formatRankingPeriodLabel,
  type NormalizedRankingParams,
  type RankingSubKey,
} from '@/lib/reader/ranking';
import { GENRES } from '@/lib/works/genres';

export const RANKING_SORT_OPTIONS: readonly ListFilterOption[] = [
  { value: 'overall', label: '종합순' },
  { value: 'completion', label: '완독률순' },
  { value: 'continuation', label: '연독률순' },
] as const;

export const RANKING_PERIOD_OPTIONS: readonly ListFilterOption[] = [
  { value: 'weekly', label: '주간' },
  { value: 'monthly', label: '월간' },
  { value: 'all', label: '전체' },
] as const;

export const RANKING_STATUS_OPTIONS: readonly ListFilterOption[] = [
  { value: 'all', label: '연재 전체' },
  { value: 'ongoing', label: '연재중' },
  { value: 'completed', label: '완결만' },
] as const;

export const RANKING_UPDATE_NOTICE =
  '클릭이 아니라 끝까지 읽은 비율(완독률)과 다음 화로 이어진 비율(연독률)로 줄 세웠어요. 매주 월요일 갱신돼요.';

export const RANKING_CAP_NOTICE = '순위는 100위까지 보여요.';

const rookieChars = `${ROOKIE_MIN_CHARS / 10_000}만 자`;

export const RANKING_PAGE_COPY: Readonly<
  Record<RankingSubKey, { title: string; description: string }>
> = {
  weekly: { title: '주간 랭킹', description: RANKING_UPDATE_NOTICE },
  rookie: {
    title: '신작 랭킹',
    description: `${ROOKIE_MIN_CHAPTERS}화 또는 ${rookieChars} 이상 연재하고 시작한 지 ${ROOKIE_MAX_AGE_DAYS}일 이내인 신작만 모았어요. 같은 기준으로 매주 월요일 갱신돼요.`,
  },
  hall: { title: HALL_OF_FAME_COPY.title, description: HALL_OF_FAME_COPY.description },
  completed: {
    title: '완결작',
    description: '완결된 작품을 같은 기준으로 줄 세웠어요. 매주 월요일 갱신돼요.',
  },
};

export const FIRST_ROW_PRIORITY_COUNT = 6;

export interface RankingPageProps {
  params: NormalizedRankingParams;
  /** hall이면 null 가능 */
  result: RankingListResult | null;
  /** 장르·태그 고르기의 "많이 쓰는 태그" */
  popularTags?: readonly string[];
  loadError?: boolean;
  now?: Date | string | number;
}

export function RankingPage({ params, result, popularTags = [], loadError = false, now }: RankingPageProps) {
  const copy = RANKING_PAGE_COPY[params.sub];
  const isHall = params.sub === 'hall';

  const header = (
    <header className="flex flex-col gap-1" data-slot="ranking-header">
      <h1 className="text-lg leading-[1.2] font-semibold text-foreground">{copy.title}</h1>
      <p className="text-xs leading-[1.5] font-normal text-muted-foreground">{copy.description}</p>
      {!isHall && !loadError && result?.run ? (
        <p
          data-slot="ranking-basis"
          className="text-xs leading-[1.5] font-normal text-muted-foreground"
        >
          {`${formatRankingPeriodLabel(result.run, now)} · ${RANKING_SAMPLE_NOTICE}`}
        </p>
      ) : null}
    </header>
  );

  if (isHall) {
    return (
      <main
        data-slot="ranking-page"
        data-sub="hall"
        className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-6 pb-12"
      >
        {header}
        <HallOfFameShell />
      </main>
    );
  }

  const loadMoreHref =
    result && result.hasMore && result.page < RANKING_MAX_PAGE
      ? buildRankingHref(params, { page: result.page + 1 })
      : null;

  // 스냅샷 자체가 없으면 필터·서브와 무관하게 '스냅샷 없음'이 우선한다.
  const emptyVariant =
    result?.emptyKind === 'snapshot-missing'
      ? 'snapshot-missing'
      : resolveRankingEmptyVariant(params);
  const resetHref = emptyVariant === 'filtered' ? buildRankingHref({}, { sub: params.sub }) : undefined;
  const reachedCap = Boolean(result) && (result?.shown ?? 0) >= RANKING_MAX_RANK;

  return (
    <main
      data-slot="ranking-page"
      data-sub={params.sub}
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-6 pb-12"
    >
      {header}

      <Suspense fallback={null}>
        <ListFilterBar
          genres={GENRES}
          popularTags={popularTags}
          resultCount={result?.total ?? null}
          sortOptions={RANKING_SORT_OPTIONS}
          periodOptions={RANKING_PERIOD_OPTIONS}
          statusOptions={RANKING_STATUS_OPTIONS}
          statusAriaLabel="연재"
          statusLocked={params.sub === 'completed' ? 'completed' : undefined}
          statusResetsSort={false}
          defaults={{ sort: 'overall', status: 'all', period: 'weekly' }}
          paramNames={{ genre: 'genre', sort: 'sort', status: 'status', period: 'period' }}
        />
      </Suspense>

      <p
        data-slot="ranking-sort-description"
        className="text-xs leading-[1.5] font-normal text-muted-foreground"
      >
        {RANKING_SORT_DESCRIPTIONS[params.sort]}
      </p>

      {loadError || !result ? (
        <RankingEmpty variant="error" retryHref={buildRankingHref(params, { page: params.page })} />
      ) : (
        <>
          {/* 조건이 바뀌어 늘어난 목록을 "더 보기"로 여겨 카드로 포커스를 옮기지 않게 새로 만든다. */}
          <WorkGrid
            key={buildRankingHref(params, { page: 1 })}
            total={result.total}
            shown={result.shown}
            loadMoreHref={loadMoreHref}
            emptyState={<RankingEmpty variant={emptyVariant} tagged={params.tags.length > 0} />}
            resetHref={resetHref}
          >
            {result.items.map((item, index) => (
              <SeriesCard
                key={item.workId}
                work={{
                  id: item.workId,
                  title: item.title,
                  coverImageUrl: item.coverImageUrl,
                  authorName: item.authorName,
                  genre: item.genre,
                  ageRating: item.ageRating,
                  publishedChapterCount: item.publishedChapterCount,
                }}
                overlay={<RankBadge rank={index + 1} />}
                corner={<RatioBadge percent={item.retentionPercent} />}
                footer={
                  Number.isFinite(item.completionPercent) ? (
                    <p
                      data-slot="ranking-completion"
                      className="text-xs leading-[1.5] font-normal text-muted-foreground max-sm:hidden"
                    >
                      {`완독률 ${item.completionPercent}%`}
                    </p>
                  ) : null
                }
                priority={index < FIRST_ROW_PRIORITY_COUNT}
              />
            ))}
          </WorkGrid>
          {reachedCap ? (
            <p
              data-slot="ranking-cap-notice"
              className="text-center text-xs leading-[1.5] font-normal text-muted-foreground"
            >
              {RANKING_CAP_NOTICE}
            </p>
          ) : null}
        </>
      )}
    </main>
  );
}
