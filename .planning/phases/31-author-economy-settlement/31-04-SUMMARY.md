---
phase: 31-author-economy-settlement
plan: 04
subsystem: economy
tags: [navigation, account-menu, a11y, verification]
requires: [31-02, 31-03]
provides:
  - components/layout/account-panel.tsx EconomyMenuItems (작가 전용 `경제 관리` · `정산·수익`)
affects: [32-settings-hub]
key-files:
  created:
    - tests/studio/account-economy-menu.test.ts
  modified:
    - components/layout/account-panel.tsx
    - tests/studio/dashboard-entry.test.ts
    - components/studio/economy-ui.tsx
    - components/studio/earnings/earnings-view.tsx
    - components/studio/economy/economy-view.tsx
requirements: [HUB-04, HUB-05, HUB-06]
metrics:
  completed: 2026-12-16
---

# Phase 31 Plan 04: 진입점 · 최종 검증 Summary

프로필 메뉴에 작가 전용 `경제 관리`·`정산·수익` 항목을 넣었고, 두 화면을 일회용 DB 데이터로 브라우저에서 끝까지 점검했다.

## 구현

- `EconomyMenuItems`: `대시보드` 항목 아래에 들어간다.
  - href는 `DASHBOARD_ROUTES`에서 가져오며 경로 문자열이 없다. 비활성 항목은 렌더하지 않는다.
  - 높이는 44px이고, `usePathname`으로 현재 화면에 `aria-current="page"`를 붙인다. 독자에게는 렌더하지 않는다.
- 테스트(`account-economy-menu.test.ts`):
  - 작가에게 2개, 독자에게 0개 렌더
  - aria-current, 배치 순서, 경로 리터럴 없음
  - 두 화면 상호 링크의 `hrefWithPeriod` 사용
- Phase 30 테스트 `dashboard-entry.test.ts`는 이름만 "31/32 경로를 하드코딩하지 않는다"로 바꿨다. 검사 내용은 그대로다.

## 브라우저 점검 (사람 확인 checkpoint — 사용자 요청으로 Claude가 브라우저에서 직접 수행)

일회용 DB(`next dev --webpack`, 포트 3101)와 시드 계정 3개(작가, 판매 없는 작가, 독자)를 썼다.

| 항목 | 결과 |
|---|---|
| 기간 7일·이번 달·30일 전환 (두 화면) | 통과. URL `?period=`, 세그먼트, aria-live 문구, 막대 수(이번 달 16일) |
| 거래 필터 전체·소모·충전·작가 크레딧 | 통과. 소모는 음수만, 충전은 토큰 충전만, 크레딧은 버킷·환불 행만. 이번 달 크레딧 행 합 522 = KPI |
| 경제 `작가 크레딧` = 정산(필터 없음) `기간 크레딧` | 통과. 7일 189, 이번 달 522, 30일 846 |
| 정산 9개 조합(기간 3 × 전체/작품 2) | 통과. KPI = 회차 표 합계 = 크레딧 내역 합계. 작품별 297 + 576 − 환불 27 = 846 |
| 작품 select | 통과. `(무료)` 접미, 무료 작품을 고르면 빈 상태 `아직 쌓인 크레딧이 없어요` |
| 막대 키보드 | 통과. 클릭 후 ←×3, Home, End로 포커스·상세 줄 이동, tabbable 1개. 범례 토글 aria-pressed, 모두 끄면 안내 문구 |
| 더보기 | 통과. 경제 50 → 95행, 역순 유지, 새 첫 행으로 포커스. 정산 credits 라우트는 커서 이후 행만, 작품 필터에서 환불 없음 |
| 더보기 실패 → 복구 | 통과. 503 응답이면 인라인 경고와 `다시 시도`, 다시 누르면 95행 |
| 카드·페이지 오류 → 복구 | 통과. 확인하는 동안에만 page.tsx에 실패 스위치를 넣었다가 되돌림. 분석 카드만 오류이고 나머지는 유지. `error.tsx`에 오류 상세가 없고, `다시 시도`로 화면 복구 |
| 빈 상태 | 통과. 신규 작가는 경제 `아직 거래가 없어요`, 정산 `아직 쌓인 크레딧이 없어요`. 7일 + 충전은 `이 기간에는 거래가 없어요` → `30일로 보기` |
| CSV 4종 | 통과. 메뉴 클릭으로 내려받기, BOM, 한글 파일명(`economy-지금기간/전체-YYYYMMDD`, `earnings-YYYYMMDD`), KST 시각 = 화면. 실패하면 토스트를 띄우고 버튼이 다시 켜짐 |
| 상호 이동·메뉴 | 통과. 기간이 유지됨(7d → 7d). 프로필 메뉴와 대시보드의 `상세 보기`·`정산·수익 내역 보기`로 진입. 독자 메뉴에는 항목이 없고 CSV는 403 |
| 360px · 200%(640px) · 768 · 1024 | 통과(수정 후). 가로 스크롤 없음 |
| 개인정보·원화 | 통과. 페이지 HTML/RSC·credits·CSV에 구매자 ID·이메일·ISO 시각이 없음. 원화 표기 없음(작품명 `정원`은 오탐) |

### 점검에서 찾아 고친 것 (`4e7c428`)

1. 768px 정산 헤더에서 컨트롤이 기간 세그먼트를 눌러 `이번 달`이 `30일` 버튼에 가려졌다. 세그먼트에 `shrink-0`을 주고 정산 헤더는 `lg`부터 한 줄로 바꿨다.
2. 빵부스러기 링크가 모바일에서 20px이었다. 44px로 올렸다.
3. KPI 0이 `+0`으로 보였다. `0`으로 바꿨다(경제 충전·작가 크레딧, 정산 KPI 3개).

## 편차

- 31-04 Task 3(ROADMAP 동기화)은 하위 세션 규칙에 따라 총괄 세션에 넘긴다. 이 세션에서는 ROADMAP·STATE·REQUIREMENTS·SSOT·그래프를 수정하지 않았다.

## 남은 이슈 (후속)

- **프로필 메뉴 팝오버가 항목을 눌러 이동한 뒤에도 열려 있다.** 기존 `작품 관리하기`·`대시보드`도 같다(Phase 31 이전 동작). 헤더 레이아웃이 유지돼서 생기며, 별도 UI 수정 대상이다.
- 정산 더보기 버튼은 시드 데이터가 50묶음 미만이라 화면에서 뜨지 않았다. 라우트 커서와 단위 테스트(123행 3페이지)로 확인했다.
- REFUNDED 주문 귀속은 Phase 34, 대여 값은 Phase 33(31-01·31-03 참조)이다.
