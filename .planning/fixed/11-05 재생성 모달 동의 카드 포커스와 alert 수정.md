---
id: 11-05
title: 문서 재생성 모달의 대체 동의 카드에 초기 포커스와 role=alert 추가
fixed: 2026-12-22
files:
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/SaveDocumentPlanModal.tsx
  - tests/ai/save-document-plan-modal.test.ts
---

# 11-05: 문서 재생성 모달의 대체 동의 카드에 초기 포커스와 role=alert 추가

## 증상

재생성 중 BYOK 키를 쓸 수 없으면 뜨는 동의 카드에서 포커스가 `취소`로 가지 않았고, 스크린 리더가 카드 등장을 읽지 않았다. 동의 전 과금은 없었다.

## 원인

모달이 `AiPanelNotice`를 `role="alert"`로 감싸지 않고 `cancelButtonRef`도 넘기지 않았다. 확인 창이 닫히며 포커스를 되돌리는 동작도 겹쳤다.

## 수정

- 카드를 `role="alert"` 영역으로 감싸고, 요청이 끝나 버튼이 활성화되면 `취소`로 포커스를 옮긴다.
- 카드가 떴을 때만 확인 창의 포커스 복귀를 막는다(`finalFocus`).

## 검증

- 단위 테스트 전체 286파일 4631/4631, 일회용 DB 6파일 61/61, tsc, 변경 파일 eslint 통과.
- 브라우저: 키보드로 재생성해 `취소` 포커스와 `role="alert"` 확인. 확인 창만 취소하면 `이 위치에 저장하기`로 돌아간다. 일회용 DB와 로컬 가짜 제공자로 Claude가 브라우저에서 확인했다(2026-12-22).

## 커밋

- `c9b4e16` fix(11): BUG-05 재생성 모달 동의 카드에 role=alert와 취소 초기 포커스 추가
