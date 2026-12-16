---
phase: 31-author-economy-settlement
plan: 03
subsystem: economy
tags: [economy, settlement, earnings, csv, privacy, a11y]
requires: [31-01, 31-02]
provides:
  - app/studio/earnings 정산·수익 화면 (배너·KPI·일별 크레딧·회차별 수익·크레딧 내역)
  - app/studio/earnings/credits 50행 커서 JSON 라우트
  - app/studio/earnings/csv 회차별 수익 CSV 라우트
  - lib/economy/earnings.ts loadOwnWorks / resolveWorkFilter / buildChapterRows / buildCreditHistory / pageCreditHistory / chapterCsvCells / fillCreditDays
affects: [31-04, 33-rental]
key-files:
  created:
    - lib/economy/earnings.ts
    - tests/economy/earnings.test.ts
    - app/studio/earnings/page.tsx
    - app/studio/earnings/loading.tsx
    - app/studio/earnings/error.tsx
    - app/studio/earnings/credits/route.ts
    - app/studio/earnings/csv/route.ts
    - components/studio/earnings/earnings-view.tsx
    - components/studio/earnings/earnings-bars.tsx
  modified:
    - lib/studio/dashboard-routes.ts
requirements: [HUB-06]
metrics:
  completed: 2026-12-16
---

# Phase 31 Plan 03: 정산·수익 화면 Summary

작가가 `/studio/earnings`에서 선택 기간·작품의 작가 크레딧, 회차별 소장 집계, 결제한 독자 수, KST 일별 크레딧 묶음을 확인하고 회차별 CSV를 내려받는다. 구매자 신원·주문 ID·개별 결제 시각은 화면·응답·CSV 어디에도 없다.

## 구현

- **earnings.ts (순수 함수 + 작품 로더)**
  - `resolveWorkFilter`: `?work=`가 본인의 살아 있는 작품 UUID일 때만 받는다. 그 외 요청은 페이지에서 `notFound()`, 라우트에서 403으로 처리하고 0065가 한 번 더 42501로 막는다.
  - `buildChapterRows`: 크레딧 내림차순, 같으면 작품 제목(ko)과 회차 번호 순으로 정렬한다. 필터 없는 조회에서는 미귀속 잔차와 음수 `refundCredit`을 별도 행으로 붙여 행 합계가 `totalCredit`과 같다. 작품 필터를 걸면 그 작품의 회차만 보이고 환불 행은 넣지 않는다.
  - `buildCreditHistory`: 행 단위는 KST 일 × 회차 묶음(`{n}화 소장 {k}건`)이고, 필터가 없으면 `환불 차감 (일별 합계)`·`작가 크레딧 · 내역 없음 (일별 합계)` 행을 더한다. 키 `{day}|{rank}|{sub}`가 곧 정렬 순서와 커서다(base64url JSON, 엄격 정규식).
- **page.tsx**
  - 필터가 없으면 `{기간} 작가 크레딧`과 `누적 크레딧`을 `getEconomySummary`(기간 / `all`)에서 읽는다. 대시보드·경제 화면과 같은 값이다.
  - 작품 필터가 있으면 0065의 작품별 `totalCredit`(기간 / 누적)을 쓴다.
  - 소장 결제·결제한 독자 수·회차·일별 값은 0065에서 온다.
  - 빈 상태는 `all`(누적 0) / `period`(누적은 있으나 이 기간 0) 두 가지다.
- **화면**:
  - 배너 비율은 0065 `rateBps`에서 계산한다(하드코딩 없음).
  - `현금 환전`은 `disabled` + `aria-disabled` + `aria-describedby`로 막고 `준비 중` 배지를 붙였다.
  - 대여 KPI는 `0`과 `대여는 준비 중`, 대여가는 `—`, 대여 건수는 0이다.
  - 일별 막대(`earnings-bars.tsx`)는 경제 화면 차트를 import하지 않고 같은 키보드·aria 계약을 따로 구현했다. 음수일은 기준선에 destructive 표시를 한다.
  - `경제 관리 상세 ›` 링크는 `DASHBOARD_ROUTES.economy`와 `hrefWithPeriod`로 만든다.
  - 360~375px에서는 표를 카드 목록으로 바꾼다(가로 스크롤 없음 확인).
  - 원화 표기가 없다.
- **라우트**:
  - credits와 csv 모두 요청마다 작가 여부를 확인하고, 파라미터는 화이트리스트로 받으며, `no-store`를 붙인다.
  - CSV 열은 `작품,회차,소장가,대여가,소장 건수,대여 건수,작가 크레딧`이다. 대여가는 빈 셀이고 환불 행은 `환불 차감,—,—,,0,0,-n`이다.
  - 파일명은 `earnings-{YYYYMMDD}.csv`이고 BOM을 붙인다.
- 대시보드 `earnings` 링크를 켰다(`enabled: true`). 이로써 31-02 경제 화면의 작가 크레딧 KPI가 정산 화면으로 연결된다.

## 편차

1. **타인 작품 `?work=`**: 화면은 404(`notFound()`), 라우트는 403으로 응답한다. PLAN은 "거절"까지만 정했다.
2. **`소장 결제` KPI**: 값은 `n건 · +n`이고 단위 칸은 비웠다. 단위 `토큰`은 보조 문구로 옮겼다. 좁은 KPI 칸에서 줄이 어색하게 바뀌는 것을 막기 위해서다.
3. **`(무료)` 접미**: 판별 기준은 `chapters.price_tier`가 하나도 없는 작품이다(0005 구매 RPC와 같은 기준).

## 검증

- unit: `tests/economy/earnings.test.ts` 14개 포함 `tests/economy`·`dashboard-routes`·`dashboard-economy` 102개 통과. tsc·eslint 통과.
- 일회용 DB 브라우저 스모크(`next dev --webpack`, 시드 작가, 30일):
  - KPI: 작가 크레딧 +846(경제 화면과 같음), 소장 43건 · +873, 환불 차감 −27, 결제한 독자 7명.
  - 회차별 표 합계가 KPI와 같다.
  - 작품 필터(겨울 정원의 편지): +297, 환불 행 없음, CSV도 그 작품 4행만 나온다.
  - 타인 작품은 화면 404, CSV 403이다.
  - 커서가 없으면 400, 허용하지 않은 파라미터가 있으면 400이다.
  - CSV는 `no-store`와 `attachment`로 내려온다.
  - 375px에서 `scrollWidth`가 375다(가로 스크롤 없음).
- 시드 보정: 일회용 DB 시드가 `chapters.price_tier`를 넣지 않아 유료 작품이 `(무료)`로 보였다. 일회용 DB에만 값을 채웠다(코드 변경 없음).

## 남은 이슈

- 없음. 대여 값 채우기는 Phase 33, REFUNDED 귀속은 Phase 34 후속(31-01 참조)이다.
