---
id: BUG-06
title: 서비스 키가 없는 제공자에도 "서비스 키로 대신 보낼 수 있어요"라고 권한다
status: open
severity: medium
found: 2026-12-22
found_during: 11-12 Task 2 UAT-4, 10-10 Task 2 PROV-05 브라우저 확인
origin_phase: "11 (11-03, 커밋 364a796)"
files:
  - lib/ai/providers/byok.ts
  - lib/ai/chat-request.ts
  - tests/ai/byok-generation.test.ts
---

# BUG-06: 서비스 키가 없는 제공자에도 "서비스 키로 대신 보낼 수 있어요"라고 권한다

## 증상

서버에 OpenAI 서비스 키가 없는데 작가의 OpenAI BYOK 키를 쓸 수 없게 되면, 카드가 `GPT-4o mini [서비스 키]로 대신 보낼 수 있어요. 이 경우 지갑 토큰이 차감돼요.`라고 안내한다. 실제로는 보낼 수 없다.

- 채팅: 버튼을 눌러도 카드가 그대로 남고 입력창 아래에 서비스 키를 쓸 수 없다는 안내만 있다.
- 문서 재생성 모달: 버튼을 누르면 `NovelScript에 일시적인 문제가 생겼어요…`로 끝난다.

두 경로 모두 제공자 호출 0회, 차감 0이다. 작가는 권한 대로 눌렀는데 막다른 길에 닿는다.

## 재현

1. `OPENAI_API_KEY`를 비운 서버에서 OpenAI BYOK 모델을 기본값으로 둔다.
2. 회차 화면을 연 채로 그 키를 삭제한다.
3. 채팅을 보내고, 카드의 `서비스 키로 보내기 (지갑 토큰 차감)`를 누른다.

## 기대 / 실제

- 기대(`11-UI-SPEC.md` 118행): 서비스 키로 제공되지 않는 모델이면 `{모델명}은 서비스 키로 제공되지 않아요. Gemini 3.5 Flash [서비스 키]로 대신 보낼 수 있고, 이 경우 지갑 토큰이 차감돼요.`
- 실제: 같은 모델의 서비스 키를 권한다.

## 원인

`lib/ai/providers/byok.ts`의 `replacementFor`는 카탈로그에 있는 모델인지(`isKnownModel`)만 본다. 10-07에서 생긴 서비스 키 가용성(`getServiceAvailability`)을 확인하지 않는다.

## 수정 방향

1. `replacementFor`가 가용성을 받아, 그 제공자의 서비스 키가 있으면 같은 모델, 없으면 Gemini 기본값을 제안한다. 문구는 UI-SPEC 118행을 쓴다.
2. 동의 요청 때 서버가 대체 후보를 다시 계산해 비교하므로, 두 번의 계산이 같은 가용성 함수를 쓰게 한다.
3. 결정 필요: Gemini 서비스 키도 없을 때의 문구가 UI-SPEC에 없다.
   - A. 동의 버튼을 숨기고 `설정에서 키 확인`만 보여준다.
   - B. 다른 사용 가능한 서비스 모델(예: Anthropic)을 순서대로 찾아 제안한다.

## 검증

- `byok-generation.test.ts`: 키 있음 → 같은 모델, 키 없음 → Gemini, 둘 다 없음 → 3에서 정한 동작.
- 동의 뒤 같은 요청 키로 Gemini 서비스 호출 1회, 원장 1행인지 채팅과 모달에서 확인한다.
