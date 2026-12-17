---
phase: 31-author-economy-settlement
plan: 02
subsystem: economy
tags: [economy, studio, ledger, cursor-pagination, csv, a11y]
requires: [31-01]
provides:
  - app/studio/economy 작가 경제 관리 상세 화면 (KPI·일별 소모·작품별·모델별·거래 내역)
  - app/studio/economy/transactions 50행 커서 JSON 라우트
  - app/studio/economy/csv 기간/전체 CSV 라우트
  - lib/economy/period.ts (클라이언트 안전 기간 유틸) / period-range.ts (서버 범위)
  - lib/economy/spend-breakdown.ts buildSpendBreakdown / loadSpendBreakdown
  - lib/economy/transactions.ts loadTransactionPage / encodeCursor / decodeCursor / creditBucketItems
  - components/studio/economy-ui.tsx 공용 KPI·세그먼트·카드·CSV 다운로드 (31-03 재사용)
affects: [31-03, 31-04]
key-files:
  created:
    - app/studio/economy/page.tsx
    - app/studio/economy/loading.tsx
    - app/studio/economy/error.tsx
    - app/studio/economy/transactions/route.ts
    - app/studio/economy/csv/route.ts
    - components/studio/economy/economy-view.tsx
    - components/studio/economy/daily-bars.tsx
    - components/studio/economy-ui.tsx
    - components/studio/economy-skeleton.tsx
    - components/studio/economy-page-error.tsx
    - lib/economy/period.ts
    - lib/economy/period-range.ts
    - lib/economy/ledger-context.ts
    - lib/economy/route-auth.ts
    - lib/economy/spend-breakdown.ts
    - lib/economy/transactions-shared.ts
    - lib/economy/transactions.ts
    - tests/economy/spend-breakdown.test.ts
    - tests/economy/transactions.test.ts
  modified:
    - lib/studio/dashboard-routes.ts
requirements: [HUB-04, HUB-05]
metrics:
  completed: 2026-12-16
---

# Phase 31 Plan 02: 경제 관리 상세 화면 Summary

작가가 `/studio/economy`에서 7일·이번 달·30일 동안 토큰을 어디에 얼마나 썼는지(잔액·소모·충전·작가 크레딧·하루 평균), 일별·작품별·모델별 소모와 통합 거래 내역을 보고 CSV로 내려받는다.

## 구현

- **서버 페이지**: `now` 하나로 `getEconomySummary`·`loadSpendBreakdown`·`loadTransactionPage`·`hasAnyLedgerRow`를 병렬 조회한다. RLS 세션 클라이언트만 쓴다. 비로그인 사용자는 `/login`으로 보낸다.
- **소모 분해**: 원장의 `ai_generation`(→ `ai_usage.idempotency_key`로 모델·작품)과 `CONTENT_ORDER`(→ 구매 회차) 음수 행이 기준이다. 작품별·모델별 합계는 KPI 소모와 같다. 맥락을 찾지 못한 행은 `기타(내역 없음)`·`작품 미지정`·`작품 정보 없음`으로 남긴다. BYOK는 `ai_usage`에서 호출 수만 세고 소모 합계에는 넣지 않는다(`차감 없음`).
- **거래 내역**: `CONTENT_SALE` 개별 행은 제외하고 0065 RPC의 KST 일별·회차 버킷, 환불 차감 일별 행, 미귀속 일별 행을 합쳐 보여준다. 커서는 (정규화 µs 시각 desc, 안정 키 desc)이고 base64url JSON을 엄격하게 검증한다. 50행 페이지를 순회할 때 중복이나 누락이 없는지 테스트했다.
- **CSV**: 정산 RPC는 한 번만 부르고 원장을 1000행 단위로 읽는다(최대 10만 행). BOM·CRLF·수식 주입 이스케이프를 적용한다. 파일명은 `economy-{지금기간|전체}-{YYYYMMDD}.csv`이고, ASCII 폴백과 `filename*`을 함께 준다.
- **접근성**: 세그먼트는 radiogroup과 roving tabindex로 만들었다. 막대 그래프는 ←/→/Home/End와 aria-live 상세 줄, sr-only 요약을 지원한다. 범례 칩은 aria-pressed로 켜고 끈다. 더보기를 누르면 새 첫 행으로 포커스를 옮긴다. 모바일에서는 표 대신 카드 목록을 보여준다.
- 대시보드 `economy` 링크를 켰다(`enabled: true`). `earnings`는 31-03에서 켠다.

## 편차

1. **기본 기간 `30d`**: PLAN에는 `this_month`로 되어 있지만, 사용자가 승인한 UI-SPEC의 기본값(`최근 30일`)을 따랐다.
2. **추가 분리 파일**: `server-only` 모듈은 클라이언트 컴포넌트에서 import할 수 없어서 다음과 같이 나눴다.
   - `period.ts`(클라이언트 안전) / `period-range.ts`(서버)
   - `transactions-shared.ts`(타입·필터 상수)
   - `ledger-context.ts`(맥락 조회 공용)
   - `route-auth.ts`(두 라우트 공용 작가 확인)
   - `economy-ui.tsx`(31-03 공용 UI)
   - `economy-skeleton.tsx`·`economy-page-error.tsx`(loading·error)
3. `error.tsx`는 Next 16.2 규약대로 `retry` prop을 쓴다.

## 검증

- unit: `tests/economy/*`, `dashboard-economy`, `dashboard-routes`, `migration-oauth-boundary` 통과. tsc·eslint 통과.
- 일회용 DB 브라우저 스모크(`next dev --webpack`, 시드 작가 계정, 30일):
  - KPI 표시: 잔액 1,860, 소모 −477, 충전 +1,500, 작가 크레딧 +846, 하루 평균 16
  - 작품별·모델별 합계 −477이 KPI와 같다. BYOK 7건은 `차감 없음`으로 나온다.
  - 더보기 후 95행이 되고 CSV 데이터 행 수(95)와 같다.
  - `credit` 필터에서는 버킷 행만 보인다.
  - 커서가 없거나 잘못되면 400을 돌려준다.
  - 콘솔 오류는 없다.

## 남은 이슈

- 없음. REFUNDED 주문의 크레딧 귀속 문제는 31-01 SUMMARY에 적은 대로 Phase 34 후속이다.
