/**
 * 30-07 (HUB-01, HUB-02, D-08/D-13, T-30-10): `/studio/dashboard`의 URL `work`/`chapter` 해석(순수 함수).
 *
 * 30-04 `resolveSelectedWork`/`resolveSelectedChapter`를 그대로 재사용한다(대체 규칙 중복 없음):
 *  - `work`가 owner-scoped 목록(`loadDashboardWorks`)에 없으면(타인 작품·없는 id) 무시하고 최근 활동 작품.
 *  - `chapter`가 선택 작품의 공개 회차가 아니면 마지막 공개 회차. 공개 회차가 없으면 null.
 *  - 목록이 비었거나 오류면 선택은 null이지만 경제 aside는 계정 단위라 항상 보인다(`showEconomyAside: true`).
 * 페이지는 여기서 고른 id만 `loadDashboardSelection`에 넘긴다 — URL 원문은 RPC 인자로 가지 않는다.
 */
import {
  resolveSelectedChapter,
  resolveSelectedWork,
  type DashboardWork,
  type DashboardWorksResult,
  type SearchParamValue,
} from '@/lib/studio/dashboard-data';
import type { LiveChapter } from '@/lib/studio/dashboard-derive';

export type DashboardListState = 'list' | 'empty' | 'error';

export type ResolvedDashboardSelection = {
  listState: DashboardListState;
  work: DashboardWork | null;
  chapter: LiveChapter | null;
  /** 경제·크레딧 aside는 작품 0개·목록 오류에서도 유지한다(UI-SPEC A1). */
  showEconomyAside: true;
};

export function resolveDashboardSelection({
  worksResult,
  workParam,
  chapterParam,
}: {
  worksResult: DashboardWorksResult;
  workParam?: SearchParamValue;
  chapterParam?: SearchParamValue;
}): ResolvedDashboardSelection {
  if (worksResult.status !== 'ok') {
    return { listState: 'error', work: null, chapter: null, showEconomyAside: true };
  }
  const work = resolveSelectedWork(worksResult.works, workParam);
  if (!work) return { listState: 'empty', work: null, chapter: null, showEconomyAside: true };
  return {
    listState: 'list',
    work,
    chapter: resolveSelectedChapter(work, chapterParam),
    showEconomyAside: true,
  };
}
