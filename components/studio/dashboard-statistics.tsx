'use client';

/**
 * 30-05 (HUB-02): 작가 대시보드 통계 카드(UI-SPEC "통계 카드", "그래프 모드 전환", "상태", D-10~D-13).
 *
 * 입력은 30-04 로더의 `DashboardSelection` 그대로이고, 수치는 30-03 `lib/studio/dashboard-derive.ts`
 * (deriveOwnerKpis / deriveCompletionChart / deriveDropoffChart / deriveSampleNote) 결과만 그린다.
 * 탭·회차 전환은 `lib/studio/dashboard-statistics-state.ts` 순수 함수로 한다.
 *
 * 두 층으로 나눈다.
 *  - `DashboardStatisticsView`: 완전 제어형(mode·chapterId를 props로 받음). 부모가 상태를 직접 들고 싶을 때.
 *  - `DashboardStatistics`: 위 View를 감싸 모드·선택 회차를 스스로 관리한다(작품이 바뀌면 초기화).
 * URL 반영(router.replace)·useTransition 등 페이지 연결은 30-07(dashboard-board)이 콜백으로 붙인다.
 *
 * 경계(T-30-08): 로더가 소유권을 확인한 집계 DTO만 받는다. 독자 식별자는 다루지 않는다.
 */

import { useId, useState, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AMBER_CHIP,
  CompletionChapterButtons,
  DashboardChart,
  DashboardChartEmpty,
  DashboardChartError,
  DashboardChartSkeleton,
  DropoffAxis,
  DropoffChapterButtons,
  GRAY_CHIP,
} from '@/components/studio/dashboard-chart';
import type { DashboardSelection } from '@/lib/studio/dashboard-data';
import {
  deriveCompletionChart,
  deriveDropoffChart,
  deriveOwnerKpis,
  deriveSampleNote,
  listLiveChapters,
  type DropoffChart,
} from '@/lib/studio/dashboard-derive';
import {
  initialStatisticsState,
  isStatisticsMode,
  onChapterPicked,
  onModeChanged,
  onWorkChanged,
  type StatisticsMode,
  type StatisticsState,
} from '@/lib/studio/dashboard-statistics-state';
import { cn } from '@/lib/utils';

const DASH = '—';
const formatCount = (n: number): string => n.toLocaleString('ko-KR');
const formatPercent = (n: number | null): string => (n === null ? DASH : `${n}%`);

export type DashboardStatisticsViewProps = {
  /** 30-04 `loadDashboardSelection` 결과(작품·선택 회차·통계·선호작·회차 이탈, 영역별 status). */
  selection: DashboardSelection;
  /** 현재 그래프 모드. */
  mode: StatisticsMode;
  /** 화면에서 선택된 회차 id(공개 회차). 서버 응답 `selection.dropoff.chapterId`와 다르면 그래프 영역은 로딩. */
  chapterId: string | null;
  /** 탭 전환. */
  onModeChange: (mode: StatisticsMode) => void;
  /** 회차 버튼(모드 1의 `{n}화` 또는 모드 2의 번호). 부모는 모드 2 전환과 그 회차 `chapter_dropoff` 요청을 한다. */
  onChapterPick: (chapterId: string) => void;
  /** 통계(`work_chapter_metrics`) 실패 카드의 `다시 시도`. */
  onRetryStats: () => void;
  /** 회차 이탈(`chapter_dropoff`) 실패 그래프 영역의 `다시 시도`. */
  onRetryDropoff: (chapterId: string) => void;
  /** 작품 전환 요청 중: 통계 카드 본문을 스켈레톤으로 바꾸고 aria-busy. */
  statsPending?: boolean;
  /** 회차 전환 요청 중: 모드 2 그래프 영역만 스켈레톤. */
  dropoffPending?: boolean;
};

export function DashboardStatisticsView({
  selection,
  mode,
  chapterId,
  onModeChange,
  onChapterPick,
  onRetryStats,
  onRetryDropoff,
  statsPending = false,
  dropoffPending = false,
}: DashboardStatisticsViewProps) {
  const headingId = useId();
  const { work } = selection;
  const statsOk = selection.stats.status === 'ok';

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col rounded-xl border bg-card p-4">
      <Tabs
        value={mode}
        onValueChange={(value) => {
          if (isStatisticsMode(value)) onModeChange(value);
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div aria-live="polite" className="flex min-w-0 flex-col gap-1">
            <h2 id={headingId} className="truncate text-base leading-tight font-semibold" title={work.title}>
              {work.title} · 통계
            </h2>
            <p className="text-sm text-muted-foreground">스크롤 끝까지 읽은 독자의 비율이에요. 전체 기간 기준.</p>
          </div>
          {statsOk ? (
            <TabsList
              aria-label="그래프 종류"
              className="grid w-full grid-cols-2 gap-2 bg-transparent p-0 group-data-horizontal/tabs:h-auto lg:inline-flex lg:w-auto"
            >
              <StatisticsTab value="completion">회차별 완독률</StatisticsTab>
              <StatisticsTab value="dropoff">회차 내 이탈 구간</StatisticsTab>
            </TabsList>
          ) : null}
        </div>

        {statsPending ? (
          <StatisticsSkeleton />
        ) : selection.stats.status === 'error' ? (
          <StatisticsError onRetry={onRetryStats} />
        ) : (
          <StatisticsBody
            selection={selection}
            chapterMetrics={selection.stats.chapterMetrics}
            mode={mode}
            chapterId={chapterId}
            onChapterPick={onChapterPick}
            onRetryDropoff={onRetryDropoff}
            dropoffPending={dropoffPending}
          />
        )}
      </Tabs>
    </section>
  );
}

function StatisticsTab({ value, children }: { value: StatisticsMode; children: string }) {
  return (
    <TabsTrigger
      value={value}
      className={cn(
        'h-11 flex-none rounded-lg border-border bg-card px-3 text-xs font-semibold text-foreground md:h-9',
        'data-active:border-foreground data-active:bg-foreground data-active:text-background',
        'dark:data-active:border-foreground dark:data-active:bg-foreground dark:data-active:text-background'
      )}
    >
      {children}
    </TabsTrigger>
  );
}

function StatisticsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">통계를 불러오는 중이에요.</span>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[74px] animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
        ))}
      </div>
      <div className="ml-10 h-44 animate-pulse rounded bg-muted motion-reduce:animate-none lg:h-52" />
    </div>
  );
}

function StatisticsError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
      <p className="flex items-center gap-1 text-sm font-semibold text-foreground">
        <TriangleAlert aria-hidden className="size-4 text-destructive" />
        통계를 불러오지 못했어요
      </p>
      <p className="text-sm text-muted-foreground">잠시 후 다시 시도해 주세요. 계속되면 새로고침해 주세요.</p>
      <Button type="button" variant="outline" className="h-11 px-3 md:h-9" onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse gap-1 rounded-lg border bg-muted/50 p-3">
      <dt className="text-xs text-foreground/70">{label}</dt>
      <dd className="text-[22px] leading-tight font-semibold">{value}</dd>
    </div>
  );
}

type Insight = { chip: string; note: string | null } | null;

function StatisticsBody({
  selection,
  chapterMetrics,
  mode,
  chapterId,
  onChapterPick,
  onRetryDropoff,
  dropoffPending,
}: {
  selection: DashboardSelection;
  chapterMetrics: Extract<DashboardSelection['stats'], { status: 'ok' }>['chapterMetrics'];
  mode: StatisticsMode;
  chapterId: string | null;
  onChapterPick: (chapterId: string) => void;
  onRetryDropoff: (chapterId: string) => void;
  dropoffPending: boolean;
}) {
  const { work, bookmarks, dropoff } = selection;
  const live = listLiveChapters(work.chapters);
  const summary = work.cardMetrics.status === 'ok' ? work.cardMetrics.summary : null;
  const kpis = deriveOwnerKpis({ chapters: work.chapters, chapterMetrics, summary });
  const noData = live.length === 0 || kpis.readerCount <= 0;
  const completion = deriveCompletionChart(work.chapters, chapterMetrics);

  const selected = live.find((chapter) => chapter.id === chapterId) ?? null;

  // 모드 2 그래프 영역 상태
  let dropoffArea: ReactNode;
  let dropoffChart: DropoffChart | null = null;
  if (!selected) {
    dropoffArea = <DashboardChartEmpty />;
  } else if (dropoffPending || !dropoff || dropoff.chapterId !== selected.id) {
    dropoffArea = <DashboardChartSkeleton />;
  } else if (dropoff.status === 'error') {
    dropoffArea = <DashboardChartError onRetry={() => onRetryDropoff(selected.id)} />;
  } else {
    dropoffChart = deriveDropoffChart(dropoff.dropoff, selected.number);
    dropoffArea = <DashboardChart variant="dropoff" chart={dropoffChart} chapterNumber={selected.number} />;
  }

  const insight: Insight =
    mode === 'completion' ? (completion.empty ? null : completion.insight) : (dropoffChart?.insight ?? null);
  const dropoffSample = mode === 'dropoff' && dropoffChart ? deriveSampleNote(dropoffChart.reached) : null;

  return (
    <>
      <div aria-live="polite" className="flex flex-col gap-2">
        <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Kpi label="연독률 (다음 화로 이어 읽음)" value={noData ? DASH : formatPercent(kpis.retentionPercent)} />
          <Kpi label="평균 완독률" value={noData ? DASH : formatPercent(kpis.completionPercent)} />
          <Kpi label="누적 조회" value={formatCount(kpis.totalViews)} />
          <Kpi label="선호작" value={bookmarks.status === 'ok' ? formatCount(bookmarks.count) : DASH} />
        </dl>
        {!noData && kpis.sample ? (
          kpis.sample.low ? (
            <span className={AMBER_CHIP}>{kpis.sample.label}</span>
          ) : (
            <p className="text-sm text-muted-foreground">{kpis.sample.label}</p>
          )
        ) : null}
      </div>

      <div aria-live="polite" className="flex flex-wrap items-center gap-2 empty:hidden">
        {insight ? (
          <>
            <span className={insight.note ? AMBER_CHIP : GRAY_CHIP}>{insight.chip}</span>
            {insight.note ? <span className="text-sm text-muted-foreground">{insight.note}</span> : null}
          </>
        ) : null}
        {dropoffSample?.low ? <span className={AMBER_CHIP}>{dropoffSample.label}</span> : null}
      </div>

      <TabsContent value="completion" className="flex flex-col gap-2">
        <DashboardChart variant="completion" chart={completion} />
        <CompletionChapterButtons points={completion.points} onChapterPick={onChapterPick} />
      </TabsContent>

      <TabsContent value="dropoff" className="flex flex-col gap-2">
        {dropoffArea}
        {dropoffChart && !dropoffChart.empty ? <DropoffAxis /> : null}
        <DropoffChapterButtons chapters={live} selectedChapterId={selected?.id ?? null} onChapterPick={onChapterPick} />
      </TabsContent>
    </>
  );
}

// ---------------------------------------------------------------------------
// 상태 관리 래퍼
// ---------------------------------------------------------------------------

export type DashboardStatisticsProps = Omit<
  DashboardStatisticsViewProps,
  'mode' | 'chapterId' | 'onModeChange'
> & {
  /** 탭이 바뀐 뒤 알림(선택). 상태는 이 컴포넌트가 들고 있다. */
  onModeChange?: (mode: StatisticsMode) => void;
};

/**
 * 모드·선택 회차를 스스로 관리하는 통계 카드.
 *  - 처음: 모드 1 + `selection.chapter`(없으면 마지막 공개 회차).
 *  - `selection.work.id`가 바뀌면 `onWorkChanged`로 초기화.
 *  - 서버가 고른 `selection.chapter`가 바뀌면 그 회차로 맞춘다(모드는 유지).
 *  - 회차 버튼: `onChapterPicked`(모드 2) 후 `onChapterPick(chapterId)`로 부모에 요청을 넘긴다.
 */
export function DashboardStatistics({ onModeChange, onChapterPick, ...rest }: DashboardStatisticsProps) {
  const { selection } = rest;
  const workId = selection.work.id;
  const serverChapterId = selection.chapter?.id ?? null;

  const [state, setState] = useState<StatisticsState>(() =>
    initialStatisticsState(selection.work.chapters, serverChapterId)
  );
  const [tracked, setTracked] = useState({ workId, serverChapterId });

  // 렌더 중 파생 상태 갱신(React 권장 패턴): 작품 변경은 초기화, 서버 회차 변경은 회차만 맞춘다.
  if (tracked.workId !== workId) {
    setTracked({ workId, serverChapterId });
    setState((prev) => onWorkChanged(prev, selection.work.chapters, serverChapterId));
  } else if (tracked.serverChapterId !== serverChapterId) {
    setTracked({ workId, serverChapterId });
    if (serverChapterId) setState((prev) => ({ ...prev, chapterId: serverChapterId }));
  }

  return (
    <DashboardStatisticsView
      {...rest}
      mode={state.mode}
      chapterId={state.chapterId}
      onModeChange={(mode) => {
        setState((prev) => onModeChanged(prev, mode));
        onModeChange?.(mode);
      }}
      onChapterPick={(chapterId) => {
        setState((prev) => onChapterPicked(prev, chapterId));
        onChapterPick(chapterId);
      }}
    />
  );
}
