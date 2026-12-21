---
id: BUG-01
title: 서비스 키 요청당 출력 상한이 코드 4096인데 기준 문서는 2048로 남아 있음
status: open
severity: low
found: 2026-12-21
found_during: 흐름 대조(`graphify-out/flow-check/ai-compare.json`, 2026-12-18) E3 위반 재검토(총괄 세션)
origin_phase: 17 (17-03 `ceacfef`, 2026-10-23 — 2048 → 4096 상향)
files:
  - lib/ai/cost.ts
  - .planning/phases/11-byok-ux/11-CONTEXT.md
  - graphify-out/flow-check/ai-expected.json
---

# BUG-01: 서비스 키 출력 상한 문서 불일치 (2048 vs 4096)

## 증상

흐름 대조 E3의 규칙 "BYOK의 1회 출력 상한은 8192이며 서비스 키의 2048보다 높다"가 어김으로 판정됐다. 코드의 서비스 키 상한은 `PER_REQUEST_MAX_OUTPUT_TOKENS = 4096`(`lib/ai/cost.ts:7`)이다.

## 재현

`lib/ai/cost.ts:7`과 `.planning/phases/11-byok-ux/11-CONTEXT.md:20, 68`을 비교한다.

## 기대 / 실제

- 기준 문서(11-CONTEXT D-02): 서비스 키 2048, BYOK 8192(서비스 키의 4배)
- 실제: 서비스 키 4096, BYOK 8192

## 원인

Phase 17-03(`ceacfef`, Phase 8 BUG-04 사고 토큰 단계 A-2)에서 잘림을 줄이려고 서비스 키 상한을 4096으로 올렸다. 코드와 테스트는 갱신했지만 11-CONTEXT의 수치는 이력 문서라 그대로 남았다. 흐름 대조 기준(E3)이 그 문서에서 규칙을 뽑아 어김으로 나왔다. 동작 문제는 아니다.

## 수정 방향 (2026-12-21 사용자 결정: 4096 유지, 문서 수정)

1. `11-CONTEXT.md`
   - D-02 아래에 2026-12-21 개정 메모를 덧붙인다: "서비스 키 상한은 17-03(`ceacfef`)에서 4096으로 상향, BYOK 8192는 그대로(2배)".
   - 68줄의 "서비스 키 2048"에도 같은 표시를 한다. 원문은 이력이라 지우지 않는다.
2. 흐름 대조 기준(`graphify-out/flow-check/ai-expected.json`)의 E3 규칙을 "BYOK 8192 > 서비스 키 4096"으로 고친다. 생성 스크립트가 있으면 그 원천을 고친다.
3. REQUIREMENTS와 SSOT에는 2048이 없음을 확인했다(2026-12-21). 수정 대상이 아니다.

## 검증

- `grep -rn "2048" .planning docs`에서 서비스 키 상한을 2048로 단정하는 현행 문서가 없다. 이력 표시가 붙은 것은 예외다.
- 흐름 기준 E3가 코드와 일치한다.

## 적용한 변경 (2026-12-21, bug-execute)

- `11-CONTEXT.md` D-02 아래에 개정 메모를 달았다: 현행은 서비스 키 4096 · BYOK 8192, "2048·4배"는 결정 당시 값이다. 68줄 참조 목록에도 "결정 당시 값, 17-03 이후 4096"을 표시했다.
- 흐름 기준 `graphify-out/flow-check/ai-expected.json` E3 규칙을 "서비스 키의 4096보다 높다"로 고쳤다. `ai-compare.json` E3의 해당 판정을 kept로 바꾸고 개정 근거를 note에 덧붙였다. E3의 나머지 규칙이 모두 지켜지므로 판정이 partial에서 match가 됐다. 흐름 기준은 생성 스크립트가 아니라 손으로 만든 산출물이라 JSON을 직접 고쳤다.
- 코드는 바꾸지 않았다.
