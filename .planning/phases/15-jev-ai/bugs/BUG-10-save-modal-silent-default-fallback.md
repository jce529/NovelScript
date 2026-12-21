---
id: BUG-10
title: 저장 모달 최초 조회에서 추천 폴더·템플릿 중 하나만 무효여도 둘 다 기본값으로 바꾸고 이유를 알리지 않음
status: open
severity: low
found: 2026-12-21
found_during: 흐름 대조(`graphify-out/flow-check/ai-compare.json`, 2026-12-18) E19 위반 재검토(총괄 세션)
origin_phase: 15 (15-06 `7674e20` 저장 확인 모달)
files:
  - app/studio/[workId]/chapters/[chapterId]/actions.ts
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/SaveDocumentPlanModal.tsx
---

# BUG-10: 저장 모달 추천 위치의 조용한 기본값 대체

## 증상

흐름 대조 E19의 규칙 "위치가 유효하지 않으면 다른 폴더로 조용히 대체하지 않는다"(AIDOC-03)가 어김으로 판정됐다. 문서 제안의 "문서로 저장하기" 모달을 처음 열 때 다음 문제가 있다.
- Jev가 추천한 폴더나 템플릿 검증이 하나라도 실패하면 폴더는 카테고리 루트, 템플릿은 기본 템플릿으로 **둘 다** 바뀐다.
- 화면은 바뀐 이유 없이 새 값을 "추천 폴더 / 추천 템플릿"으로 보여 준다.

## 재현

1. 문서 제안을 받은 뒤 추천 폴더를 다른 탭에서 삭제하거나 이름을 바꾼다(폴더 버전 변경).
2. "문서로 저장하기"를 누른다.
3. 모달이 루트 폴더와 기본 템플릿을 "추천"으로 보여 주고 안내는 없다. 템플릿이 유효했어도 기본 템플릿으로 바뀐다.

## 기대 / 실제

- 기대: 작가가 추천이 바뀐 사실과 이유를 알 수 있다. 유효한 추천은 그대로 남는다.
- 실제: `loadSavePlanAction`(`actions.ts:344`)이 `jevValid = folder.ok && template.ok`일 때만 추천을 쓰고, 아니면 둘 다 `listed.root`·`defaultTemplate`로 바꾼다. 반환값의 `recommended.source: 'jev' | 'default'`는 모달(`SaveDocumentPlanModal.tsx:84`)이 읽지 않는다.
- 최종 저장(`saveDocumentProposalAction`)은 불법·변경된 위치를 거부하므로, 실제로 엉뚱한 곳에 저장되지는 않는다.

## 원인

15-06에서 저장 확인 모달을 만들 때, 추천 검증 실패를 "기본값으로 대체"로만 처리했다. 폴더와 템플릿을 묶어서 판정했고, 대체 사실을 화면에 전달하는 경로도 만들지 않았다.

## 수정 방향 (2026-12-21 사용자 결정: 유효한 쪽은 유지 + 안내)

1. `loadSavePlanAction`
   - 폴더와 템플릿을 따로 판정한다. 폴더가 무효면 폴더만 루트로, 템플릿이 무효면 템플릿만 기본으로 바꾼다.
   - `recommended`에 무엇이 바뀌었는지 알리는 필드를 더한다. 예: `fallback: { folder: boolean; template: boolean }` 또는 `source`를 항목별로 나눈다.
   - 추천이 아예 없던 경우(`rec` 없음)는 대체가 아니므로 안내 대상이 아니다.
2. `SaveDocumentPlanModal`
   - 대체가 있으면 추천 영역 위에 중립 안내를 띄운다. 예: "추천한 폴더를 쓸 수 없어 기본 위치를 보여 줘요", 템플릿도 같은 형식. 정확한 문구는 구현 때 기존 `FOLDER_COPY` 톤에 맞춘다.
   - 오류 배너(`role="alert"`)와는 구분한다. 저장은 계속 가능하다.
   - 15-07(배너 소실 수정)의 배너 상태 관리와 충돌하지 않게 한다.
3. 단위 테스트를 추가한다.
   - 폴더만 무효 → 템플릿 추천 유지·폴더 루트·fallback.folder
   - 템플릿만 무효 → 반대
   - 둘 다 유효 → 안내 없음
   - 모달이 fallback일 때 안내를 렌더한다.

## 검증

- 위 단위 테스트와 `tests/studio`·`tests/ai` 관련 스위트 통과, tsc 0
- 브라우저: 추천 폴더를 지운 뒤 저장 모달을 열면 안내가 나오고, 템플릿 추천은 유지된다.

## 적용한 변경 (2026-12-21, bug-execute)

- `loadSavePlanAction`(`actions.ts`)
  - 폴더와 템플릿을 따로 판정한다. 유효한 추천은 그대로 쓰고, 무효인 쪽만 루트 폴더나 기본 템플릿으로 바꾼다.
  - `SaveRecommendation.fallback: { folder, template }`를 추가했다. 추천을 받았는데 검증에 실패한 항목만 true다. 추천이 없던 경우는 대체가 아니므로 false다.
  - `source`는 둘 다 유효할 때만 `'jev'`로 기존과 같다.
- `SaveDocumentPlanModal.tsx`
  - `fallback`이 있으면 추천 영역 위에 `role="status"` 중립 안내(`#save-recommendation-fallback`)를 띄운다. 바뀐 항목의 문구만 보인다(`RECOMMENDATION_FALLBACK_COPY`).
  - 오류 배너(`role="alert"`)와는 별개이고, 새 상태를 추가하지 않았다. 그래서 15-07 배너 상태 관리와 겹치지 않는다.
- 테스트
  - `save-validation.test.ts` 3개: 폴더만 무효, 템플릿만 무효, 둘 다 유효.
  - `save-document-plan-modal.test.ts` 3개: 안내 없음, 폴더만 안내, 둘 다 안내.
- 실행 결과
  - `tests/ai` + `tests/studio`: 1423 통과. 실패 1건은 공유 DB에서 실행을 거부하는 `author-bookmark-count.database.test.ts`로, 이번 변경과 무관하게 원래 있던 것이다.
  - tsc 0, 변경 파일 eslint 경고 0.
- **브라우저 확인은 하지 못했다.** 확인하려면 Jev 계획 모드가 켜진 상태에서 실제 AI 문서 제안을 받은 뒤 추천 폴더를 바꿔야 한다. 렌더링은 단위 테스트로만 확인했다. `/bug-complete` 전에 사용자가 화면에서 확인해야 한다.
