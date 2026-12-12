---
id: BUG-01
title: 관리자 검색어 운영에서 이동·숨김 후 포커스가 body로 빠짐
status: open
severity: low
found: 2026-12-12
found_during: Phase 27 로그인 브라우저 확인(일회용 DB, /admin/search)
origin_phase: 27 (27-06, 3414221)
files:
  - components/admin/search-operations.tsx
  - lib/admin/search-operations.ts
  - tests/admin/search-operations.test.ts
---

# BUG-01: 관리자 검색어 운영에서 이동·숨김 후 포커스가 body로 빠짐

## 증상
`/admin/search`에서 선정어 `위로`/`아래로` 또는 인기어 `추천에서 숨기기`/`숨김 해제`를 누르면 알림은 나오지만 키보드 포커스가 `body`로 빠진다. UI-SPEC 8절은 이동·삭제 후 해당 행(또는 다음 행)에 포커스를 유지하라고 한다.

## 재현
관리자 계정으로 `/admin/search` → 선정어 2개 이상에서 두 번째 행 `위로` 클릭 → `document.activeElement`가 `BODY`.

## 기대 / 실제
- 기대: 이동한 행의 같은 방향 버튼(가장자리면 반대 방향 버튼), 숨김 토글 후엔 같은 행의 토글 버튼에 포커스.
- 실제: `body`.

## 원인
행 버튼이 모두 `disabled={pending}`이다. 클릭하는 순간 버튼이 비활성화돼 브라우저가 포커스를 잃고, 복원 코드는 `requestAnimationFrame`에서 실행되는데 그 시점에도 transition(서버 액션 + `revalidatePath` 새로 고침)이 끝나지 않아 대상 버튼이 아직 disabled라 `focus()`가 무시된다. 숨김 토글에는 포커스 복원 코드 자체가 없다.

## 수정 방향
포커스 대상을 ref에 적어 두고 `pending`이 false로 돌아온 뒤(`useEffect`) 포커스한다. 대상 계산(이동 후 방향 선택, 삭제 후 다음 행, 숨김 토글 행)은 `lib/admin/search-operations.ts` 순수 함수로 빼서 단위 테스트한다. 숨김 토글 버튼에도 ref를 단다.

## 검증
- 단위: 포커스 대상 계산 함수 테스트.
- 브라우저: 이동·숨김·해제 후 `document.activeElement`가 기대 버튼인지 확인.

## 적용한 수정 (bug-execute, `a7aef0b`)
- `components/admin/search-operations.tsx`: `requestAnimationFrame` 복원을 없애고 `pendingFocus` ref + `useEffect([pending, featured, moderation])`로 transition이 끝난 뒤 포커스. 숨김 토글 버튼에 ref 추가. 실패 시에는 누른 버튼으로 복귀.
- `lib/admin/search-operations.ts`: `focusAfterMove`·`focusAfterRemove`·`focusAfterToggle` 순수 함수.
- 단위: `tests/admin/search-operations.test.ts` 3건 추가(76/76).
- 브라우저(일회용 DB, 임시 관리자 권한 부여 후 회수 `43362f63…`): `uat김재훈 위로` → 포커스 `uat김재훈 아래로 이동`(가장자리), `uat인기 숨김 해제` → `uat인기 추천에서 숨기기`, Enter로 다시 숨김 → `uat인기 숨김 해제`, 임시 선정어 추가 → 입력창, 마지막 행 삭제 → `uat회귀 삭제`. 사용자 직접 확인 대기.
