---
id: BUG-09
title: AI 패널 모델 전환이 대화 동안 유지되는데 PROV-04·09 D-05는 "그 전송에만"으로 남아 있음
status: open
severity: low
found: 2026-12-21
found_during: 흐름 대조(`graphify-out/flow-check/ai-compare.json`, 2026-12-18) E1 위반 재검토(총괄 세션)
origin_phase: 15 (BUG 15-04 수정 `8cfd528`, 2026-10-02)
files:
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanel.tsx
  - .planning/REQUIREMENTS.md
  - .planning/phases/09-openai-anthropic/09-CONTEXT.md
  - graphify-out/flow-check/ai-expected.json
---

# BUG-09: AI 패널 모델 전환 유지 범위 — 코드와 기준 문서 불일치

## 증상

흐름 대조 E1의 규칙 "이번 호출의 모델 변경은 해당 전송에만 적용한다"가 어김으로 판정됐다. AI 패널에서 다른 제공자·모델을 고르면 그 선택이 다음 전송에도 남고, 화면에는 "이 대화가 끝날 때까지 유지돼요"라고 안내한다(`AiPanel.tsx:440`).

## 재현

AI 패널에서 계정 기본값과 다른 모델을 골라 한 번 보낸 뒤 다음 메시지를 보낸다. 두 번째 전송도 같은 모델로 나간다.

## 기대 / 실제

- 기준 문서: PROV-04는 "AI 패널 드롭다운에서 이번 호출만 다른 제공자·모델로 전환할 수 있다"이고, 09-CONTEXT D-05는 "그 전송에만 적용, 다음 메시지는 계정 기본값으로 복귀, 세션 유지 방식은 채택하지 않는다"이다.
- 실제: 선택은 패널 상태(`useState(defaultModel)`)로 대화 동안 유지된다.

## 원인

Phase 9(`e32b902`)는 응답 성공 때마다 `setModel(defaultModel)`로 계정 기본값으로 되돌렸다. 그런데 Phase 15 BUG-04 수정(`8cfd528`)에서 이 되돌림이 재생성 모달을 항상 Gemini로 보내는 원인이 됐다. 그래서 되돌림 코드를 지우고 "이 대화가 끝날 때까지 유지돼요" 안내를 넣었다. 동작은 의도적으로 바뀌었지만 PROV-04와 D-05는 갱신되지 않았다.

## 수정 방향 (2026-12-21 사용자 결정: 대화 동안 유지)

코드는 그대로 두고 기준 문서를 지금 동작에 맞춘다.

1. `.planning/REQUIREMENTS.md`의 PROV-04 문구를 고친다. "이번 호출만" 대신 "이 대화 동안 다른 제공자·모델로 전환할 수 있다(대화가 끝나면 계정 기본값)"로 바꾸고, 2026-12-21 개정 표시를 남긴다.
2. `09-CONTEXT.md` D-05 아래에 2026-12-21 개정 메모를 덧붙인다. "Phase 15 BUG-04(`8cfd528`)로 대화 동안 유지로 바뀌었고 사용자가 확정"했다는 내용이다. 원 결정문은 이력이라 지우지 않는다.
3. 흐름 대조 기준(`graphify-out/flow-check/ai-expected.json` E1 규칙)도 같은 문구로 고친다. `scripts/flow-spine.mjs`가 이 파일을 다시 만든다면 그 원천을 고친다.
4. 대화를 새로 시작할 때(패널 초기화) 계정 기본값으로 돌아가는지 단위 테스트가 있는지 확인하고, 없으면 추가한다.

## 검증

- PROV-04, D-05, 흐름 기준 E1이 모두 "대화 동안 유지"로 일치한다.
- 새 대화를 시작하면 계정 기본값으로 돌아가는지 단위 테스트로 확인한다.

## 적용한 변경 (2026-12-21, bug-execute)

- `REQUIREMENTS.md` PROV-04와 `ROADMAP.md` Phase 9 성공 기준 3을 "이 대화 동안 다른 제공자·모델로 전환"으로 고치고, 2026-12-21 개정 표시를 남겼다.
- `09-CONTEXT.md` D-05 아래에 개정 메모를 달았다. 원 결정문은 이력으로 남겨 두었다.
- 흐름 기준 E1 규칙을 고쳤다(`ai-expected.json`, `ai-compare.json` kept, 판정 partial → match).
- 테스트: `tests/ai/ai-panel-model.test.ts`에 "keeps the switched model for the next send in the same conversation"를 추가했다. 응답 성공 뒤에도 선택이 유지되고, 다음 전송이 같은 모델로 나가는지 확인한다. 새 대화(새 마운트)가 계정 기본값으로 시작하는 것은 기존 테스트 "starts with the saved account default"가 이미 확인한다. 패널에는 별도 "새 대화" 버튼이 없고, 페이지나 회차를 새로 열면 새 대화다.
- 실행 결과: 37/37 통과.
