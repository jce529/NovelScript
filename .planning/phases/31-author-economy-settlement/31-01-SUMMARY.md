---
phase: 31-author-economy-settlement
plan: 01
subsystem: economy
tags: [economy, settlement, ledger, security-definer, rls, csv, mcp-boundary]
requires: [30-02]
provides:
  - supabase/migrations/0065_author_settlement_read.sql author_settlement_breakdown(timestamptz, timestamptz, uuid)
  - lib/economy/summary.ts spendThisPeriod / topUpThisPeriod / SPEND_REFERENCE_TYPES / CONTENT_ORDER_REFERENCE_TYPE
  - lib/economy/settlement.ts getSettlementBreakdown / parseSettlementBreakdown / rateSplit / cumulativeSettlementRange
  - lib/economy/csv.ts toCsv / escapeCsvCell / ECONOMY_CSV_HEADER / EARNINGS_CSV_HEADER / csvResponseHeaders / formatKstDateTime / kstFileDate
affects: [31-02, 31-03, 32-settings-hub]
tech-stack:
  added: []
  patterns: [ledger-driven definer RPC, jsonb aggregate DTO, BigInt sum, per-field null, half-open KST ranges]
key-files:
  created:
    - supabase/migrations/0065_author_settlement_read.sql
    - lib/economy/settlement.ts
    - lib/economy/csv.ts
    - tests/economy/settlement.database.test.ts
    - tests/economy/settlement.test.ts
    - tests/economy/csv.test.ts
  modified:
    - lib/economy/summary.ts
    - tests/economy/summary.test.ts
    - tests/mcp/read-boundary.database.test.ts
    - tests/studio/dashboard-economy.test.ts
requirements: [HUB-04, HUB-05, HUB-06]
metrics:
  completed: 2026-12-16
---

# Phase 31 Plan 01: 정산 RPC · 경제 요약 확장 · CSV Summary

작가 본인 CONTENT_SALE 원장에서 출발해 회차·KST 일자로 나누는 0065 definer RPC, Phase 30 `getEconomySummary`의 소모·충전 필드, 두 화면이 함께 쓰는 안전한 CSV 직렬화를 만들었다.

## 0065 `author_settlement_breakdown(p_start_at, p_end_at, p_work_id default null)`

- `security definer`, `set search_path = ''`, 첫 실행문 `perform public.mcp_reject_oauth_caller();`. `public/anon/authenticated/service_role` 회수 후 `authenticated`만 EXECUTE.
- 거절(데이터 없음): `auth.uid()` 없음·타인/없는/삭제 작품 → `42501 forbidden`, null·역전 범위 → `22023 invalid_range`.
- 집계 원천: `ledger_entries`(`wallet_id = auth.uid()`, `CONTENT_SALE`, `[p_start_at, p_end_at)`, `delta <> 0`).
  - 양수 행 → `orders`(`status = 'PAID'`) + `order_items`(`author_id = auth.uid()`, `author_amount not null`)로 회차·KST 일자 분해.
  - 원장 delta와 귀속 항목 합의 차이, UUID가 아닌 reference·이어지는 주문 없는 행 → 미귀속(`unattributedDays`, 정상 0).
  - 음수 행 → `환불 차감` 일자 그룹(`refundDays`, 회차 없음).
  - 작품 필터는 귀속 양수 행만, 미귀속·환불 차감은 필터 없는 조회에만.
- 반환 jsonb: `rateBps, totalCredit, permanentCount, permanentCredit, refundCredit, unattributedCredit, distinctBuyers, days, chapters, dayChapters, unattributedDays, refundDays`. 구매자·주문 ID, 개별 시각, 원화 없음(일자 키는 `YYYY-MM-DD`만).
- 항등식: `sum(days) = totalCredit`, `sum(chapters) + unattributed + refund = totalCredit`, 필터 없음이면 `totalCredit = 원장 sum(delta)`.

## summary.ts 확장 (Phase 30 계약 유지)

- `EconomySummary`에 `spendThisPeriod`(음수 `ai_generation`·`CONTENT_ORDER`의 `-delta` 합), `topUpThisPeriod`(양수 `toss_topup` 합) 추가. 필드별 독립 null, BigInt, 명시적 1000행 페이지네이션.
- 누적 크레딧(31 정산·32 지갑) = `getEconomySummary(supabase, { userId, period: 'all', now }).authorCreditThisPeriod`.
- `SPEND_REFERENCE_TYPES`(소모 종류 한 곳, 이미지 생성 없음), `CONTENT_ORDER_REFERENCE_TYPE` export.

## settlement.ts / csv.ts

- `getSettlementBreakdown`: 세션 클라이언트로 RPC 호출, 응답 모양·항등식 검증. 실패는 `{ ok: false, reason: 'forbidden' | 'error' }`(0으로 숨기지 않음).
- `rateSplit(rateBps)`: 배너 `작가 n% · 플랫폼 m%`를 DB 값에서 계산.
- csv.ts: BOM, CRLF, RFC 인용, `= + - @ tab CR` 시작 문자열 `'` 접두, 탭 포함 셀 인용, 숫자는 부호 유지, KST `YYYY-MM-DD HH:mm`, 파일명 날짜, `no-store` attachment 헤더.

## Verification

- 단위: `tests/economy/{summary,settlement,csv}.test.ts`, `tests/mcp/migration-oauth-boundary.test.ts`, `tests/studio/dashboard-economy.test.ts` 통과. `npx tsc --noEmit` 통과.
- 일회용 DB(ref 검사 통과, 공유 `ymudwg` 아님)에 0065만 적용:
  - `tests/economy/settlement.database.test.ts` 12/12 — 필터 없는 합계 = 원장 직접 SQL = `getEconomySummary`(this_month·all), 음수 환불 픽스처 차감, KST 23:59:59/00:00 경계, 작품 필터 합계, 타 작가 격리, ID·시각 미노출, OAuth·익명·uid 없음·범위 오류 거절, 권한·secdef.
  - `tests/mcp/read-boundary.database.test.ts` 20/20 — 카탈로그 `author_settlement_breakdown(timestamp with time zone,timestamp with time zone,uuid): 'block'`.
- 공유 DB 미적용.

## 검증자 (Gemini 4 Neon high, agy `--mode plan`)

BLOCKER 0, WARNING 4, INFO 1. 반영: 기간 상한을 `[start, end)`로 통일, 월초 정각 빈 구간, CSV 탭 인용, 0원 미귀속 행(`having`). 미반영 1건은 아래 이슈.

## Deviations from Plan

1. **[계약 정밀화] 기간 상한 `lte` → `lt`** — Phase 30 `getEconomySummary`가 `[start, now]`였고 0065는 계획대로 `[start, end)`라, `created_at = now`인 행에서 두 값이 어긋날 수 있었다(검증자 지적). 계획 문구("KST 반열린 `[start, end)`")에 맞춰 summary도 `.lt`로 바꿨다. 실질 차이는 정확히 `now`에 찍힌 행뿐이다. 30 테스트 기대값을 같이 고쳤다.
2. **[추가] `unattributedDays`** — 31-02 거래 표의 "일별 미귀속 행"에 필요해 DTO에 넣었다.
3. **[추가] `set search_path = ''`** — 계획은 `= public`이었으나 0064와 같은 빈 경로 + 전부 스키마 한정 이름으로 더 좁혔다.
4. **[추가] `tests/economy/settlement.test.ts`** — 응답 검증·빈 구간 처리 단위 테스트(계획 파일 목록 밖).
5. **[테스트 보조] `tests/studio/dashboard-economy.test.ts`** — 반환 타입에 필드가 늘어 30 테스트의 목 summary에 두 필드를 채웠다.

## 남은 이슈

- **환불된 주문(`orders.status = 'REFUNDED'`)의 귀속**: D-13대로 `PAID`만 귀속하므로, Phase 34가 주문 상태를 `REFUNDED`로 바꾸면 원래 판매(+) 원장 행이 회차 대신 미귀속으로 가고, 작품 필터 조회에서는 빠진다. 합계는 맞다. Phase 34에서 `status in ('PAID','REFUNDED')`로 넓힐지 결정 필요(검증자 WARNING 2).
- worktree에는 `node_modules`가 없어 메인 저장소로 junction을 만들었다(gitignore 대상, 커밋 없음). `.env.disposable`도 메인 저장소 경로로 읽었다.
