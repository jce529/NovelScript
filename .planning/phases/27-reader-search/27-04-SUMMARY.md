---
phase: 27-reader-search
plan: "04"
subsystem: reader-search-results
tags: [search, results-page, tabs, tag-filter, empty-states]
requirements: [SEARCH-01, SEARCH-03, SEARCH-04]
dependency_graph:
  requires: [27-02 (parseSearchParams, queries), 27-03 (SearchEntry), 28-03 (/author/[authorId])]
  provides: [app/search, lib/search/presentation.ts, components/reader/search-results.tsx, components/reader/search-result-rows.tsx]
key-files:
  created:
    - lib/search/presentation.ts
    - app/search/page.tsx
    - app/search/loading.tsx
    - app/search/error.tsx
    - components/reader/search-results.tsx
    - components/reader/search-result-rows.tsx
    - tests/search/search-page.test.ts
  modified:
    - app/works/[workId]/page.tsx
    - tests/reader/work-detail-shell.test.ts
metrics:
  completed: 2026-12-12
  tasks: 3
---

# Phase 27 Plan 04: 검색 결과 페이지 Summary

`/search`가 q·tab·page·tag URL로 전체/작품/태그/작가 결과와 정확 일치 태그 필터를 서버 렌더하고, 빈/짧음/탭 0건/오류/로딩 상태를 순수 로직 + 컴포넌트로 보여준다. 페이지 로더는 로그를 남기지 않는다.

## Commits
- cbcc45f test(27-04) RED, 7ee4120 feat presentation, 6c10d7c feat page/rows/states, 3d95c23 feat work detail mobile search link

## Behavior
- 전체 탭 미리보기 작품5·태그10·작가5, 단독 탭 태그30·작가20, 작품은 `?tab=works&page=N` 누적(N*20, 최대 25페이지로 clamp), 건수 `99+`.
- 태그 필터 `/search?tag=`: 정확 일치, 탭·입력창 없음, 1개 더 조회해 더보기 여부 판단(건수 줄은 `작품 N개[ 이상]`).
- 작품 행 -> `/works/{id}`, 작가 행 -> `/author/{authorId}`, 태그 칩 -> `/search?tag=`. 연독률 Badge는 값이 있을 때만(0058 RPC는 값이 없어 현재 항상 숨김).
- `랭킹 보러 가기` -> `/#weekly-ranking` (Phase 23 랭킹 라우트 미존재).
- `app/works/[workId]/page.tsx` 모바일 `검색 (준비 중)` 버튼을 44px `/search` 링크로 교체.

## Tests
- `verify-vitest-count --project unit tests/search/search-page.test.ts`: passed=20 failed=0 skip=0.
- `tests/search tests/reader/search-entry.test.ts tests/reader/reader-header.test.ts`: passed=91 failed=0.
- `tsc --noEmit`: 신규 오류 없음(기존 `app/layout.tsx` LayoutProps 1건). eslint 변경 파일 오류 없음.
- `tests/reader/work-detail-shell.test.ts`: 기존 4건 실패(`getPublicWorkAuthor` mock 누락, Phase 28) 그대로, 늘지 않음. 해당 파일의 `검색 (준비 중)` 단언 1줄은 `/search` 링크 단언으로 갱신.

## Deviations from Plan
1. **작가 행 대표작 미표시**: 27-01 RPC가 대표작을 내려주지 않아(`작품 {n}편`만) UI-SPEC의 `대표작 {작품명}` 생략. 필요하면 RPC 확장 별도 필요.
2. **q 없음 데스크톱**: 본문 인라인 패널이 `SearchEntry`(입력 포함)라 데스크톱도 본문 입력이 한 개 더 생긴다(헤더 입력과 중복). 패널만 분리하려면 `search-entry.tsx` 수정 필요.
3. **error.tsx**: 설치된 Next 문서대로 `reset`이 아니라 `retry` prop 사용. 데이터 조회 실패(`ok:false`)는 페이지 내 `RefreshErrorCard`(`router.refresh`)로 처리.
4. **더보기**는 서버 누적 페이지(`router.push(..., {scroll:false})`) 방식이며 클릭 시 `useTransition`으로 disabled/`불러오는 중…`.
5. 위 tests/reader/work-detail-shell.test.ts 한 줄 수정(파일 목록 밖).

## Known Stubs
없음. (`SearchWorkRow`의 `readThroughRate`는 Phase 26 지표 연결 전까지 undefined -> Badge 숨김, 의도된 폴백.)

## Pending UAT (브라우저 수동, 미실행)
1. 4탭·태그 필터 렌더, 탭 전환 시 q 유지·스크롤 유지·탭 포커스 유지, 새로고침/탭 이동에서 `search_queries` 증가 없음.
2. 더보기: 새 첫 행 포커스, aria-live `작품 N개 더 불러왔어요`, 진행 중 disabled.
3. 세 행의 링크 이동(작품 -> `/works/..`, 작가 -> `/author/..`, 태그 -> `?tag=`), `<mark>` 강조, 44px 대상, Badge 숨김.
4. 빈 q(모바일 자동 포커스 + 인라인 패널), 1글자 안내 + 입력 포커스, 전체 0건 카드 버튼, 탭 0건 `전체 결과 보기`, 오류 `다시 시도`, 로딩 스켈레톤·reduced-motion.
5. 360px 가로 스크롤 없음(탭 줄만 내부 스크롤), 다크 모드, 비로그인 동선.
6. 작품 상세 모바일 검색 링크 -> `/search`.

## Self-Check: PASSED
- 생성 파일 7개 존재, 커밋 4건 존재.

## 후속 수정 (2026-12-13)

- 데스크톱 `/search` 빈 q: 본문 입력을 `md:hidden`(SearchEntry `inputClassName`)으로 숨겨 헤더 입력만 남기고, 최근/추천 패널은 그대로 유지.
- 모바일 태그 화면(`?tag=`)에 빈 검색 입력 추가.
- `SiteHeader`를 `app/search/layout.tsx`로 이동해 error.tsx/loading.tsx에서도 헤더 검색이 유지됨.
- 작가 "대표작" 항목은 RPC 변경이 필요해 보류.
