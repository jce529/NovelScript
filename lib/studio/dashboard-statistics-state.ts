/**
 * 30-05 (HUB-02): 통계 카드의 그래프 모드·선택 회차 전환 규칙(D-11, UI-SPEC "그래프 모드 전환").
 * 렌더링·네트워크 없음. `components/studio/dashboard-statistics.tsx`는 이 함수들만 호출한다.
 *
 *  - 처음/작품 변경: 모드 `completion`(회차별 완독률) + 그 작품의 마지막 공개 회차.
 *  - 회차 버튼: 모드 `dropoff`(회차 내 이탈 구간) + 누른 회차.
 *  - 탭 전환: 선택 회차는 유지.
 */

import { listLiveChapters, type DashboardChapter } from './dashboard-derive';

export type StatisticsMode = 'completion' | 'dropoff';

export const STATISTICS_MODES: readonly StatisticsMode[] = ['completion', 'dropoff'];

export type StatisticsState = {
  mode: StatisticsMode;
  /** 선택 회차 id(공개 회차만). 공개 회차가 없으면 null. */
  chapterId: string | null;
};

export function isStatisticsMode(value: unknown): value is StatisticsMode {
  return value === 'completion' || value === 'dropoff';
}

/**
 * 모드 1 + 마지막 공개 회차. `preferredChapterId`(예: URL `?chapter=`로 서버가 이미 고른 회차)가
 * 공개 회차면 그것을 쓴다.
 */
export function initialStatisticsState(
  chapters: readonly DashboardChapter[],
  preferredChapterId?: string | null
): StatisticsState {
  const live = listLiveChapters(chapters);
  const preferred = preferredChapterId ? live.find((chapter) => chapter.id === preferredChapterId) : undefined;
  return { mode: 'completion', chapterId: preferred?.id ?? live.at(-1)?.id ?? null };
}

/** 작품 카드 변경: 이전 상태와 무관하게 초기화한다. */
export function onWorkChanged(
  _state: StatisticsState,
  chapters: readonly DashboardChapter[],
  preferredChapterId?: string | null
): StatisticsState {
  return initialStatisticsState(chapters, preferredChapterId);
}

/** 회차 버튼(모드 1의 x축 버튼 또는 모드 2의 번호 버튼): 이탈 구간 모드로 바꾸고 그 회차를 선택한다. */
export function onChapterPicked(_state: StatisticsState, chapterId: string): StatisticsState {
  return { mode: 'dropoff', chapterId };
}

/** 탭 전환: 선택 회차는 그대로 둔다. */
export function onModeChanged(state: StatisticsState, mode: StatisticsMode): StatisticsState {
  return state.mode === mode ? state : { ...state, mode };
}
