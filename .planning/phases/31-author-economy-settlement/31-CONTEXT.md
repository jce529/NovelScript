# Phase 31: 작가 경제 관리 · 정산 화면 - Context

**Gathered:** 2026-12-15
**Status:** Ready for UI-SPEC → planning
**Requirements:** HUB-04, HUB-05, HUB-06

<domain>
## Phase Boundary

작가가 두 화면에서 자기 토큰 흐름을 본다.

1. **경제 관리 상세** `/studio/economy` (보드 27, HUB-04·05) — 기간(7일·이번 달·30일)별 KPI 5개(잔액·소모·충전·작가 크레딧·하루 평균), 일별 누적 막대, 작품별 소모, 모델별 소모(내 키 모델은 호출 수만 `차감 없음`), 거래 내역 표(전체·소모·충전·작가 크레딧 필터)와 CSV.
2. **정산·수익** `/studio/earnings` (보드 28, HUB-06) — 기간·작품 필터, KPI 5개(기간 크레딧·소장·대여·누적·결제 독자 수), 일별 크레딧 막대, 회차별 표, 날짜·회차별 크레딧 내역, 90/10 잠정 배너, 현금 환전 비활성, CSV.

모두 **읽기 전용**이다. 정산 규칙(90/10, 반올림)·환불·대여·현금 환전·결제 내역(현금)은 만들지 않는다.

</domain>

<decisions>
## Implementation Decisions

### 화면 경계 · 진입 경로
- **D-01:** Phase 6 재개분의 "정산 화면"은 이 phase(HUB-06)가 가져간다. Phase 6 재개분에는 정산 DB 검증(독립 세션 동시성·브라우저 E2E)만 남는다. 대여·정주행·소장함은 이미 Phase 33·22 소관이다. → 총괄이 ROADMAP Phase 6 재개 문구를 갱신할 것.
- **D-02:** 주소는 `/studio/economy`(경제 관리 상세)와 `/studio/earnings`(정산·수익). 빵부스러기는 목업대로 `내 스튜디오 / 대시보드 / …`이며, 대시보드 링크는 Phase 30의 `/studio/dashboard`를 가리킨다(2026-12-15 30 목업 기준으로 정정, 처음엔 `/studio`). Phase 32 설정 허브 지갑 주소는 `/settings/wallet`.
- **D-03:** 진입점은 이 phase가 직접 만든다: 프로필 메뉴(`components/layout/account-panel.tsx`, 작가일 때만)에 `경제 관리`·`정산·수익` 두 항목을 추가하고, 두 화면은 서로 링크한다(경제 관리 KPI `작가 크레딧` → 정산, 정산 → 경제 관리). Phase 30 대시보드의 경제 관리 카드 `상세 보기 ›`와 이번 달 크레딧 카드, Phase 32 설정 허브 지갑의 소모 상세·정산 링크는 각 phase가 이 주소로 건다. Phase 30이 늦어도 두 화면에 도달할 수 있어야 한다.
- **D-04:** 대시보드(Phase 30, HUB-03)의 요약 숫자(토큰 잔액·이번 달 소모·이번 달 작가 크레딧)는 **이 phase가 소유하는 서버 집계 모듈**(가칭 `lib/economy/summary.ts`)을 30이 재사용한다. 30이 먼저 구현되면 30이 같은 경로·같은 반환 형태로 먼저 만들고 31이 확장한다. 두 화면의 같은 숫자는 항상 같은 함수에서 나온다. (형제 세션 노트: `side-session-notes/…/phase31-economy-boundary-2026-12-15.md`)

### 데이터 없는 항목
- **D-05:** 일별 누적 막대·범례는 **AI 코워커 대화(`ai_generation` 차감)·회차 구매(`CONTENT_ORDER`) 2종**만 보인다. 목업의 `AI 이미지 생성`은 기능이 없어 숨긴다. 소모 종류 목록은 한 곳(상수)에 두어 이미지 생성이 생기면 한 줄로 추가한다.
- **D-06:** 대여는 Phase 33 전까지 **0으로 표시하고 `준비 중`을 붙인다** — 대여 KPI는 `0` + 보조 문구 `대여는 준비 중`, 회차별 표의 대여가 열은 `—`, 대여 건수 열은 `0`. 열을 숨기지 않는다(요구사항 문구 유지, Phase 33이 값만 채운다).
- **D-07:** 환불 로직은 없다. 화면은 **작가 크레딧 원장에 음수 행(`CONTENT_SALE`, delta < 0)이 있으면 `환불 차감`으로 그리도록만** 준비한다. 환불 처리 자체는 Phase 34(환불)·35(정산 보류) 소관.
- **D-08:** 원장의 AI 차감 중 `ai_usage` 행과 이어지지 않는 것(0018 이전 차감, 기록 누락)은 작품별·모델별 분석에서 **`기타(내역 없음)` 한 줄**로 묶는다. 작품별·모델별 합계는 KPI `소모`와 정확히 같아야 한다. 작품 없이 쓴 AI(작품 참조 null)도 작품별에서는 `작품 미지정`으로 따로 보인다(Claude 재량으로 `기타`와 합칠 수 있음).

### 정산 화면 세부
- **D-09:** `결제 독자 수` = 선택 기간·작품 필터 안에서 한 번 이상 산 **서로 다른 구매자 수**.
- **D-10:** 크레딧 내역 목록은 **날짜(KST)·회차별로 묶어 건수**로 보인다(예: `12/14 · 3화 소장 4건 +108`). 구매자 신원·개별 구매 시각은 어디에도 내보내지 않는다(화면·CSV·RPC 응답 모두).
- **D-11:** 크레딧은 **토큰으로만** 표시한다. 원화 환산은 보이지 않는다(충전 10원·차감 환산 7원 두 값이 있어 정산 약속처럼 오해될 수 있음).
- **D-12:** 정산 도입(0017) 전 판매처럼 `order_items.author_amount`가 비어 있는 판매는 크레딧·건수 집계에서 뺀다. 화면 아래에 `정산 도입 전 판매는 크레딧에 포함되지 않아요` 계열 안내 한 줄(정확한 문구는 UI-SPEC). 소급 정산 없음(Phase 6 기존 결정).
- **D-13:** 회차별·일별 정산 데이터는 `order_items`의 정산 스냅샷(`author_id`·`author_amount`·`author_rate_bps`)이 원천이다. 작가는 RLS상 남의 주문을 못 읽으므로 **새 마이그레이션의 SECURITY DEFINER 읽기 RPC**가 필요하다: 호출자 = `auth.uid()` 본인 작가분만, 첫 문장 `mcp_reject_oauth_caller` 가드(`tests/mcp/migration-oauth-boundary.test.ts` 규칙), 구매자 식별자 미반환, `orders.status = 'PAID'`만. 번호는 plan 시 master의 다음 번호(현재 0063)로 정하되 30·32와 겹치면 병합 순서대로 재배정. 공유 DB 적용은 이 phase 범위 밖(일회용 DB만).
- **D-14:** 90/10 표기는 하드코딩하지 않는다 — 배너의 비율은 `settlement_author_rate_bps()`(또는 그 값을 읽는 서버 함수)에서 가져와 `작가 90% · 플랫폼 10%는 잠정 비율이에요`로 보인다. 현금 환전 버튼은 비활성 `준비 중`.

### 거래 내역 · CSV
- **D-15:** 거래 내역 표는 **위의 기간 선택을 그대로 따르고 50개씩 `더보기`**. 필터 4종: 전체·소모(`ai_generation`·`CONTENT_ORDER` 음수)·충전(`toss_topup`)·작가 크레딧(`CONTENT_SALE`). 열: 일시·내역·작품·모델·증감·잔액(`balance_after`). 그 밖의 reference_type(관리자 조정 등)은 `전체`에만 `기타`로 나온다.
- **D-16:** CSV 범위는 내려받을 때 **`지금 기간` / `전체 내역`** 중 선택하고, 현재 필터를 적용한다. 30일보다 오래된 내역은 CSV로 본다(백로그 결정 유지).
- **D-17:** 정산 화면에도 CSV를 둔다 — **회차별 표**(작품·회차·소장가·대여가·소장 건수·대여 건수·작가 크레딧)를 선택 기간·작품 필터 기준으로 내려받는다.
- **D-18:** CSV 형식: **UTF-8 BOM, 한국어 열 이름, KST 시각(`YYYY-MM-DD HH:mm`)**. 경제 관리 열: 일시·종류·내역·작품·모델·증감·잔액. 서버(route handler 또는 server action)에서 본인 데이터만 생성하고, 수식 주입 방지(`=`,`+`,`-`,`@` 시작 셀 이스케이프)를 한다.

### 공통
- **D-19:** 기간 경계는 KST다 — `이번 달` = KST 1일 00시(Phase 11 D-10), `7일`·`30일` = 오늘(KST) 포함 최근 7·30일, 일별 막대도 KST 날짜.
- **D-20:** 두 화면 모두 작가 본인 데이터만, 사용자 세션 클라이언트(RLS)로 읽는다. 관리자 클라이언트로 남의 데이터를 읽는 경로를 만들지 않는다(D-13 RPC도 본인 한정).

### Claude's Discretion
- 집계 쿼리 형태(원장 + `ai_usage` 조인을 앱에서 할지 RPC로 할지), 캐싱, 막대 그래프 구현(차트 라이브러리 없음 → CSS 막대 권장, Phase 30과 같은 컴포넌트를 쓰면 좋음), 막대 누름 상세의 표현, 모바일 배치, 빈 상태·오류 문구 세부는 UI-SPEC과 plan에서 정한다.
- `작품 미지정`을 `기타(내역 없음)`과 합칠지.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### 요구사항 · 로드맵
- `.planning/REQUIREMENTS.md` — HUB-03(30의 요약, D-04), HUB-04·05·06, PAY-02
- `.planning/ROADMAP.md` §Phase 31, §Phase 30, §Phase 32, §Phase 6(재개 표시), §Phase 33(대여), §Phase 34(결제 내역·환불)

### 화면 설계
- `.planning/design/UI-DESIGN-BACKLOG.md` — 경제 관리 상세(27번)·작가 정산·수익(28번)·작가·관리자 빈 상태(30번)·통합 설정 허브(29번) 행
- `.planning/design/mockups/project/Economy.dc.html` — 보드 27
- `.planning/design/mockups/project/Earnings.dc.html` — 보드 28
- `.planning/design/mockups/project/Dashboard.dc.html` — 보드 26(진입 카드)
- `.planning/design/mockups/project/StudioEmptyStates.dc.html` — 보드 30(정산 없음·거래 없음)

### 정산 · 지갑 · AI 사용 기록
- `.planning/phases/06-paid-chapter-unlock/06-CONTEXT.md` — D-10 90/10 잠정
- `supabase/migrations/0001_init.sql` — `wallets`, `ledger_entries`(delta·balance_after·reference_type), `apply_wallet_delta`
- `supabase/migrations/0005_commerce.sql` — `orders`·`order_items`·`entitlements`, RLS(`order_items_read_own`)
- `supabase/migrations/0017_author_settlement.sql` — `settlement_author_rate_bps()`, `order_items` 정산 스냅샷, `CONTENT_SALE` 원장(주문 단위 합계)
- `supabase/migrations/0018_ai_usage.sql`, `0030_ai_usage_service_settlement.sql` — `ai_usage`(모델·key_source·work_id), `ai_generation` 원장과 idempotency_key로 연결
- `.planning/phases/11-byok-ux/11-CONTEXT.md` — D-09(BYOK 금액 미표시), D-10(KST 월 경계), D-11(ai_usage는 정산 무관)
- `lib/ai/cost.ts` — `KRW_PER_WALLET_TOKEN=7`(차감 환산, 화면 미노출 D-11)
- `lib/payments/tiers.ts` — `TOPUP_REFERENCE_TYPE='toss_topup'`
- `lib/ai/paid-generation.ts` — `AI_GENERATION_REFERENCE_TYPE`
- `lib/ai/usage.ts` — `kstMonthUtcRange`, `loadMonthlyByokUsage`(모델별 집계 선례)
- `lib/ai/wallet-status.ts` — RLS 클라이언트로 원장 읽는 선례, bigint 파싱

### MCP 경계(새 RPC)
- `tests/mcp/migration-oauth-boundary.test.ts` — 0040 이후 definer RPC 첫 문장 가드·테이블 정책 정적 검사
- `tests/mcp/read-boundary.database.test.ts` — 카탈로그에 새 RPC 등록

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `getAiWalletStatus`(`lib/ai/wallet-status.ts`): 잔액·원장 읽기와 bigint 안전 파싱 → 집계 모듈의 토대.
- `kstMonthUtcRange`(`lib/ai/usage.ts`): KST 월 경계. 7·30일 범위 헬퍼는 같은 파일 방식으로 추가.
- `loadMonthlyByokUsage`: 제공자·모델별 호출·토큰 집계 패턴(모델별 소모의 BYOK 줄).
- `components/ui/*`(tabs·select·badge·button·dropdown-menu·sheet): 기간 세그먼트·필터·CSV 선택 메뉴.
- `components/layout/account-panel.tsx`: 프로필 메뉴(작가 분기 `isWriter`) — D-03 진입 항목 추가 위치.

### Established Patterns
- 원장 reference_type: `toss_topup`(충전, +), `ai_generation`(AI, −), `CONTENT_ORDER`(회차 구매, −), `CONTENT_SALE`(작가 크레딧, +, 주문 단위·작가별 합계, reference_id = order id).
- `ai_usage`는 "정산 무관 텔레메트리" — 금액 합계의 원천은 항상 원장, `ai_usage`는 모델·작품 귀속에만 쓴다(D-08 `기타` 줄이 그 차이를 흡수).
- BYOK 호출은 원장 행이 없다(Phase 11 D-07) → 모델별 BYOK 줄은 `ai_usage`(key_source='byok') 호출 수만.
- 새 SECURITY DEFINER 함수는 `mcp_reject_oauth_caller` 가드 필수.
- 차트 라이브러리 없음.

### Integration Points
- `/studio` 레이아웃(`app/studio/layout.tsx`) 아래 새 라우트 2개.
- Phase 30 대시보드 카드, Phase 32 설정 허브 지갑 → D-02 주소로 링크.

</code_context>

<specifics>
## Specific Ideas

- 목업 27·28의 배치·문구를 기준으로 하되 D-05(이미지 생성 숨김)·D-06(대여 준비 중)·D-11(원화 미표시)만큼 목업과 달라진다.
- 수치 샘플은 가짜이며 실제 화면은 실데이터다.

</specifics>

<deferred>
## Deferred Ideas

- AI 이미지 생성 소모 종류 — 이미지 생성 기능이 생기는 phase에서 D-05 목록에 추가.
- 대여 값 채우기 — Phase 33(RENT-*).
- 환불 처리·작가 크레딧 환수·정산 보류 — Phase 34·35.
- 현금 환전(Cash-out) — 범위 밖(정책 미정).
- 영수증·현금 결제 내역 — Phase 34(설정 허브 결제 내역 링크).
- 대여 크레딧 소수 처리 규칙(백로그 미정) — Phase 33.

</deferred>

---

*Phase: 31-author-economy-settlement*
*Context gathered: 2026-12-15*
