---
phase: 30-author-dashboard
plan: 06
subsystem: studio-dashboard-ui
tags: [dashboard, studio, ui, work-grid, HUB-01]
requirements: [HUB-01]
dependency_graph:
  requires: [30-03 dashboard-derive, 30-04 dashboard-data DTOs]
  provides: [DashboardWorkGrid, DashboardWorkCard, DashboardWorkGridEmpty, DashboardWorkGridError, workSelectionHref, workHomeHref, resolveWorkGridState, buildWorkCardView, formatKstMonthDay]
  affects: [30-07 dashboard page wiring]
tech-stack:
  added: []
  patterns: [client component fed by server DTO, pure view-model helper + renderToStaticMarkup tests]
key-files:
  created:
    - components/studio/dashboard-work-grid.tsx
    - tests/studio/dashboard-work-grid.test.ts
  modified: []
decisions:
  - "Card date line uses latestLiveChapter.publishedAt (KST), falling back to lastActivityAt; if neither parses, shows `최신 N화` only"
  - "Grid does not call router itself: onSelectWork(workId) / onRetry() callbacks; 30-07 does router.replace(workSelectionHref(id), { scroll: false }) and router.refresh()"
  - "workSelectionHref carries only ?work= (graph mode/chapter stay client state, UI-SPEC A6)"
metrics:
  duration: ~20m
  completed: 2026-12-15
  tasks: 2
  files: 2
---

# Phase 30 Plan 06: 작품 카드 그리드·빈 상태·목록 오류 Summary

30-04 로더 DTO(`DashboardWorksResult`)를 받아 30-03 derive 함수로 칩·공개 비율을 만들고, 선택 버튼(aria-pressed)과 형제 `작품 홈으로` 링크를 가진 `auto-fit minmax(280px,1fr)` 카드 그리드, 보드 30 빈 상태 패널, 목록 조회 오류 블록을 구현했다.

## 컴포넌트 · props (`components/studio/dashboard-work-grid.tsx`, `'use client'`)

| Export | Props / 시그니처 | 설명 |
|---|---|---|
| `DashboardWorkGrid` | `{ works: DashboardWorksResult; selectedWorkId: string \| null; onSelectWork: (workId: string) => void; onRetry: () => void; retrying?: boolean }` | `resolveWorkGridState`로 list/empty/error를 골라 렌더. list는 `section` + sr-only h2 `작품 목록` + 그리드 |
| `DashboardWorkCard` | `{ work: DashboardWork; selected: boolean; onSelect: (workId: string) => void }` | 래퍼 div 안에 선택 `button`(aria-pressed, 칩·제목·두 줄 문구 포함 → 접근 가능한 이름) + `Separator` + `Link` `작품 홈으로`(`aria-label="{제목} 작품 홈으로"`, `/studio/{id}`). 선택 시 `border-primary bg-primary/5 ring-1 ring-primary` |
| `DashboardWorkGridEmpty` | 없음 | BookOpen 40px, h2 `아직 작품이 없어요`, 안내 문구, `+ 새 작품 만들기` → `/studio/works/new`. 에디터 둘러보기 버튼 없음(A2) |
| `DashboardWorkGridError` | `{ onRetry: () => void; retrying?: boolean }` | TriangleAlert, h2 `작품을 불러오지 못했어요`, `새로고침해 주세요.`, `다시 시도` 버튼(`retrying`이면 disabled) |
| `resolveWorkGridState(result)` | `DashboardWorksResult \| null \| undefined → 'list' \| 'empty' \| 'error'` | 부모가 `empty`일 때만 통계 영역을 숨기고 aside는 항상 남긴다(A1). `error`는 aside 숨김 조건이 아니다 |
| `workSelectionHref(workId)` | `→ '/studio/dashboard?work={encoded id}'` | 30-07이 `router.replace(href, { scroll: false })`에 넘길 값 |
| `workHomeHref(workId)` | `→ '/studio/{encoded id}'` | 카드 홈 링크 |
| `buildWorkCardView(work)` | `DashboardWork → WorkCardView` | `deriveSerialChip`·`derivePriceChip`·`deriveCardRates` 결과 + `최신 {N}화 · {M}월 {D}일 업데이트` / `아직 공개한 회차가 없어요` + `연독률 {X}% · 완독률 {Y}%`(null·표본 부족·카드 지표 실패 → `—`) |
| `formatKstMonthDay(iso)` | `string \| null → string \| null` | Asia/Seoul 기준 `{M}월 {D}일`(0 채움 없음) |
| `DASHBOARD_PATH`, `NEW_WORK_PATH` | 상수 | `/studio/dashboard`, `/studio/works/new` |

30-07 연결 예시:
```tsx
<DashboardWorkGrid
  works={data.works}
  selectedWorkId={data.selection?.work.id ?? null}
  onSelectWork={(id) => router.replace(workSelectionHref(id), { scroll: false })}
  onRetry={() => startTransition(() => router.refresh())}
  retrying={isPending}
/>
```

## 수행 내용

- **Task 1 (TDD):** RED `947de4a` → GREEN `6df1e66`. 카드 표지(이미지 `alt=""` object-cover / 없으면 muted·background 빗금 64x88), 칩 12px/600(indigo는 `bg-primary/10 text-primary`, 그 외 secondary), 제목 한 줄 말줄임 + `title`, 두 줄 muted 문구. 수학은 derive 함수 그대로 사용.
- **Task 2:** 빈 상태·오류 컴포넌트는 GREEN 커밋에 같이 들어갔고, `7682e0a`에서 `resolveWorkGridState`와 두 상태 마크업 테스트를 추가했다.

## 검증

- `node node_modules/vitest/vitest.mjs run tests/studio/dashboard-work-grid.test.ts` → `Test Files  1 passed (1)`, `Tests  13 passed (13)`.
- 검사 항목: aria-pressed true/false 1개씩, `/studio/{id}` href, 모든 `<button>` 안에 `<a` 없음, 표본 부족·지표 실패 `—`, 임시저장 작품 포함, `auto-fit minmax(280px,1fr)` 클래스, 빈 상태 `/studio/works/new` CTA·에디터 둘러보기 없음, 오류 `다시 시도` 버튼·retrying disabled.
- `npx tsc --noEmit`: 내 파일 오류 0. 남은 1건(`tests/studio/dashboard-statistics.test.ts` → `components/studio/dashboard-statistics` 없음)은 병렬 실행 중인 30-05 범위.
- `eslint` 두 파일 경고 없음.
- **보류:** 실제 390px/데스크톱 렌더 확인은 30-07에서 오케스트레이터가 한다.

## Deviations from Plan

- 계획의 verify 명령 `npx vitest run ... | grep`은 오케스트레이터 지시에 따라 `node node_modules/vitest/vitest.mjs run`으로 실행했다(동일 결과).
- Task 2 구현이 Task 1 GREEN 커밋에 같이 들어갔다(같은 파일). Task 2는 테스트 커밋으로 분리했다.

그 외 계획대로 실행.

## Threat surface

T-30-09: 선택 콜백은 DTO의 `work.id`만 넘기고, URL 값은 30-04 로더가 소유 목록에서 다시 찾는다. 새 경계 없음.

## Known Stubs

없음.

## Self-Check: PASSED

- FOUND: components/studio/dashboard-work-grid.tsx, tests/studio/dashboard-work-grid.test.ts
- FOUND commits: 947de4a, 6df1e66, 7682e0a
