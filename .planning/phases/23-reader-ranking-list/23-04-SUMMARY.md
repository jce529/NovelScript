---
phase: 23-reader-ranking-list
plan: "04"
subsystem: reader-ranking-ui
tags: [ranking, ui, next16, accessibility]
requires: ["23-02", "23-03"]
provides: [ranking-route, rank-badge, ratio-badge, ranking-empty, hall-of-fame-shell]
affects: [app/ranking, components/reader/list-filter-bar.tsx]
key-files:
  created:
    - app/ranking/page.tsx
    - app/ranking/loading.tsx
    - app/ranking/error.tsx
    - components/reader/ranking-page.tsx
    - components/reader/rank-badge.tsx
    - components/reader/ratio-badge.tsx
    - components/reader/ranking-empty.tsx
    - components/reader/hall-of-fame-shell.tsx
    - tests/ranking/ranking-page.test.ts
  modified:
    - components/reader/list-filter-bar.tsx
requirements: [RANK-01, RANK-02, RANK-03, RANK-04]
decisions:
  - "FLAG 해소: 1~3위 강조 없음, 모바일 RatioBadge는 N%(sr-only 연독률), RankBadge 24/32px, 앵커=첫 줄 카드 그리드"
  - "error.tsx는 Next 16.3 stable `retry` prop을 사용(문서상 reset보다 권장)"
  - "SiteHeader는 비동기 서버 컴포넌트라 page.tsx에서 조립하고 RankingPage는 동기 표시 컴포넌트로 둠(테스트 가능)"
  - "ListFilterBar 모바일 셀렉트 flex-1은 periodOptions가 있을 때만 적용(Phase 21 무변경)"
metrics:
  commits: [feat 순위 배지·빈 상태·셸, feat 페이지·그리드·필터 바, feat 로딩·오류·테스트]
  completed: 2026-12-14
---

# Phase 23 Plan 04: /ranking 화면 조립 Summary

/ranking 서버 페이지가 Promise searchParams를 정규화한 뒤 스냅샷을 읽어 서브 행 4종(주간·루키·명예의 전당·완결작), 순위·연독률 배지, 5종 빈 상태, 100위 누적 더보기를 그린다.

## 구현 요약
- `app/ranking/page.tsx`: await searchParams -> normalizeRankingSearchParams -> listRankingSnapshot(hall은 조회 생략), 오류는 loadError.
- `RankingPage`: 설명·기준일+표본 줄(스냅샷 있을 때만, weekly는 갱신 문구 중복 없음), ListFilterBar(정렬/기간/연재, status 독립 쿼리, completed 잠금, statusResetsSort=false), WorkGrid, 100위 문구.
- `RankingEmpty`/`resolveRankingEmptyVariant`: 필터 > rookie/completed > 스냅샷 없음. 필터 초기화는 현재 sub만 보존.
- ListFilterBar: periodOptions가 있을 때 컨트롤 줄 `w-full`, 셀렉트 `max-sm:min-w-0 max-sm:flex-1`(UI-SPEC §2.3).
- `sub=completed -> status=completed` 서버 강제는 23-02 정규화에서 이미 처리, 테스트로 확인.

## Deviations from Plan
- SiteHeader 조립을 ranking-page.tsx가 아닌 page.tsx로 이동(비동기 컴포넌트 렌더 테스트 불가). 영향 없음.
- error.tsx는 plan의 `reset()` 대신 문서 권장 `retry()` 사용.
- TDD RED 커밋 분리 없이 구현+테스트를 태스크 단위로 커밋.

## Verification
- `vitest run tests/ranking/ranking-page.test.ts tests/reader/series-list-components.test.ts`: 44 passed
- `vitest run tests/ranking tests/reader`: 460 passed, 1 failed(아래), DB 필요 파일 7개는 DB 미연결로 수집 실패(환경)
- `npx tsc --noEmit`: 오류 없음

## Known Stubs
None.

## Open Issues
- `tests/reader/home-structure.test.ts` "has no promo banner or fake 더보기"가 실패: 23-03이 홈에 실제 `더보기 ›` 링크를 추가해 생긴 회귀(이 plan 파일 아님). 해당 단언을 "가짜 더보기 없음" 의도에 맞게 수정 필요(총괄/23-03 후속).
- 모바일 footer 숨김 시 SeriesCard의 빈 footer div가 gap 4px를 남김(SeriesCard 무변경 계약). 브라우저 확인은 23-06.
- RatioBadge corner 위치는 SeriesCard 고정 `top-2 right-2`(모바일 4px 아님).

## Self-Check: PASSED
