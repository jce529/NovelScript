---
id: BUG-02
title: 태그 저장 성공 후에도 직전 입력 오류 문구가 남음
status: open
severity: low
found: 2026-12-12
found_during: Phase 27 로그인 브라우저 확인(일회용 DB, /studio/[workId]/settings)
origin_phase: 27 (27-05, ea0443c)
files:
  - components/studio/work-tags-field.tsx
  - tests/search/work-tags.test.ts
---

# BUG-02: 태그 저장 성공 후에도 직전 입력 오류 문구가 남음

## 증상
중복 태그를 입력해 `이미 추가한 태그예요.`가 뜬 상태에서 `태그 저장`에 성공해도 오류 문구(`role=alert`)가 그대로 남는다.

## 재현
`/studio/{id}/settings` → `fantasy` 추가 → `FANTASY` 입력 후 Enter(중복 오류) → `태그 저장` → 성공 토스트와 함께 오류 문구가 계속 보임.

## 기대 / 실제
- 기대: 저장 성공 시 입력 오류 문구가 사라진다(저장 실패 시에는 편집 중 칩과 함께 유지).
- 실제: 남는다.

## 원인
`handleSave` 성공 분기가 `savedTags`만 갱신하고 `error` 상태를 비우지 않는다.

## 수정 방향
저장 성공 시 `setError(null)`. 저장 결과에 따른 다음 오류 상태를 순수 함수로 빼서 테스트한다.

## 검증
- 단위: 저장 성공 → 오류 null, 실패 → 기존 오류 유지.
- 브라우저: 중복 오류 후 저장 → 문구 사라짐.

## 적용한 수정 (bug-execute, `a7aef0b`)
- `components/studio/work-tags-field.tsx`: 저장 성공 분기에서 `errorAfterSave(true, …)`로 오류 초기화(실패 시 유지).
- 단위: `tests/search/work-tags.test.ts` 1건 추가(12/12).
- 브라우저: `uat두번째` 추가 → `fantasy` 중복 오류 → `태그 저장` → `role=alert` 0개, `태그를 저장했어요.` 알림. 사용자 직접 확인 대기.
