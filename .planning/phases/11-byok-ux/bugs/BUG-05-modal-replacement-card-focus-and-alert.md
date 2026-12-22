---
id: BUG-05
title: 문서 재생성 모달의 대체 동의 카드에 초기 포커스와 role=alert가 없다
status: open
severity: medium
found: 2026-12-22
found_during: 11-12 Task 2 UAT-4(문서 재생성 모달) 브라우저 확인
origin_phase: "11 (커밋 b1182f3)"
files:
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/SaveDocumentPlanModal.tsx
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanelNotice.tsx
  - tests/ai/save-document-plan-modal.test.ts
---

# BUG-05: 문서 재생성 모달의 대체 동의 카드에 초기 포커스와 role=alert가 없다

## 증상

BYOK 키를 쓸 수 없는 상태에서 템플릿을 바꿔 다시 생성하면 대체 동의 카드는 뜨지만, 포커스가 카드의 `취소`가 아니라 템플릿 선택 상자(또는 `body`)에 있다. 카드가 `role="alert"` 영역 안에 있지 않아 스크린 리더가 카드 등장을 읽지 않는다.

## 재현

1. BYOK 모델로 문서 제안을 받고 `문서로 저장하기`를 연다.
2. 다른 탭에서 그 키를 삭제한다.
3. 템플릿을 바꾸고 `이 위치에 저장하기` → `다시 생성하기`를 누른다.
4. 동의 카드가 뜬 뒤 `document.activeElement`와 모달 안의 `[role=alert]` 개수를 본다. 2회 모두 포커스는 템플릿 선택 상자, 개수는 0이었다.

## 기대 / 실제

- 기대(`11-UI-SPEC.md` 124·161행): 카드가 나타나면 초기 포커스는 `취소`, 알림 영역은 `role="alert"`.
- 실제: 둘 다 없다. 같은 카드가 채팅에서는 둘 다 지킨다.
- 과금 안전장치는 정상이다. 동의 버튼을 누르기 전 서비스 호출은 0회였다.

## 원인

- `SaveDocumentPlanModal.tsx:242-249`: `AiPanelNotice`에 `cancelButtonRef`를 넘기지 않고 포커스를 옮기는 코드도 없다.
- `AiPanelNotice`는 `role`을 갖지 않고 부모가 감싸 주는 구조다. 채팅은 감싸지만 모달은 감싸지 않는다.
- `다시 생성하기` 확인 창이 닫히면서 포커스를 이전 위치로 되돌리는 동작도 겹친다.

## 수정 방향

1. 모달의 카드를 `role="alert"` 컨테이너로 감싼다.
2. `cancelButtonRef`를 넘기고, `replacement`가 생기고 확인 창이 닫힌 뒤 `취소`로 포커스를 옮긴다. 확인 창의 포커스 복귀가 나중에 덮어쓰지 않도록 순서를 확인한다.

## 검증

- `save-document-plan-modal.test.ts`에 카드 등장 시 `취소` 포커스와 `role="alert"` 검사를 추가한다.
- 브라우저에서 위 재현 절차로 포커스를 확인한다(확인 창의 포커스 복귀는 단위 테스트로 잡기 어렵다).

## 적용 결과 (2026-12-22, `c9b4e16`)

- 카드를 `role="alert"` 영역으로 감싸고, 재생성 요청이 끝나 버튼이 활성화되면 `취소`로 포커스를 옮긴다.
- 카드가 뜬 경우에만 확인 창이 포커스를 되돌리지 않게 했다(`finalFocus`). 확인 창을 그냥 취소하면 이전처럼 `이 위치에 저장하기`로 돌아간다.
- 브라우저: 키보드로 재생성해 `취소` 포커스와 `role="alert"` 1개를 확인했다. `취소` 뒤 포커스는 모달 안에 남고 추가 요청은 없었다. 상태는 `/bug-complete` 전까지 open.
