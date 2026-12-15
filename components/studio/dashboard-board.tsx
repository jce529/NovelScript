'use client';

/**
 * 30-07 (HUB-01..03, D-01/D-08/D-11/D-13): `/studio/dashboard` 클라이언트 보드.
 *
 * 서버 페이지가 owner-scoped로 읽은 DTO(30-04 작품 목록·선택, 30-02 경제 요약)를 받아 30-06 그리드,
 * 30-05 통계 카드, 30-07 경제 aside를 배치한다.
 *  - 작품 카드 선택: `router.replace(?work=…, { scroll: false })`를 transition으로 감싼다. 선택 표시는
 *    `useOptimistic`으로 바로 바꾸고, 서버 응답이 오기 전까지 통계 카드 본문만 스켈레톤 + aria-busy.
 *  - 회차 선택: `?work=…&chapter=…`로 replace. 그 동안 모드 2 그래프 영역만 스켈레톤.
 *  - 그래프 모드·화면 회차는 `DashboardStatistics`가 클라이언트 상태로 들고, 작품이 바뀌면 회차별 모드로 초기화한다.
 *  - URL 값은 서버가 30-04 소유 목록 안에서 다시 해석한다(T-30-10). 여기서 넘기는 id는 DTO에서 온 값뿐이다.
 *  - 작품 0개·목록 오류에서도 경제 aside(계정 단위)는 그대로 보인다(UI-SPEC A1).
 */

import { useOptimistic, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';

import { buttonVariants } from '@/components/ui/button';
import { DashboardEconomy } from '@/components/studio/dashboard-economy';
import { DashboardStatistics } from '@/components/studio/dashboard-statistics';
import {
  DashboardWorkGrid,
  DashboardWorkGridEmpty,
  NEW_WORK_PATH,
  resolveWorkGridState,
  workSelectionHref,
} from '@/components/studio/dashboard-work-grid';
import type { EconomySummary } from '@/lib/economy/summary';
import type { DashboardSelection, DashboardWorksResult } from '@/lib/studio/dashboard-data';

/** `?work=`(+ 선택 회차면 `&chapter=`). 그래프 모드는 URL에 넣지 않는다(UI-SPEC A6). */
export function dashboardSelectionHref(workId: string, chapterId?: string | null): string {
  const base = workSelectionHref(workId);
  return chapterId ? `${base}&chapter=${encodeURIComponent(chapterId)}` : base;
}

export type DashboardBoardProps = {
  works: DashboardWorksResult;
  selection: DashboardSelection | null;
  economy: EconomySummary;
};

const COLUMNS = 'grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]';

export function DashboardBoard({ works, selection, economy }: DashboardBoardProps) {
  const router = useRouter();
  const [workPending, startWorkTransition] = useTransition();
  const [chapterPending, startChapterTransition] = useTransition();
  const [refreshPending, startRefreshTransition] = useTransition();

  const serverWorkId = selection?.work.id ?? null;
  const [selectedWorkId, setSelectedWorkId] = useOptimistic(serverWorkId);
  const listState = resolveWorkGridState(works);

  const selectWork = (workId: string) => {
    if (workId === selectedWorkId) return;
    startWorkTransition(() => {
      setSelectedWorkId(workId);
      router.replace(workSelectionHref(workId), { scroll: false });
    });
  };

  const pickChapter = (chapterId: string) => {
    if (!serverWorkId) return;
    startChapterTransition(() => {
      router.replace(dashboardSelectionHref(serverWorkId, chapterId), { scroll: false });
    });
  };

  const refresh = () => startRefreshTransition(() => router.refresh());

  const retryDropoff = (chapterId: string) => {
    if (!serverWorkId) return;
    const href = dashboardSelectionHref(serverWorkId, chapterId);
    startChapterTransition(() => {
      // 같은 주소면 새로 읽기만, 아니면 그 회차 주소로 바꾼다(둘 다 서버가 다시 읽는다).
      if (`${window.location.pathname}${window.location.search}` === href) router.refresh();
      else router.replace(href, { scroll: false });
    });
  };

  const economyAside = <DashboardEconomy summary={economy} />;

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-4 pt-6 pb-12 lg:px-6">
      <nav aria-label="현재 위치" className="text-sm">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link
              href="/studio"
              className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-0"
            >
              내 스튜디오
            </Link>
          </li>
          <li aria-hidden="true" className="text-muted-foreground">
            /
          </li>
          <li>
            <span aria-current="page" className="font-semibold">
              대시보드
            </span>
          </li>
        </ol>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[22px] leading-[1.2] font-semibold">내 작품</h1>
        <Link
          href={NEW_WORK_PATH}
          className={buttonVariants({ className: 'min-h-11 w-full px-4 font-semibold sm:w-auto md:min-h-10' })}
        >
          <Plus aria-hidden="true" />새 작품 만들기
        </Link>
      </div>

      {listState === 'empty' ? (
        <div className={COLUMNS}>
          <DashboardWorkGridEmpty />
          {economyAside}
        </div>
      ) : (
        <>
          <DashboardWorkGrid
            works={works}
            selectedWorkId={selectedWorkId}
            onSelectWork={selectWork}
            onRetry={refresh}
            retrying={refreshPending}
          />
          <div className={COLUMNS}>
            {selection ? (
              <div className="min-w-0">
                <DashboardStatistics
                  selection={selection}
                  onChapterPick={pickChapter}
                  onRetryStats={refresh}
                  onRetryDropoff={retryDropoff}
                  statsPending={workPending || (refreshPending && selection.stats.status === 'error')}
                  dropoffPending={chapterPending}
                />
              </div>
            ) : null}
            {/* 목록 오류처럼 통계가 없어도 aside는 오른쪽 열에 남는다. */}
            <div className={selection ? undefined : 'lg:col-start-2'}>{economyAside}</div>
          </div>
        </>
      )}
    </main>
  );
}
