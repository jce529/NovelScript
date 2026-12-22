---
id: 10-01
title: failed 키 하나가 다른 제공자의 BYOK 모델까지 숨기던 로더 수정
fixed: 2026-10-12
files:
  - lib/ai/providers/byok-models.ts
  - tests/ai/byok-models.test.ts
---

# 10-01: failed 키 하나가 다른 제공자의 BYOK 모델까지 숨기던 로더 수정

## 증상

제공자 둘 이상의 BYOK 키 중 하나가 `failed`이면, 정상 연결된 키의 모델도 모델 피커와 설정 화면에서 사라졌다. 기본 모델이 연결된 BYOK 모델이어도 `byok_key_missing` 대체 안내가 떴다. 조용한 과금은 없었다.

## 원인

`loadConnectedByokModels`가 `status !== 'connected'`를 데이터 이상과 같은 조건에 묶어, 건너뛰지 않고 `return {}`로 끝냈다.

## 수정

- 연결되지 않은 행은 형식 검사보다 먼저 `continue`로 건너뛴다.
- 연결된 행의 이상 데이터와 조회 오류는 10-03-PLAN대로 빈 맵(fail closed)을 유지했다.

## 검증

- `byok-models.test.ts` 신규 7개와 기본 모델 회귀 1개. 수정 전에는 혼합 상태 2건이 실패했다.
- 브라우저: Anthropic `failed` + OpenAI 연결 상태에서 OpenAI BYOK 모델 2개가 설정과 피커에 남고 대체 안내가 없었다. 일회용 DB와 로컬 가짜 제공자로 Claude가 브라우저에서 확인했다(2026-12-22).
- PROV-05(서비스 키 가용성)는 별개 결함이며 이 수정에 포함되지 않는다.

## 커밋

- `aa5ee95` fix(10): BUG-01 failed 키 하나가 모든 BYOK 모델을 숨기던 로더 수정
