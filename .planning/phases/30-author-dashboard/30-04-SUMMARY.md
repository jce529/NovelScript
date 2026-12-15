---
phase: 30-author-dashboard
plan: 04
subsystem: studio-dashboard
tags: [dashboard, data-loader, rls, owner-scope, tdd]
requires: [30-01 author_work_bookmark_count RPC, 30-03 dashboard-derive, 26-03 reading-metrics parsers]
provides: [lib/studio/dashboard-data.ts]
affects: [30-05, 30-06, 30-07]
requirements: [HUB-01, HUB-02]
key-files:
  created:
    - lib/studio/dashboard-data.ts
    - tests/studio/dashboard-data.test.ts
decisions:
  - "Chapters are read with the session client; chapters_owner_all RLS (0002) lets the owner see unpublished/deleted/blinded rows of non-deleted own works, so the full list for valid adjacent pairs needs no admin client"
  - "Work order and default selection use lastActivityAt = max(works.updated_at, non-deleted chapter updated_at/published_at) desc, id tiebreak (no trigger touches works.updated_at on chapter edits)"
  - "Chapter/works query failure = list failure (chips and chapter numbers would be wrong otherwise); card metric, stats, bookmark and dropoff failures are isolated per area"
  - "Selected-work stats and bookmark count are separate results so a bookmark RPC failure does not blank the rate KPIs"
metrics:
  duration: "~20m"
  completed: 2026-12-15
  tests: 31
---

# Phase 30 Plan 04: 작가 대시보드 데이터 로더 Summary

세션(RLS) 클라이언트로 본인 작품(임시저장 포함)·전체 회차(본문 제외)·카드 공개 지표를 읽고, URL의 work/chapter 값을 본인 목록 안에서만 해석해 선택 작품의 `work_chapter_metrics`·`author_work_bookmark_count`와 선택 회차의 `chapter_dropoff`만 부르는 owner-scoped 로더를 만들었다. 영역별 실패가 격리된 DTO 하나를 30-03 순수 함수에 바로 넘길 수 있다.

## Exported API (`lib/studio/dashboard-data.ts`, `import 'server-only'`)

### 함수
- `loadDashboardWorks(supabase, { userId }): Promise<DashboardWorksResult>`
- `resolveSelectedWork(works, workParam): DashboardWork | null`: 목록에 있는 id면 그 작품, 아니면 `works[0]`(최근 활동). 대소문자 무시, `string[]`은 첫 값.
- `resolveSelectedChapter(work, chapterParam): LiveChapter | null`: 그 작품의 공개 회차면 그 회차, 아니면 마지막 공개 회차.
- `loadDashboardSelection(supabase, { works, workParam?, chapterParam? }): Promise<DashboardSelection | null>`
- `loadAuthorDashboard(supabase, { userId, workParam?, chapterParam? }): Promise<AuthorDashboardData>`: 목록 → 선택을 한 번에 실행한다. 경제 요약(30-02)은 페이지가 따로 `Promise.all`로 부른다.

### DTO
```ts
type DashboardChapterRow = DashboardChapter & { publishedAt: string | null; updatedAt: string | null };
type CardMetricsResult = { status: 'ok'; summary: WorkReadingMetrics | null } | { status: 'error' };
type DashboardWork = {
  id; title; coverImageUrl: string | null; serialStatus: 'ongoing' | 'completed';
  createdAt; updatedAt; lastActivityAt: string;
  chapters: DashboardChapterRow[];          // 비공개·삭제·블라인드 포함 전체, (orderIndex, id) 정렬
  liveChapterCount: number;
  latestLiveChapter: { id; number; publishedAt: string | null } | null;
  cardMetrics: CardMetricsResult;
};
type DashboardWorksResult = { status: 'ok'; works: DashboardWork[] } | { status: 'error' };
type DashboardSelection = {
  work: DashboardWork;
  chapter: LiveChapter | null;                                                     // number = N화
  stats: { status: 'ok'; chapterMetrics: WorkChapterMetrics } | { status: 'error' };
  bookmarks: { status: 'ok'; count: number } | { status: 'error' };
  dropoff: { status: 'ok'; chapterId; dropoff: ChapterDropoff } | { status: 'error'; chapterId } | null;
};
type AuthorDashboardData = { works: DashboardWorksResult; selection: DashboardSelection | null };
type SearchParamValue = string | string[] | null | undefined;
```

### 30-05/06/07 연결 방법
- 카드(30-06): `deriveSerialChip(w.chapters, w.serialStatus)`, `derivePriceChip(w.chapters)`, `deriveCardRates(w.cardMetrics.status === 'ok' ? w.cardMetrics.summary : null)`. `최신 {latestLiveChapter.number}화 · {publishedAt KST M월 D일} 업데이트`, `latestLiveChapter === null`이면 `아직 공개한 회차가 없어요`. 그리드 상태: `works.status === 'error'` → 오류, `works.works.length === 0` → 빈 상태.
- 통계(30-05): `stats.status === 'ok'`이면 `deriveOwnerKpis({ chapters: sel.work.chapters, chapterMetrics: stats.chapterMetrics, summary })`와 `deriveCompletionChart(sel.work.chapters, stats.chapterMetrics)`를 쓴다. `summary`는 `sel.work.cardMetrics`가 ok일 때의 `summary`다. 선호작은 `bookmarks`, 이탈 그래프는 `dropoff.status === 'ok'`일 때 `deriveDropoffChart(dropoff.dropoff, sel.chapter.number)`. 그래프 아래 회차 버튼은 `listLiveChapters(sel.work.chapters)`로 만든다.
- 페이지(30-07): `resolveDashboardSelection`이 `resolveSelectedWork`/`resolveSelectedChapter`를 재사용하면 같은 대체 규칙이 유지된다.

## 경계와 검증 결과
- **소유 범위:** `works`는 `.eq('owner_id', userId).is('deleted_at', null)`로 읽고 JS에서 `owner_id`를 한 번 더 확인한다. 회차는 소유 작품 id로만 `.in('work_id', …)` 조회한다(100개씩 나누고 1000행 단위 `range` 페이지).
- **RLS 확인:** `chapters_owner_all`(0002)이 본인 작품의 전체 회차 SELECT를 허용한다. 0005/0006 컬럼 권한이 `id, work_id, order_index, is_published, price_tier, published_at, updated_at, deleted_at, view_count, admin_blinded`를 허용하고 `content`·`char_count`는 막는다. 로더도 이 컬럼만 select한다. 0039 restrictive 정책은 OAuth 토큰에만 적용되고 브라우저 세션은 통과한다. 관리자 클라이언트는 쓰지 않았다.
- **T-30-06:** URL 값은 RPC 인자로 쓰지 않는다. 목록·공개 회차에서 해석한 id만 쓴다. 타인 work, 다른 작품의 chapter, 비공개 chapter 값은 대체 규칙으로 처리된다(테스트로 확인).
- **T-30-07:** 응답은 `parseWorkReadingMetrics`·`parseWorkChapterMetrics`·`parseChapterDropoff`로 검사한다. 추가로 다음 경우를 오류로 본다:
  - 응답 `workId` 또는 `chapterId`가 요청한 값과 다른 경우
  - chapterMetrics에 선택 작품 밖의 회차가 들어 있는 경우
  - 선호작 수가 음수이거나 소수이거나 숫자가 아닌 경우(bigint 문자열은 허용)
  - RPC가 throw한 경우

  위 경우는 모두 해당 영역만 `error`가 된다.
- **성능:** 카드 지표 RPC는 동시 4개로 제한하고, 선택 영역 RPC 3개는 병렬로 부른다.
- `node node_modules/vitest/vitest.mjs run tests/studio/dashboard-data.test.ts`: **31/31 통과**. dashboard-derive를 포함하면 56/56. `npx tsc --noEmit`: 오류 0.

## Commits
| Task | Commit | Message |
|------|--------|---------|
| RED (1+2) | 4335fe3 | test(30-04): add failing tests for owner-scoped dashboard data loader |
| GREEN (1+2) | ec40bc6 | feat(30-04): owner-scoped dashboard data loader |

## Deviations from Plan
- 두 task가 같은 두 파일을 다루므로 RED 커밋 1개와 GREEN 커밋 1개로 묶었다.
- 플랜에 없던 것을 정했다:
  - 작품 정렬 기준을 `works.updated_at` 단독에서 `lastActivityAt`으로 정했다. 회차 저장·게시가 `works.updated_at`을 갱신하는 트리거가 없기 때문이다.
  - 선호작 결과를 통계(`stats`)와 분리했다.
- 이 둘은 UI 계약을 좁히지 않는 범위의 구현 재량이다.

## Known Stubs
None.

## Self-Check: PASSED
- FOUND: lib/studio/dashboard-data.ts, tests/studio/dashboard-data.test.ts
- FOUND: 4335fe3, ec40bc6
