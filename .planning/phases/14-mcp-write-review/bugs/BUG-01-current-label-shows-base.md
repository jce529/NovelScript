---
id: BUG-01
title: 초안 상세 `지금 본문` 라벨이 처리된 화면·적용 불가 덩어리에서 제안 당시 원문을 가리킴
status: open
severity: low
found: 2026-11-13
found_during: 14-09 Task 2 수동 인수(일회용 DB + 실제 Claude 커넥터), 관찰 1
origin_phase: 14 (14-06 리뷰 상세 UI, `getProposalDetail`·`withCurrentText`)
files:
  - components/proposals/proposal-detail.tsx
  - lib/proposals/queries.ts
---

# BUG-01: 초안 상세 `지금 본문` 라벨이 제안 당시 원문을 가리킴

## 증상
회차 초안 상세의 비교 칸 라벨이 항상 `지금 본문`(설정집은 `지금 내용`)이다. 반영한 뒤 완료 화면, 이미 처리된(반영·거절·만료) 제안을 다시 열었을 때, 원본이 바뀌어 `적용할 수 없음`이 된 덩어리에서도 실제로는 제안 당시 원문 문단이 보인다.

## 재현
1. `save_draft`로 초안 제안 → 상세에서 덩어리 반영 → 완료 화면의 `지금 본문` 칸이 반영 전 문단.
2. 처리된 제안을 큐 `처리됨` 탭에서 다시 열기 → 같은 현상.
3. 같은 회차 초안 2건 중 하나를 반영 → 다른 하나의 `적용할 수 없음` 덩어리 칸이 제안 당시 문단.

## 기대 / 실제
- 기대: 라벨이 보여주는 내용과 맞는다.
- 실제: 라벨은 "지금", 내용은 제안 당시 원문.

## 원인
- `lib/proposals/queries.ts` `getProposalDetail`: 대기가 아닌 화면은 `computeHunks(base, content, base)`로 제안 자체의 비교를 그린다(의도된 읽기 전용 보기). `withCurrentText`는 anchor가 없는(적용 불가) 덩어리에 `h.before`(제안 당시 원문)를 넣는다.
- 반영 직후 화면은 클라이언트가 제출 당시 상세를 그대로 고정한다(`acceptedOutcome`).
- `components/proposals/proposal-detail.tsx:131`의 라벨은 이 구분 없이 고정 문자열.

## 수정 방향 (사용자 확정 2026-12-13: 상태별 라벨)
데이터 로직은 바꾸지 않고 라벨만 상태에 맞춘다.
- 대기 중이고 적용 가능한 덩어리: `지금 본문` / `지금 내용` (그대로).
- 처리된 화면(반영·거절·만료·되돌림, 반영 직후 완료 화면 포함)과 대기 중 `적용할 수 없음` 덩어리: `제안 당시 본문` / `제안 당시 내용`.
- 라벨 결정은 순수 함수로 빼서 단위 테스트한다.

## 적용 내용 (2026-12-13, bug-execute)
- `components/proposals/review-model.ts`에 `chunkLabels(isChapter, pending, applicable)`를 추가했다. 대기 중이면서 적용 가능한 덩어리만 `지금 본문`/`지금 내용`이고, 나머지는 `제안 당시 본문`/`제안 당시 내용`이다.
- `proposal-detail.tsx`가 덩어리마다 `chunkLabels(isChapter, pending, h.applicable)`를 넘긴다. `pending`은 반영 직후 완료 화면에서도 false다(`outcome` 상태 기준). 데이터 로직은 바꾸지 않았다.
- 테스트(`tests/proposals/review-ui.test.ts`): 라벨 함수 5가지 조합, 처리된 화면에 `제안 당시 본문`, 적용 불가 `바뀜` 덩어리 1개만 `제안 당시 본문`.

## 검증
- 단위: 라벨 함수(상태 × 적용 가능 여부) 테스트, 기존 `tests/proposals` 회귀.
- 수동: 반영 후 완료 화면·처리됨 탭·5.18 시나리오에서 라벨 확인(14-09 재판정).
