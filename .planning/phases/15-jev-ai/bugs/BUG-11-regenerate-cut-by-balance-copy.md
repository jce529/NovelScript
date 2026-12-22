---
id: BUG-11
title: 잔액이 적어 재생성이 잘려도 "문서가 길어서"라고 안내함
status: open
severity: low
found: 2026-12-22
found_during: Phase 17 M6 확인 (잔액 2로 낮춘 계정에서 템플릿 변경 재생성)
origin_phase: 15 (재생성), 문구는 17-03
files:
  - lib/ai/document-regenerate.ts
  - lib/ai/chat-result.ts
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/SaveDocumentPlanModal.tsx
---

# BUG-11: 잔액 때문에 잘린 재생성의 안내

## 증상
잔액이 적으면 서비스 키 요청의 출력 상한이 잔액에 맞춰 줄어든다. 이때 재생성이 잘리면 "문서가 길어서 생성 도중 잘렸어요. … 다시 시도해주세요."가 나온다. 실제 원인은 잔액이라 다시 시도해도 계속 실패한다. 차감과 저장은 없다.

## 재현
잔액 2 → 설정 문서 AI 패널에서 문서 제안 → 저장 모달에서 템플릿 변경 → 다시 생성하기. 서버 로그 `finishReason: max_tokens, maxOutputTokens: 734`(요청당 상한은 4096).

## 기대 / 실제
- 기대: 일반 대화처럼 원인을 나눠, 잔액 때문이면 잔액이 부족하다고 안내한다(BUGFIX-01과 같은 원칙).
- 실제: 원인과 상관없이 한 가지 문구.

## 원인
`document-regenerate.ts:200`은 `max_tokens`면 무조건 `REGENERATION_TRUNCATED`를 쓴다. 일반 대화가 쓰는 `classifyCappedReason`을 거치지 않는다.

## 수정 방향
잘렸을 때 `classifyCappedReason`이 `balance`면 별도 문구를 쓴다. 제안: "남은 토큰이 적어서 생성 도중 멈췄어요. 사용한 토큰은 차감되지 않았어요. 토큰을 충전한 뒤 다시 시도해주세요." 과금·재시도 동작은 그대로 둔다.

## 검증
- 단위: `maxOutputTokens`가 요청당 상한보다 작을 때와 같을 때 문구가 갈리는지, 둘 다 무과금인지.
- 브라우저: 잔액을 낮춘 계정에서 문구 확인.

## 적용 결과 (2026-12-22, `e3f0189`)
제안한 문구 그대로 적용했다. 단위 테스트 2건(상한 4096은 기존 문구, 734는 잔액 문구, 둘 다 무과금)을 통과했다. 잔액을 2로 낮춘 계정에서 실제 호출로 새 문구를 확인했고 차감 0, 저장 0이다. `/bug-complete` 대기.
