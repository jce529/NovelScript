---
phase: 30-author-dashboard
plan: 07
subsystem: studio-dashboard
tags: [dashboard, routing, economy, entry-links, HUB-01, HUB-02, HUB-03]
requirements: [HUB-01, HUB-02, HUB-03]
dependency_graph:
  requires: ["30-02 getEconomySummary", "30-04 dashboard-data loaders/resolvers", "30-05 DashboardStatistics", "30-06 DashboardWorkGrid"]
  provides: ["/studio/dashboard page", "lib/studio/dashboard-routes.ts DASHBOARD_ROUTES + resolveDashboardLink (30/31/32 shared contract)", "DashboardEconomy aside", "resolveDashboardSelection", "StudioDashboardLink", "DashboardMenuItem"]
  affects: ["Phase 31 (economy/earnings flags, account-panel items)", "Phase 32 (writerAi flag, settings hub links)"]
tech-stack:
  added: []
  patterns: ["async searchParams page + Promise.all", "router.replace inside useTransition + useOptimistic selection", "route flag guarded by existsSync test"]
key-files:
  created:
    - lib/studio/dashboard-routes.ts
    - lib/studio/dashboard-selection.ts
    - components/studio/dashboard-economy.tsx
    - components/studio/dashboard-board.tsx
    - components/studio/dashboard-entry-link.tsx
    - app/studio/dashboard/page.tsx
    - tests/studio/dashboard-routes.test.ts
    - tests/studio/dashboard-economy.test.ts
    - tests/studio/dashboard-selection.test.ts
    - tests/studio/dashboard-entry.test.ts
  modified:
    - app/studio/page.tsx
    - components/layout/account-panel.tsx
decisions:
  - "All three DASHBOARD_ROUTES flags start false: app/studio/economy, app/studio/earnings, app/settings/writer/ai page files do not exist yet (checked 2026-12-15)"
  - "BYOK button follows the plan (writerAi /settings/writer/ai), not the older UI-SPEC /studio/settings/ai-providers link, so it shows 준비 중 until Phase 32 flips writerAi"
  - "Work selection uses useOptimistic for the card highlight and a work transition for the stats skeleton; chapter picks use a separate transition so only the mode-2 graph area is busy"
  - "URL carries ?work= and ?chapter= (chapter only after a chapter pick); graph mode stays client state"
metrics:
  duration: ~35m
  completed: 2026-12-15
  tasks: 3
  files: 12
---

# Phase 30 Plan 07: 대시보드 페이지·경로 계약·경제 aside·진입 링크 Summary

`/studio/dashboard` 서버 페이지가 세션 클라이언트로 작품 목록(30-04)과 이번 달 경제 요약(30-02)을 병렬로 읽고, URL `work`/`chapter`를 소유 목록 안에서만 해석해 선택 작품 지표를 불러온다. 클라이언트 보드는 이 값으로 그리드(30-06), 통계(30-05), 경제 aside(신규)를 배치한다. Phase 31/32가 함께 쓰는 경로 상수 `DASHBOARD_ROUTES`도 이 plan에서 정의했다. 진입점은 `/studio` 헤더 링크와 writer 프로필 메뉴 항목 두 곳이다.

## 연결 구조

- **페이지** `app/studio/dashboard/page.tsx`: `searchParams`는 Promise다(Next 16.3.2 page 문서 확인). 다음 세 개를 `Promise.all`로 읽는다.
  - `searchParams`
  - `loadDashboardWorks`
  - `getEconomySummary({ period: 'this_month' })`

  그 뒤 `resolveDashboardSelection`으로 작품·회차를 고르고, 고른 id로만 `loadDashboardSelection`을 호출한다. 로그인·writer 검사는 기존 `app/studio/layout.tsx`가 하고, 페이지는 세션 사용자가 없으면 `/login`으로 보낸다.
- **선택 해석** `lib/studio/dashboard-selection.ts`: `resolveDashboardSelection({ worksResult, workParam, chapterParam }) → { listState: 'list'|'empty'|'error', work, chapter, showEconomyAside: true }`. 30-04의 `resolveSelectedWork`와 `resolveSelectedChapter`를 그대로 불러 쓰고 대체 규칙을 다시 구현하지 않았다.
- **보드** `components/studio/dashboard-board.tsx` (`'use client'`):
  - 작품 카드 클릭: `startWorkTransition`으로 `useOptimistic` 선택 id를 바로 바꾸고 `router.replace('/studio/dashboard?work=…', { scroll: false })`를 부른다. 전환 중에는 `statsPending`이 켜져 통계 카드 본문만 스켈레톤과 `aria-busy`로 바뀐다.
  - 회차 버튼: `startChapterTransition`으로 `router.replace(?work=…&chapter=…)`를 부른다. 전환 중에는 `dropoffPending`이 켜져 모드 2 그래프 영역만 스켈레톤이 된다.
  - 탭 모드는 30-05 `DashboardStatistics` 래퍼의 클라이언트 상태다. 서버 응답으로 `selection.work.id`가 바뀌면 회차별 모드로 초기화된다.
  - 목록 오류와 통계 `다시 시도`는 `router.refresh()`를 transition 안에서 부른다. 회차 이탈 재시도는 현재 주소와 같으면 refresh, 다르면 그 회차 주소로 replace한다.
  - 작품 0개: 빈 상태 패널과 aside를 2열로 둔다. 목록 오류: 오류 블록 아래 aside가 `lg:col-start-2`에 남는다.
- **경로 계약** `lib/studio/dashboard-routes.ts`:
  - `DASHBOARD_ROUTES` 항목: `economy` `/studio/economy`, `earnings` `/studio/earnings`, `writerAi` `/settings/writer/ai`.
  - `resolveDashboardLink(entry)`는 `{ kind: 'link', href }` 또는 `{ kind: 'disabled' }`를 돌려준다.
  - 플래그는 셋 다 false다. 해당 route 파일이 아직 없다.
  - 31/32 소비 계약과 existsSync 가드는 주석으로 남겼다.
- **경제 aside** `components/studio/dashboard-economy.tsx`:
  - 잔액과 순 크레딧은 필드별 오류 문구를 따로 보인다. 크레딧은 0 이상이면 `+n`, 음수면 `−n`(U+2212)이다.
  - `토큰 충전`은 `useTokenTopup().openTopup({ source: 'header' })`를 부른다. 열기 전에 버튼에 포커스를 맞춰 모달이 닫힐 때 이 버튼으로 돌아온다. 충전이 반영되면 흐름 훅이 `router.refresh()`를 불러 잔액을 다시 읽는다.
  - BYOK 버튼은 `writerAi` 항목을 따른다.
  - `현금 환전 (준비 중)`은 disabled이고 안내 문구가 붙는다.
  - 비활성 목적지는 앵커 대신 `aria-disabled` span과 `준비 중` 칩으로 그려 탭 순서에서 빠진다.
  - `DashboardRouteLink`도 export해 31/32가 재사용할 수 있다.
- **진입**:
  - `components/studio/dashboard-entry-link.tsx`의 `StudioDashboardLink`(아웃라인, `/studio/dashboard`)를 `/studio` 헤더의 `새 작품 만들기` 왼쪽에 넣었다. 기존 목록은 그대로다.
  - `account-panel.tsx`에 `DashboardMenuItem({ isWriter })`를 export하고, `작품 관리하기` 항목 바로 아래에 writer에게만 1개 렌더한다. 31/32 항목은 넣지 않았다.

## 검증

- 계획의 전체 verify 명령(`node node_modules/vitest/vitest.mjs run`, 10개 파일)은 **Test Files 10 passed (10), Tests 150 passed (150)**.
  - 신규 테스트: routes 8, economy 9, selection 9, entry 5.
- 관련 회귀 테스트(series-pages, badges, header-topup, reader-header)는 4 files / 36 tests 통과.
- `npx tsc --noEmit`는 오류 0. 변경 파일 대상 `npx eslint`는 경고 0.
- **화면 확인(오케스트레이터, 2026-12-15, 일회용 DB + `next dev --webpack` 3100)**: 시드 작가 1명·독자 7명·작품 3개(연재중 6화/4화부터 유료+임시저장 회차, 임시저장 작품, 완결·표본 2명), 선호작 3, 원장 CONTENT_SALE +300/+150/−50.
  - 데스크톱 1440: 카드 3열 + 오른쪽 aside. KPI 연독률 100%·평균 완독률 77%(20/26)·누적 조회 156·선호작 3, `독자 7명 기준`, 최대 하락 `5화에서 33%p 하락`(손계산 일치). 크레딧 `+400 토큰`, 잔액 1,400. 표본 2명 작품 카드는 `—`.
  - 회차 버튼 클릭 → `회차 내 이탈 구간` 전환, URL `?work=&chapter=`, 3화 곡선 끝 60%(3/5)·`20% 지점에서 20%p 이탈`.
  - 타인 작품·회차 id를 URL에 넣으면 무시되고 본인 기본 작품 통계가 보인다.
  - 비활성 3개(상세 보기·BYOK·정산 내역)는 `span aria-disabled` tabIndex −1, 앵커 없음. `토큰 충전` → 기존 `토큰 충전소` 모달, 닫으면 포커스가 버튼으로 복귀.
  - 390px: 가로 스크롤 없음(scrollWidth 390), 1열, KPI 2x2, main 안 버튼·링크 44px 미만 0개.
  - `/studio` 헤더 `대시보드`(40px, `새 작품 만들기`와 같은 높이), writer 계정 메뉴 `작품 관리하기` 아래 `대시보드` 1개.
  - 미확인: 작품 0개·목록 오류 상태는 실제 화면 대신 unit 테스트로만 확인. 스켈레톤 범위는 dev 응답이 빨라 육안 확인 못 함.
  - 발견(설계 판단 필요): 회차별 완독률 x축 회차 버튼이 UI-SPEC대로 `flex-wrap` 왼쪽 정렬이라 그래프 점(x=(i+0.5)/N) 아래에 정렬되지 않는다. 사용자 확인 대기.
  - worktree의 `node_modules`가 심볼릭 링크라 Turbopack dev는 `Symlink ... points out of the filesystem root`로 실패해 `--webpack`으로 확인했다(코드 문제 아님).
- DB 테스트(`read-boundary.database`, `author-bookmark-count.database`)는 오케스트레이터가 일회용 DB(0064 적용)에서 26/26 통과 확인(30-01).

## Commits

| Task | Commit | Message |
|------|--------|---------|
| 1 RED | 0d2550a | test(30-07): add failing tests for dashboard routes contract and economy aside |
| 1 GREEN | 92240b9 | feat(30-07): shared dashboard route contract and economy aside |
| 2 | 2f7f599 | feat(30-07): /studio/dashboard page with owner-checked work/chapter URL state |
| 3 | 5219f15 | feat(30-07): dashboard entry links in /studio header and writer account menu |

## Deviations from Plan

1. **[계획 vs UI-SPEC 충돌, 계획 따름] BYOK 링크**
   - 30-UI-SPEC과 30-CONTEXT D-04는 BYOK를 "항상 활성 `/studio/settings/ai-providers`"로 정했다. 계획(최신 경로 결정)은 옛 경로를 쓰지 말고 `writerAi`(`/settings/writer/ai`)를 쓰라고 한다.
   - 계획을 따랐다. 그래서 Phase 32 전까지 대시보드에서 BYOK 버튼이 `준비 중` 비활성으로 보인다.
   - 기존 키 관리 화면으로 가는 진입로가 대시보드에서 잠시 사라지는 셈이다. 원치 않으면 `DASHBOARD_ROUTES` 밖의 임시 링크가 필요하다. 사용자 판단 사항이다.
2. **[Rule 1] 테스트 정규식**: economy 테스트의 `not.toContain('<a')`가 `<aside`에도 걸려 `/<a[\s>]/`로 고쳤다(GREEN 커밋에 포함).
3. **추가 export**: `DashboardRouteLink`, `formatCreditValue`, `formatTokenValue`, `dashboardSelectionHref`, `STUDIO_DASHBOARD_HREF`. 31/32 재사용과 테스트를 위한 것이다.
4. **verify 명령**: `npx vitest … | grep` 대신 지시대로 `node node_modules/vitest/vitest.mjs run`을 썼다. `graphify update`는 실행하지 않았다(오케스트레이터 담당).

## Threat Flags

없음.
- T-30-10: layout의 writer 검사와 owner-scoped 로더로 막았다. URL 원문은 RPC에 가지 않고, 선택 테스트로 확인했다.
- T-30-11: 비활성 목적지에는 앵커를 만들지 않는다. economy 테스트로 확인했다.

## Known Stubs

- `DASHBOARD_ROUTES`의 세 항목이 의도적으로 비활성(`준비 중`)이다. Phase 31(economy/earnings)과 Phase 32(writerAi)가 화면을 만들면서 플래그를 전환한다. routes 테스트가 가드한다.

## Self-Check: PASSED

- FOUND: 신규 파일 10개, 수정 파일 2개
- FOUND commits: 0d2550a, 92240b9, 2f7f599, 5219f15

## 후속 수정: BYOK 링크 (2026-12-15, 사용자 결정 "기존 화면에 연결")

- `lib/studio/dashboard-routes.ts`에 `BYOK_LEGACY_HREF`(`/studio/settings/ai-providers`)와 `resolveByokLink(writerAi?)`를 추가했다. `writerAi`가 켜져 있으면 `/settings/writer/ai`, 꺼져 있으면 기존 키 관리 화면으로 가는 링크를 준다. BYOK 버튼은 비활성 상태가 되지 않는다.
- `DASHBOARD_ROUTES`의 이름과 경로는 그대로다(31/32 계약 불변). Phase 32는 `/settings/writer/ai`를 만들 때 `writerAi` 플래그만 켜면 BYOK 버튼이 허브로 바뀐다.
- `components/studio/dashboard-economy.tsx`: BYOK 버튼이 `resolveByokLink`를 쓴다. 비활성 span은 상세 보기, 정산·수익 내역 보기 2개다.
- 테스트: dashboard-routes·dashboard-economy 18/18 통과, tsc 0, eslint 0. 브라우저에서 BYOK 링크를 누르면 `/studio/settings/ai-providers`(AI 제공자 설정)가 열리는 것을 확인했다.
- 위 Deviations 1번(BYOK 비활성)은 이 수정으로 해소됐다.

## 후속 수정: 회차별 완독률 x축 C안 (2026-12-16, 사용자 결정 "C로 구현")

- 문제: 회차 버튼 줄이 `flex-wrap`이라 버튼이 그래프 점 아래에 오지 않았다. 비교 목업(A 현행 / B 칸 정렬 / C B+가로 끌기): https://claude.ai/artifact/6eppJxYrp8txArHqw11PMn
- 구현(`components/studio/dashboard-chart.tsx`): 그래프와 회차 버튼 줄을 한 가로 트랙에 넣고 버튼을 N칸 그리드로 배치(점 x=(i+0.5)/N 바로 아래). 트랙 최소 폭 N×48px(모바일)·N×44px(md 이상, `100화`까지 한 줄). 넘치면 트랙만 가로 스크롤 — 터치 밀기·마우스 끌기(4px 이상 움직이면 끌기, 끈 뒤 클릭은 무시)·가로 휠·스크롤바. y축 눈금은 트랙 밖 고정. 첫 위치는 오른쪽 끝(최신 회차), 최대 하락 점이 왼쪽 밖이면 그 점을 가운데로(`initialTrackScrollLeft`). 넘칠 때만 양 끝 페이드·`옆으로 밀어 이전 회차를 볼 수 있어요.` 안내. `DashboardChart`의 completion variant가 `onChapterPick`을 받아 버튼을 트랙 안에 그린다.
- UI-SPEC: "아래 영역" 문구와 모바일 "가로 스크롤 금지"를 C안으로 갱신(페이지 전체 가로 스크롤 금지는 유지).
- 테스트: `tests/studio/dashboard-statistics.test.ts` 35/35(신규 4), `tests/studio` 25파일 289개 통과, tsc·eslint 0.
- 화면 확인(일회용 DB, 24화 작품 추가 시드): 1440px — 첫 위치 최신 회차, 마우스 끌기로 처음 회차까지 이동, 버튼 위에서 시작한 끌기는 모드 전환 없음, 일반 클릭은 `회차 내 이탈 구간` 전환·URL 갱신. 6화 작품은 버튼 중심과 점 x 오차 0px·스크롤 없음. 390px — 오른쪽 끝 시작, 버튼 44px 이상, 페이지 가로 스크롤 없음.
