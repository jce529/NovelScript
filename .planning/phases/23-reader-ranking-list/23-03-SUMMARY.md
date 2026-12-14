---
phase: 23-reader-ranking-list
plan: "03"
subsystem: reader-navigation
tags: [ranking, header, home, list-filter-bar]
requires: []
provides: [ranking-entry-links, list-filter-bar-period-lock]
affects: [lib/reader/navigation.ts, components/reader/reader-header-frame.tsx, app/page.tsx, components/reader/list-filter-bar.tsx]
key-files:
  modified:
    - lib/reader/navigation.ts
    - components/reader/reader-header-frame.tsx
    - app/page.tsx
    - components/reader/list-filter-bar.tsx
    - tests/reader/navigation.test.ts
    - tests/reader/reader-header.test.ts
    - tests/reader/series-list-components.test.ts
requirements: [RANK-01, RANK-02]
decisions:
  - "랭킹 서브 행은 ReaderSubItem.rankingSub 필드로 구분하고 buildSubRowHref가 분기한다(연재 sub 동작 무변경)."
  - "NAVIGATION_RANKING_SUB_KEYS를 export(23-05 집합 일치 테스트용)."
metrics:
  commits: [a4a846c, 6e90730]
  completed: 2026-12-14
---

# Phase 23 Plan 03: 헤더·홈·필터 랭킹 진입 연결 Summary

헤더 랭킹 탭·서브 4개·홈 더보기 3곳을 /ranking으로 연결하고, ListFilterBar에 선택적 기간 셀렉트·연재 잠금·sort 유지 옵션을 추가했다(기본 동작은 Phase 21 그대로).

## 공유 파일 변경 위치 (Phase 22/29 병합 참고)

**lib/reader/navigation.ts** (전부 추가 위주)
- 타입부: `RankingSubKey`, `NAVIGATION_RANKING_SUB_KEYS`, `RANKING_PERIOD_VALUES` 추가(ReaderSeriesSubKey 바로 아래, +9줄)
- `ReaderSubItem`에 `rankingSub?: RankingSubKey` 1줄 추가
- `READER_MAIN_TABS`의 ranking 항목 `href: null` -> `'/ranking'` (1줄). library 항목 무변경
- `READER_SUB_ROWS.ranking` 4줄 교체(href + rankingSub). library 행 무변경
- `getHeaderVariant`: `path === '/ranking' ||` 1줄 추가
- `getActiveMainTab`: `/ranking` prefix -> `'ranking'` 분기 3줄 추가(`/series/paid` 분기 바로 위)
- `getActiveSubKey` 뒤: `getRankingSubKey`, `readParam`, `buildRankingSubHref` 신규 함수 추가
- `buildSubRowHref`: `if (item.rankingSub) return buildRankingSubHref(...)` 1줄 추가

**components/reader/reader-header-frame.tsx**
- import에 `getRankingSubKey` 1줄, `ReaderHeaderSubRowNav` 안에 `activeRankingSub` 1줄, `isActive` 계산식을 rankingSub 우선 삼항으로 교체(그 외 무변경, free/paid/library 분기 유지)

**app/page.tsx**
- `import Link from 'next/link';` 1줄 추가(파일 맨 위)
- 주간/루키/명예의 전당 `<h2>` 3개를 각각 `<div className="flex items-center justify-between">` 로 감싸고 `더보기 ›` Link 추가. 슬라이더·FeedFilters·FeedCard·listFeed 무변경(U-02)

**components/reader/list-filter-bar.tsx** (23 소유 파일): props 4개(`periodOptions`, `statusAriaLabel`, `statusLocked`, `statusResetsSort`), defaults/paramNames에 `period`, 기간 Select, 연재 Select 잠금(Root `disabled` + 트리거 `aria-disabled`), `handleStatusChange`의 sort 삭제를 `statusResetsSort`로 분기.

## 검증
- vitest: navigation 11, reader-header 9, series-list-components(기존 + 신규 6) 모두 통과(합 46)
- `npx tsc --noEmit`: 오류 없음

## Deviations from Plan
None - plan executed as written. (TDD 순서는 Task 2에서 구현 후 테스트 작성으로 진행, RED 커밋 별도 없음.)

## Threat flags / 열린 항목
- T-23-09: UI 잠금은 표시 보조일 뿐이며 서버 정규화(sub=completed -> status=completed 강제)는 23-04 소관.
- 모바일 셀렉트 3개는 `flex-wrap`으로 줄바꿈하며 별도 균등폭(flex-1) 처리는 하지 않았다(UI-SPEC 시각 미세조정은 23-04 통합 시 확인).

## Self-Check: PASSED
커밋 a4a846c, 6e90730 존재 확인.
