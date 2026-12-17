---
phase: 30-author-dashboard
plan: 05
subsystem: studio-dashboard-ui
tags: [dashboard, statistics, svg-chart, a11y, tabs]
requirements: [HUB-02]
dependency_graph:
  requires: ["30-03 (lib/studio/dashboard-derive.ts)", "30-04 (lib/studio/dashboard-data.ts DashboardSelection)"]
  provides: ["DashboardStatistics / DashboardStatisticsView", "DashboardChart + x-axis components", "dashboard-statistics-state pure transitions"]
  affects: ["30-07 dashboard-board (wires callbacks, router.replace, useTransition)"]
tech-stack:
  added: []
  patterns: ["controlled view + stateful wrapper", "derived-state reset during render", "SVG viewBox 0 0 100 100 + overlay div markers"]
key-files:
  created:
    - lib/studio/dashboard-statistics-state.ts
    - components/studio/dashboard-statistics.tsx
    - components/studio/dashboard-chart.tsx
    - tests/studio/dashboard-statistics.test.ts
  modified: []
decisions:
  - "통계 카드를 완전 제어형 View와 상태 래퍼 두 층으로 나눠 30-07이 둘 중 하나를 고를 수 있게 했다"
  - "모드 2 그래프는 화면 선택 회차와 selection.dropoff.chapterId가 다르면 로딩(스켈레톤)으로 본다"
  - "통계 RPC 실패 시 탭 목록은 숨기고 제목+카드 내부 오류 블록만 보인다"
metrics:
  duration: ~25m
  completed: 2026-12-15
  tasks: 2
  files: 4
---

# Phase 30 Plan 05: 통계 카드(KPI·두 그래프·최대 하락) Summary

30-04 `DashboardSelection` DTO를 30-03 derive 함수(deriveOwnerKpis / deriveCompletionChart / deriveDropoffChart / deriveSampleNote)에 넘겨 KPI 4개, 회차별 완독률·회차 내 이탈 구간 SVG 그래프, 최대 하락 마커·amber 인사이트 칩, sr-only 데이터 표를 그리는 통계 카드. 수학은 재구현하지 않았다.

## Exported API (30-07 연결용)

### `lib/studio/dashboard-statistics-state.ts` (순수)

| export | 시그니처 | 동작 |
|---|---|---|
| `StatisticsMode` | `'completion' \| 'dropoff'` | 탭 값 |
| `StatisticsState` | `{ mode; chapterId: string \| null }` | |
| `isStatisticsMode(v)` | `unknown => v is StatisticsMode` | Tabs onValueChange 가드 |
| `initialStatisticsState(chapters, preferredChapterId?)` | | 모드1 + (공개 회차면 preferred, 아니면) 마지막 공개 회차, 없으면 null |
| `onWorkChanged(state, chapters, preferredChapterId?)` | | 위 초기화와 동일 |
| `onChapterPicked(state, chapterId)` | | 모드2 + 해당 회차 |
| `onModeChanged(state, mode)` | | 회차 유지, 모드만 변경 |

### `components/studio/dashboard-statistics.tsx` (`'use client'`)

`DashboardStatisticsView` — 완전 제어형:

| prop | 타입 | 설명 |
|---|---|---|
| `selection` | `DashboardSelection` | 30-04 로더 결과 그대로 |
| `mode` | `StatisticsMode` | 현재 탭 |
| `chapterId` | `string \| null` | 화면 선택 회차. `selection.dropoff.chapterId`와 다르면 모드2 그래프 영역은 스켈레톤 |
| `onModeChange` | `(mode) => void` | 탭 전환 |
| `onChapterPick` | `(chapterId) => void` | 모드1 `{n}화` 버튼·모드2 번호 버튼. 부모가 모드2 전환 + `?chapter=` 로드 |
| `onRetryStats` | `() => void` | 통계 실패 카드의 `다시 시도` |
| `onRetryDropoff` | `(chapterId) => void` | 회차 이탈 실패 그래프 영역의 `다시 시도` |
| `statsPending?` | `boolean` | 작품 전환 중: 카드 본문 스켈레톤 + `aria-busy` |
| `dropoffPending?` | `boolean` | 회차 전환 중: 모드2 그래프 영역만 스켈레톤 + `aria-busy` |

`DashboardStatistics` — 상태 래퍼: View props에서 `mode`/`chapterId`를 빼고 `onModeChange`는 선택(알림용). 처음엔 모드1 + `selection.chapter`, `selection.work.id`가 바뀌면 `onWorkChanged`로 초기화, 서버의 `selection.chapter.id`가 바뀌면 그 회차로 맞춘다. 회차 버튼은 내부 상태를 모드2로 바꾼 뒤 `onChapterPick(chapterId)`를 부른다. 30-07은 `onChapterPick`에서 `router.replace(?work&chapter, { scroll: false })`를 `startTransition`으로 감싸고 `isPending`을 `dropoffPending`(작품 전환은 `statsPending`)으로 넘기면 된다.

### `components/studio/dashboard-chart.tsx`

- `DashboardChart` — `{ variant: 'completion'; chart: CompletionChart } | { variant: 'dropoff'; chart: DropoffChart; chapterNumber: number }`. 비었으면 `데이터 없음` 블록.
- `DashboardChartEmpty({ note? })`, `DashboardChartSkeleton()`, `DashboardChartError({ onRetry })`.
- `CompletionChapterButtons({ points, onChapterPick, disabled? })` — 모드1 x축 버튼 + 안내 문구.
- `DropoffAxis()` — `본문 시작 · 25% · 50% · 75% · 본문 끝`.
- `DropoffChapterButtons({ chapters, selectedChapterId, onChapterPick })` — `회차:` + 번호 버튼(`aria-pressed`, `aria-label="{n}화"`).
- `completionChartLabel(chart)`, `dropoffChartLabel(chart, n)` — SVG 요약 문구.
- 칩 클래스 상수 `AMBER_CHIP`, `GRAY_CHIP`, `CHIP_BASE`.

## 구현 요점

- KPI: `dl` + 칸마다 `dt`→`dd`에 `flex-col-reverse`, 2x2(`<lg`)/4열. 순서 연독률/평균 완독률/누적 조회/선호작. 도달 0명·공개 회차 0개면 비율 `—`, 1~4명이면 숫자 유지 + amber `독자 N명 기준 · 표본 적음` 한 번. 선호작 실패는 그 칸만 `—`.
- `aria-live="polite"`는 제목 블록·KPI 블록·인사이트 줄 3곳에만. SVG/표에는 없음.
- Tabs(base-ui, 제어 `value`), `TabsList aria-label="그래프 종류"`, 선택 `bg-foreground text-background`, 높이 44px(모바일)/36px(md+). 회차 버튼 `min-h-11 min-w-11 md:min-h-8 md:min-w-8`.
- 그래프: `viewBox 0 0 100 100`, `preserveAspectRatio=none`, polyline `vector-effect=non-scaling-stroke`, 구간마다 polyline+polygon(면 `fill-primary/12`), 단독 점 4px div, 최대 하락 12px `bg-destructive` 흰 테두리 div(`data-marker="largest-drop"`, aria-hidden — 의미는 인사이트 칩 텍스트). 높이 176px/208px(lg), y축 라벨·50% 점선.
- sr-only 표: 모드1 `회차/도달/완독/완독률`(N행), 모드2 `위치/남은 독자 비율/해당 구간 이탈 %p`(21행).
- 스켈레톤 `animate-pulse motion-reduce:animate-none`.
- Next API는 사용하지 않았다(라우팅은 30-07). 새 의존성 없음.

## Verification

- `node node_modules/vitest/vitest.mjs run tests/studio/dashboard-statistics.test.ts` → `Test Files  1 passed (1)`, `Tests  31 passed (31)`.
- `npx tsc --noEmit` → 오류 0. `npx eslint`(4개 파일) → 경고 0.
- **보류:** 390px/데스크톱 실제 렌더 확인은 페이지 연결 후 30-07에서 오케스트레이터가 수행.

## Commits

- `72c9597` test(30-05): add failing tests for dashboard statistics state and KPIs (RED)
- `3393446` feat(30-05): dashboard statistics card with KPI, tabs and sample states (GREEN)
- `aca4c7a` test(30-05): cover SVG chart a11y, null gaps and largest-drop markers

## Deviations from Plan

1. **[구조] View/래퍼 두 층 분리** — 계획은 컴포넌트 하나였으나, 30-07이 URL 상태를 직접 들 수도 있어 제어형 `DashboardStatisticsView`와 상태 래퍼 `DashboardStatistics`를 둘 다 export했다. 전환 로직은 둘 다 계획대로 순수 함수만 호출.
2. **`initialStatisticsState`/`onWorkChanged`에 선택 인자 `preferredChapterId` 추가** — URL `?chapter=`로 서버가 고른 회차를 첫 렌더에 반영하려고. 공개 회차가 아니면 마지막 공개 회차로 되돌린다. `isStatisticsMode` 가드 추가.
3. **Task 2 차트 구현이 Task 1 GREEN 커밋에 포함** — 통계 카드가 차트를 직접 렌더하므로 함께 구현했고, Task 2 커밋은 차트 전용 테스트(이미 통과)만 추가했다. Task 2는 엄밀한 RED 단계가 없다.
4. **빈/오류 테스트의 `<svg` 검사를 `role="img"`로 변경** — 오류 블록의 lucide 아이콘도 `<svg>`라서 그래프 존재 여부는 `role="img"`로 판단.

## Known Stubs

없음. 모든 값은 30-04 DTO에서 온다.

## Threat Flags

없음. 컴포넌트는 소유권 검사된 집계 DTO만 받으며 독자 식별자를 렌더하지 않는다(테스트로 확인, T-30-08).

## Self-Check: PASSED

- FOUND: lib/studio/dashboard-statistics-state.ts, components/studio/dashboard-statistics.tsx, components/studio/dashboard-chart.tsx, tests/studio/dashboard-statistics.test.ts
- FOUND commits: 72c9597, 3393446, aca4c7a
