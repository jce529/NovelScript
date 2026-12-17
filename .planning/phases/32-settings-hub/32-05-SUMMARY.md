---
phase: 32-settings-hub
plan: "05"
subsystem: settings
tags: [wallet, settings, economy, payments]
requires: [32-02, 30-economy-summary, 31-dashboard-routes]
provides: ["/settings/wallet 지갑 요약·최근 결제 3건"]
affects: [app/settings/wallet/page.tsx]
key-files:
  created:
    - app/settings/wallet/page.tsx
    - components/settings/wallet-summary.tsx
    - components/settings/wallet-topup-button.tsx
    - tests/settings/wallet.test.ts
requirements-completed: [HUB-07]
---

# Phase 32 Plan 05: 지갑 화면 Summary

설정 허브 `/settings/wallet`에 잔액·누적 작가 크레딧(작가만)·이번 달 소모와 최근 결제 3건을 표시하고, 31 상세·정산 링크는 `dashboard-routes`가 enabled일 때만 DOM에 둔다.

## 구현

- `page.tsx`: `getSettingsViewer()` 세션으로 `getEconomySummary`를 `this_month`(잔액·`spendThisPeriod`)와 `all`(작가만, `authorCreditThisPeriod`)로 호출. 호출 실패·필드 null은 0으로 바꾸지 않고 필드별 오류(`불러오지 못했어요.`, role=alert)로 표시.
- `wallet-summary.tsx`: 독자 2칸/작가 3칸 `dl`, `토큰 소모 상세`·`정산·수익`은 `resolveDashboardLink`가 link일 때만 렌더(disabled면 span·`준비 중` 포함 아무것도 없음). 최근 결제 목록·빈 상태·로드 오류 `다시 시도`, `구독 · 결제 내역 보기`는 실제 `disabled` + `준비 중`(Phase 34).
- `wallet-topup-button.tsx`(계획 외 추가 파일): 루트 레이아웃의 `TokenTopupProvider`의 `openTopup`을 여는 클라이언트 버튼. 기존 충전 다이얼로그를 재사용한다.
- 테스트 10건 통과(역할별 수치, 필드별 null, 31 링크 enabled/disabled 양쪽, 빈 상태, 3건 제한, 상태 배지, 34 버튼, KST 날짜).

## 편차 / 결정

1. **[Rule 3] 충전 소스값**: `TopupSource`가 `'header'|'viewer'|'work-detail'|'binge'`뿐이라(수정 금지 파일) `source: 'header'`에 `returnPath: '/settings/wallet'`을 넘긴다. 전용 `settings` 소스는 후속 정리 후보.
2. **결제 목록 쿼리**: `payment_orders`에 `created_at`·결제수단 컬럼이 없다. 날짜가 있는 행(`credited_at`=완료, `failed_at`=실패)만 두 쿼리로 읽어 병합 후 3건. `취소됨` 상태는 데이터로 식별할 수 없어 표시하지 않는다. 결제수단은 단일 PG라 `토스페이먼츠`로 고정 표기.
3. **`다시 시도`**: 서버 컴포넌트라 같은 경로로 가는 링크(전체 새로고침)로 구현. 로딩 skeleton은 서버 렌더라 별도 loading UI를 만들지 않았다(허용 파일 밖).
4. 날짜는 서버 렌더 일관성을 위해 Asia/Seoul 기준 `MM/DD HH:mm`.

## 검증

- vitest `tests/settings/wallet.test.ts` 10 passed, `npx tsc --noEmit` 오류 없음, eslint 오류 없음.
- 중단 조건(summary.ts 필드·dashboard-routes 부재) 해당 없음: `spendThisPeriod`, `'all'` 기간, `economy`/`earnings`(enabled) 모두 확인.

## Self-Check: PASSED
