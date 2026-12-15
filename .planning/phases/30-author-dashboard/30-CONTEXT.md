# Phase 30: 작가 대시보드 (작품 카드 · 완독률 · 이탈 구간) - Context

**Gathered:** 2026-12-15
**Status:** Ready for UI-SPEC (plan은 이 세션에서 이어가지 않음)
**Requirements:** HUB-01, HUB-02, HUB-03

<domain>
## Phase Boundary

작가가 `/studio/dashboard`에서 (1) 자기 작품 카드 그리드와 `새 작품 만들기`, (2) 선택한 작품의 KPI 4개와 그래프 2종(회차별 완독률 / 회차 내 이탈 구간)·가장 크게 하락한 지점, (3) 오른쪽 경제 관리 요약과 이번 달 작가 크레딧을 본다. 데이터는 Phase 26 집계 RPC(0054·0055)를 그대로 쓰고, 작가가 RLS로 읽을 수 없는 두 값(선호작 수·작가 크레딧)만 작가 전용 RPC로 보탠다.

범위 밖: 경제 관리 상세·거래 내역·정산 화면 본체(Phase 31), 설정 허브·BYOK 관리 화면 개편(Phase 32), 작품 홈(Phase 19, 이미 구현), 기간별 통계(누적만), 실결제(Toss).

</domain>

<decisions>
## Implementation Decisions

**기준:** 사용자 지시 "목업을 기준으로 진행"(2026-12-15). 화면 구성·문구·상호작용은 목업 26번 보드(`.planning/design/mockups/project/Dashboard.dc.html`)를 따르고, 아래 D-01~D-04는 목업과 다르게 사용자가 확정한 것이다.

### 사용자 확정 (2026-12-15, AskUserQuestion)
- **D-01 위치:** 대시보드는 **별도 경로 `/studio/dashboard`** 에 만든다. 기존 `/studio` 작품 목록은 그대로 둔다(대체하지 않음). `/studio` 작품 목록 상단에 `대시보드` 링크를, 대시보드에 작품별 `작품 홈으로`(→ `/studio/[workId]`) 링크를 둬 두 화면을 잇는다.
- **D-02 통계 기간 = 누적:** 연독률·완독률·이탈 구간은 Phase 26 RPC를 **그대로** 쓴다(누적, 기간 인자 없음). 목업의 "최근 30일 기준(샘플)" 문구는 "전체 기간 기준"으로 바꾼다. 30일 집계용 새 RPC는 만들지 않는다. 랭킹·연재 목록의 숫자와 같은 정의다.
- **D-03 이번 달 작가 크레딧 = 계정 전체 합계:** 작품 선택과 무관하게 계정 단위로 보인다(목업은 선택 작품에 따라 바뀌었으나 변경). 경제 관리 카드와 같은 계정 단위 오른쪽 열이다.
- **D-04 31·32 링크 = 경로 상수 한 곳:** `상세 보기 ›`(Phase 31 경제 관리 상세), `정산·수익 내역 보기 ›`(Phase 31), `외부 API 키(BYOK) 등록·관리`(Phase 32) 경로를 상수 모듈 한 곳에 모은다. 대상 화면이 아직 없으면 링크 대신 비활성 `준비 중` 표시. BYOK는 지금 있는 `/studio/settings/ai-providers`로 바로 연결하고, 32가 허브 경로를 확정하면 상수만 바꾼다. **→ 31/32와 맞출 것** (아래 "31/32 경계").

### 작품 카드 그리드 (HUB-01, 목업 그대로)
- **D-05:** 카드 = 표지(없으면 빗금 자리표시) · 연재 상태 칩 · 무료/유료 칩 · 제목 · `최신 N화 · M월 D일 업데이트` · `연독률 X% · 완독률 Y%`. 그리드는 `auto-fit minmax(280px,1fr)`. 임시저장 작품 포함.
- **D-06 연재 상태 칩:** 공개 회차 0개 → `임시저장`(회색), 그 외 `works.serial_status`(0056) `ongoing`→`연재중`(인디고) / `completed`→`완결`(회색).
- **D-07 무료/유료 칩:** 공개 회차 중 `price_tier`가 있는 첫 회차가 N화면 `유료 N화~`, 없으면 `무료`, 공개 회차 0개면 `미정`.
- **D-08 카드 클릭 = 아래 통계 영역의 작품 선택**(목업 그대로, 페이지 이동 없음). 선택 카드는 인디고 테두리·옅은 배경. 첫 진입 선택은 최근 업데이트 작품.
- **D-09 카드 비율 표본:** 카드의 연독률·완독률은 `work_reading_metrics`(공개 요약) 값. 표본 부족(`sampleSufficient=false`)이거나 null이면 숫자 대신 `—`.

### 선택 작품 통계 (HUB-02)
- **D-10 KPI 4개:** 연독률(다음 화로 이어 읽음) · 평균 완독률 · 누적 조회 · 선호작.
  - 연독률·완독률은 작가 본인 화면이므로 표본 5명 미만이어도 값을 보이되 `독자 N명 기준 · 표본 적음` 보조 문구를 붙인다(공개 요약의 숨김 규칙은 독자 화면용). 값의 산식은 0054 정의(도달자 가중·유효 인접쌍)와 같아야 한다 — 소유자 전용 `work_chapter_metrics` 합산 또는 새 RPC 중 계획 단계에서 정한다.
  - 누적 조회 = 공개 회차 `chapters.view_count` 합(중복 제거 없음, 0003 D-09).
  - 선호작 = 해당 작품의 `work_bookmarks` 행 수. RLS가 본인 행만 허용하므로 **작가 전용 집계 RPC가 필요**하다.
- **D-11 그래프 2종(세그먼트 버튼으로 전환):**
  - `회차별 완독률`: 공개 회차 순서대로 `work_chapter_metrics.completionRate` 꺾은선(0~100%). 아래 회차 버튼을 누르면 `회차 내 이탈 구간`으로 전환되며 그 회차가 선택된다.
  - `회차 내 이탈 구간`: `chapter_dropoff` 20구간을 **남은 독자 비율 곡선**으로 그린다 — 구간 k의 값 = (도달 − 0..k-1구간 이탈 합) / 도달. x축 `본문 시작 · 25% · 50% · 75% · 본문 끝`, 아래 회차 번호 버튼으로 회차 전환.
- **D-12 가장 크게 하락한 지점:** 그래프의 인접 두 점 차이가 가장 큰 곳을 빨간 점과 노란 칩으로 표시. 회차별: `N화에서 X%p 하락` + `이 회차 앞뒤의 전개나 분량을 살펴보세요.` / 이탈 구간: `P% 지점에서 X%p 이탈` + `N화 본문에서 독자가 가장 많이 떠난 위치예요. 해당 문단을 살펴보세요.` 값이 null인 회차는 선을 끊고 하락 계산에서 뺀다.
- **D-13 데이터 없음:** 작품 0개 / 선택 작품의 공개 회차 0개 / 도달 독자 0명이면 그래프 자리에 `데이터 없음` 칩 + `발행한 회차가 생기면 통계가 쌓여요.` 작품 0개일 때는 작품 그리드·통계 자리를 보드 30(작가 빈 상태) 패널로 바꾸고, 계정 단위인 오른쪽 경제 관리·크레딧 카드는 남긴다(사용자 확정 2026-12-15).

### 경제 관리 · 크레딧 (HUB-03)
- **D-14 경제 관리 카드:** 토큰 잔액(`wallets.balance`, 독자·작가 공용 지갑) · `토큰 충전`(기존 `components/payment/token-topup-dialog.tsx` 충전 모달을 연다 — 헤더와 같은 흐름·같은 결제 미연동 상태) · BYOK 링크 · 비활성 `현금 환전 (준비 중)` + 안내 문구.
- **D-15 이번 달 작가 크레딧:** 이번 달(KST 1일 0시~) 결제 완료된 유료 회차 판매의 `order_items.author_amount` 합(0017, 90% 잠정). `orders`/`order_items` RLS가 구매자 본인만 허용하므로 **작가 전용 집계 RPC가 필요**하다. 환불 처리·월 경계·대여 포함 여부 정의는 Phase 31 정산 화면과 같아야 한다 → 31과 맞출 것. 보조 문구 `유료 회차 소장·대여 (작가 90% 잠정)`(대여는 Phase 33 전까지 0).

### 진입 동선
- **D-16:** 대시보드 진입은 (1) `/studio` 작품 목록 상단 `대시보드` 링크, (2) 프로필 메뉴(`components/layout/account-panel.tsx`)의 스튜디오 항목 근처. 프로필 메뉴 항목 구성은 Phase 32 설정 허브 진입과 겹치므로 → 32와 맞출 것. 상단 breadcrumb `내 스튜디오 / 대시보드`.

### 31/32 경계 (사용자 확인 완료, 세부 경로는 각 phase가 확정)
| 경계 | Phase 30이 하는 것 | 맞출 상대 |
|---|---|---|
| 경제 관리 `상세 보기 ›` | 경로 상수로 링크, 31 화면 전에는 `준비 중` | 31 (경로 이름) |
| `정산·수익 내역 보기 ›` | 경로 상수로 링크, 31 화면 전에는 `준비 중` | 31 (경로 이름) |
| 이번 달 크레딧 합계 | 계정 합계만 보임 | 31 (크레딧 집계 정의·RPC 공유 여부) |
| BYOK 링크 | 지금은 `/studio/settings/ai-providers` | 32 (허브 AI 섹션 경로) |
| 프로필 메뉴 진입 | 대시보드 항목 하나 | 32 (메뉴 항목 배치) |
| 마이그레이션 번호 | 최신(현재 0062) 다음 번호를 plan 시점에 확인 | 31·32 (같은 번호 충돌 방지) |

### Claude's Discretion
- 그래프 구현(직접 SVG vs 차트 라이브러리), 데이터 로딩 방식(서버 컴포넌트 + 선택 작품 전환 시 서버 액션/라우트 쿼리 `?work=`), 선택 상태의 URL 반영.
- 모바일 배치: 목업에 모바일 보드가 없다 — 카드 그리드 1열, 통계 아래에 경제 관리·크레딧 카드를 쌓는다. KPI는 2×2.
- 표지 이미지 비율·자리표시, 숫자 포맷(천 단위 쉼표), 로딩 스켈레톤.
- 선호작·크레딧 RPC를 하나로 합칠지 나눌지.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### 화면 설계
- `.planning/design/mockups/project/Dashboard.dc.html` — 목업 26번 보드(화면 구성의 기준)
- `.planning/design/UI-DESIGN-BACKLOG.md` §확정된 UI 결정 "작가 대시보드" 행
- `.planning/design/mockups/project/StudioEmptyStates.dc.html` — 보드 30 작가 빈 상태(작품 0개)
- `.planning/design/mockups/project/Economy.dc.html`, `Earnings.dc.html`, `SettingsStudio.dc.html` — 링크 목적지(31·32)

### 요구사항·로드맵
- `.planning/REQUIREMENTS.md` HUB-01~03 (HUB-04~09는 31·32)
- `.planning/ROADMAP.md` Phase 30·31·32 항목

### 지표 데이터 (Phase 26)
- `.planning/phases/26-reader-reading-data/26-CONTEXT.md` — DTO 고정 계약, D-04~D-10
- `supabase/migrations/0054_work_reading_metrics.sql` — `work_reading_metrics`(공개, 표본 5 미만 null)·`work_chapter_metrics`(소유자 전용)
- `supabase/migrations/0055_chapter_dropoff.sql` — `chapter_dropoff`(소유자 전용, 20구간)
- `lib/reader/reading-metrics.ts` — 소비자 타입·검증기(호출부는 아직 없음)

### 작품 홈 · 경제 데이터
- `.planning/phases/19-studio-workid-ui/19-CONTEXT.md` — 작품 홈 역할(D-02: 홈에는 독자 지표·토큰 잔액을 넣지 않음 → 대시보드 몫)
- `supabase/migrations/0017_author_settlement.sql` — `order_items.author_amount`, 90/10 잠정 상수
- `supabase/migrations/0005_commerce.sql` — `orders`(paid_at·status), `order_items` RLS(구매자 본인만)
- `supabase/migrations/0003_reader.sql` — `chapters.view_count`, `work_bookmarks`(본인 행만 RLS)
- `supabase/migrations/0056_works_serial_status.sql` — 연재 상태

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `lib/reader/reading-metrics.ts`: 세 RPC의 응답 타입·런타임 검증기. 대시보드 호출부가 첫 소비자.
- `components/payment/token-topup-dialog.tsx` + `use-topup-flow`: 토큰 충전 모달(헤더와 같은 것을 재사용).
- `components/payment/header-token-balance.tsx`, `lib/payments/actions.ts`: 지갑 잔액 조회.
- `lib/works/actions.ts` `listWorks(supabase, { ownerId })`: 작품 목록.
- `app/studio/page.tsx`: 기존 작품 목록(유지, 대시보드 링크만 추가).

### Established Patterns
- 스튜디오 레이아웃(`app/studio/layout.tsx`)이 로그인·writer 역할을 확인하고 `SiteHeader`를 그린다 — `/studio/dashboard`는 이 레이아웃 아래에 둔다.
- 집계 RPC는 SECURITY DEFINER + 첫 접근 전 `auth.uid() = works.owner_id` 확인(0054·0055 패턴). 새 작가 전용 RPC도 같은 패턴, 그리고 MCP read-boundary 카탈로그(`tests/mcp/read-boundary.database.test.ts`)와 `oauth_browser_only`/OAuth 가드 규칙에 맞춰야 한다.
- UI 톤: 흰 카드·중립 회색·인디고 포인트 하나(목업).

### Integration Points
- 새 경로 `app/studio/dashboard/page.tsx`.
- 작가 전용 집계 RPC(선호작 수, 이번 달 크레딧) 1개 마이그레이션 — 번호는 plan 시점 최신 확인.
- 링크 경로 상수 모듈(31·32 경로 교체 지점).

</code_context>

<specifics>
## Specific Ideas

- 목업 문구를 그대로 쓴다: `연독률 (다음 화로 이어 읽음)`, `스크롤 끝까지 읽은 독자의 비율이에요.`, `회차를 누르면 \`회차 내 이탈 구간\`에서 그 회차의 스크롤 위치별 이탈을 볼 수 있어요.`, `현금 환전은 현재 범위 밖이에요. 유료 회차 수익은 아래 크레딧으로 쌓여요.` 단 기간 문구만 "전체 기간 기준"(D-02).
- 목업 샘플 수치(달빛 서고 등)는 가짜다.

</specifics>

<deferred>
## Deferred Ideas

- 기간별(7일·30일) 완독 통계 — 요약 테이블·기간 인자 RPC가 필요. 필요해지면 별도 phase.
- 회차 내 이탈 지점을 본문 문단과 연결해 에디터에서 바로 열기.

</deferred>
</content>
