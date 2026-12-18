---
id: 09-04
title: 제공자 SDK base URL을 공식 주소로 고정
fixed: 2026-12-18
files:
  - lib/ai/providers/endpoints.ts
  - lib/ai/providers/openai.ts
  - lib/ai/providers/anthropic.ts
  - lib/ai/providers/gemini.ts
  - lib/ai/providers/byok-validate.ts
  - tests/ai/provider-endpoints.test.ts
---

# 09-04: 제공자 SDK base URL을 공식 주소로 고정

## 증상
OpenAI·Anthropic(·Gemini) SDK 생성자가 base URL을 넘기지 않아, 서버에 `OPENAI_BASE_URL`·`ANTHROPIC_BASE_URL`·`GOOGLE_GEMINI_BASE_URL` 환경변수가 있으면 서비스 키·BYOK 키와 원고가 그 주소로 전송될 수 있었다. PROV-02·03 "고정 base URL" 위반.

## 원인
SDK가 base URL 미지정 시 환경변수로 폴백한다.

## 수정
`lib/ai/providers/endpoints.ts`에 공식 주소 상수를 두고, 생성 어댑터 3종과 BYOK 키 검증(모델 목록 조회) 3종의 SDK 생성자에 명시했다.

## 검증
`tests/ai/provider-endpoints.test.ts`(환경변수를 임의 주소로 바꿔도 공식 주소 사용) 포함 관련 88개·tsc 통과. 작성 Claude opus, 교차 리뷰 Codex gpt-6-sol PASS.

## 커밋
- 8558e15 fix(09): BUG-04 제공자 SDK base URL을 공식 주소로 고정
