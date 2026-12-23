---
id: BUG-04
title: 사고(thinking) 토큰이 maxOutputTokens 예산을 잠식해 본문이 잘림
status: open (정책 결정 완료 2026-10-08 — 단계 A는 Phase 17, 단계 B는 후보 4 Gemini만·BYOK 제외, `T` 기본값은 관측 후. 남은 일은 구현뿐)
severity: low (품질 체감 문제, 빈도 미확인)
found: 2026-09-18
found_during: 08-09 실제 Gemini 보정 측정
origin_phase: 08 (08-02 설계 결정)
phase8_regression: 해당 없음 — 계획대로 동작, 정책 결정 완료(2026-10-08)
files:
  - lib/ai/providers/gemini.ts
  - lib/ai/chat.ts
  - lib/ai/cost.ts
related_fixed: .planning/fixed/08-04 사고 토큰 차감 누락 수정.md
---

# BUG-04: 사고(thinking) 토큰이 maxOutputTokens 예산을 잠식해 본문이 잘림

> 원래 BUG-04는 "차감 누락 + 출력 잘림" 두 문제를 함께 다뤘다. 차감 누락은
> 2026-09-22에 수정 완료되어 [`.planning/fixed/08-04 사고 토큰 차감 누락 수정.md`](../../../fixed/08-04%20사고%20토큰%20차감%20누락%20수정.md)로
> 옮겨졌다. 이 문서에는 아직 결정하지 않은 출력 잘림 문제만 남긴다.

## 정책 정리 (2026-10-04) — 결정 상태 한눈에 보기

이 문서·`17-CONTEXT.md`·`11-CONTEXT.md`에 흩어진 BUG-04 관련 결정을 한곳에 모았다. 새 결정은 없다. **단계 B(정책)는 2026-10-08 결정이 끝났다(아래 "사용자 결정이 필요한 것" 참조). 남은 것은 관측 데이터가 필요한 구현뿐이다.**

### 문제 두 겹
1. **표시 오류(확정·수정 대상):** `wasCapped = (finishReason === 'max_tokens')`가 잔액 캡 / 요청당 상한 / thinking 소진을 구분하지 못해, 잔액이 충분해도 "토큰이 모두 소진됐어요"가 뜬다 (`lib/ai/chat.ts`, `lib/ai/document-plan.ts`). 2026-10-02 UAT 근거: 잔액 10954·Gemini 3.5 Flash에서 짧은 요청이 `max_tokens`로 끝남(원장 -4). 이 근거는 단일 관찰이라 빈도 판단에는 약하다.
2. **예산 정책(미결):** `maxOutputTokens`가 사고+본문 합계라서 사고가 길면 본문이 잘린다. 현재 `thinkingConfig` 미설정, 상한은 `min(잔액 환산, 2048)` (`lib/ai/cost.ts`). 차감은 `candidates + thoughts` 합산으로 정상이다(회귀 없음, `fixed/08-04`).

### 결정 현황
| 층 | 내용 | 상태 | 근거 문서 |
|---|---|---|---|
| 단계 A | 안내 문구를 원인별로 정정 + `PER_REQUEST_MAX_OUTPUT_TOKENS` 소폭 상향 (상향폭은 Phase 17 research/planning에서 정함). `thinkingBudget`은 건드리지 않음 | **확정** (2026-10-02, BUGFIX-01) | `17-CONTEXT.md` 확정 결정 1 |
| 단계 B | 사고 몫 `T` / 본문 보장 몫 `B` 분리 (아래 후보 4) | **후보 4 채택 (2026-10-07, 사용자)**. 범위 Gemini만 먼저, BYOK에는 미적용, 관측 로그 먼저·구현은 Phase 11 이후(추천안 수용). 실키 A/B 관측이 구현 선행 조건 | 이 문서 "후보 4" |
| 후보 5 (작가 조절형) | 후보 4 위에 얹는 사고 단계·본문 슬라이더 UI | **보류** — 후보 4 효과 확인 후 별도 phase에서 재논의 | 이 문서 "후보 5" |
| BYOK 경로 | BYOK 호출의 1회 출력 상한 8192 고정, 서비스 키 2048은 변경 없음 | 확정 (2026-09-30, BYOK-09) | `11-CONTEXT.md` D-02 |

단계 A와 B는 충돌하지 않는다. 단계 A는 "잘렸을 때 정확히 알려주고 숨통을 조금 틔우는" 임시 완화이고, 단계 B가 채택되면 본문 몫 `B`가 보장되므로 단계 A의 상향분은 재조정 대상이 된다.

### 선택지 비교
| 안 | 장점 | 단점·리스크 | 비고 |
|---|---|---|---|
| 현행 유지 + 관측만 | 코드 변경 없음, 품질 영향 없음 | 짧은 요청도 잘릴 수 있음. 단계 A가 이미 완화 | 관측 로그(`wasCapped`·사고 비율)가 아직 없음 |
| 상한만 더 올림 | 구현 단순 | 잔액 차감 증가, 사고가 늘면 같은 문제 재발 | 단계 A의 연장선 |
| 사고 예산 고정(예: 512) | 본문 공간 확보 | 문체·설정 반영 품질 영향 미검증, 끌 수 없는 모델 가능성 | |
| **후보 4: T/B 분리** (유력) | 본문 `B` 보장, 잔액 부족 시 `B` 우선, `T`를 설정값으로 조정 가능 | 제공사별 번역 필요(Gemini `thinkingBudget`/`thinkingLevel`, Anthropic `budget_tokens` 또는 `effort`, OpenAI는 `reasoning_effort` 수준만), 모델별 지원 확인 필요 | 변경 지점 `lib/ai/cost.ts`, `lib/ai/providers/gemini.ts` |
| **후보 5: 작가 조절형 (2026-10-07 제안)** | 사고 강도를 단계식으로, 본문 한도를 게이지 슬라이더로 작가가 직접 정함. 후보 4(T/B 분리)를 작가 UI까지 확장. 9/19 Phase 9 옛 CONTEXT가 "사고 강도 조절 UI는 별도 페이즈"로 미룬 항목과 같음 | 새 기능 규모(UI·계정 기본값·어댑터 3종), 모델별 지원 편차, 후보 4의 선행 조건(관측 데이터)이 그대로 필요 | 아래 "후보 5" 참조 |

### 권고 (확정 아님)
단계 A를 Phase 17에서 먼저 처리하고, 후보 4는 **관측 로그 추가 → 실키 A/B → 채택 여부 결정** 순으로 간다. 이유: 품질 영향을 데이터 없이 판단하지 않는다는 2026-09-22 보류 원칙을 유지하면서, 사용자에게 보이는 오표시는 바로 고칠 수 있다.

### 사용자 결정이 필요한 것
1. ~~후보 4를 정책 방향으로 **채택**할지~~ — **채택 확정 (2026-10-07)**. 구현은 관측 이후.
2. ~~채택 시 적용 범위~~ — **Gemini만 먼저 (2026-10-07, 추천안 수용)**. 사고 문제가 실측된 곳이 Gemini이고, OpenAI·Anthropic은 `reasoning_effort`/`budget_tokens`/`effort` 번역이 달라 Gemini 결과를 본 뒤 어댑터별로 확장한다.
3. ~~BYOK 호출에도 사고 상한 `T`를 적용할지~~ — **적용하지 않음, 제공자 기본 동작 (2026-10-07, 추천안 수용)**. BYOK는 작가 비용이고 출력 상한 8192가 이미 확정(BYOK-09)이라 서비스 키용 `T`를 강제하지 않는다. 재논의는 후보 5(작가 조절형) 때 한다.
4. ~~관측을 어느 시점에 시작할지~~ — **관측 로그 먼저, `T/B` 구현은 Phase 11 이후 (2026-10-07, 추천안 수용)**. 순서는 관측 로그 → 실키 A/B → 채택·조정이다. `wasCapped`·사고 비율 로그는 `paid-generation.ts` 정산 후 성공 반환 전에 추가하고, `cost.ts` 상한 계산·`gemini.ts` `config` 변경은 Phase 11의 `preflightPaidGeneration`/`settlePaidGeneration` 수정 뒤에 한다. 참고: Phase 11의 `ai_usage`(성공·거부 호출의 토큰 수 기록)가 사고 토큰을 별도 필드로 남기므로(`11-CONTEXT.md` D-14) 사고 비율은 그 데이터로도 일부 볼 수 있다. 단 `wasCapped`는 `ai_usage`에 없다.
5. 후보 5(작가 조절형): **보류 (2026-10-07)** — 후보 4를 먼저 진행하고 효과를 본 뒤 별도 phase로 재논의한다. 사고 "끔/최소" 기본값(F)을 UI 없이 먼저 넣을지는 후보 4의 `T` 기본값 설계에서 같이 정한다.
6. ~~`T` 기본값·사고 "끔/최소"(F) 여부~~ — **관측 후 결정 (2026-10-08, 추천안 수용)**. 지금은 `thinkingConfig`를 건드리지 않는다. 관측 로그 → 실키 A/B 결과로 `T` 기본값과 F를 함께 정한다. 이로써 **정책 결정은 모두 끝났고, 남은 것은 관측 데이터가 필요한 구현 단계뿐이다.** Phase 11 실행을 막는 정책 결정은 없다.
7. 실키 A/B를 지금 할지 — **하지 않음, 사용 기록이 쌓인 뒤 (2026-12-23, 사용자)**. 출력 상한을 4096으로 올린 뒤 실제로 얼마나 잘리는지 먼저 본다. 그때까지 단계 B는 시작하지 않는다.

### 의존 관계
- **Phase 11:** `preflightPaidGeneration`/`settlePaidGeneration` 공통 경로를 수정한다. 후보 4의 상한 계산(`cost.ts`)과 같은 영역이라 Phase 11 이후에 구현하면 BYOK 분기와 두 번 겹쳐 고치지 않아도 된다.
- **Phase 17 (BUGFIX-01):** 단계 A 실행처. 성공 기준 1("잔액이 충분하면 '토큰 소진' 문구가 나오지 않는다")이 단계 A를 요구한다.
- **미확인:** 사용 모델 ID별 `thinkingBudget`/`thinkingLevel` 지원, 예산이 엄격한 상한인지, 최소 사고량(끌 수 없는 모델)이 있는지.

## 단계 A-1 수정 방향 — 잘림 원인별 안내 (2026-10-08, 지금 실행 / `/bug-plan` 결과)

> 단계 A 중 **문구 정정만** Phase 11 완료를 기다리지 않고 먼저 한다. Phase 11이 수정 중인 `paid-generation.ts`·`cost.ts`는 건드리지 않는다. `PER_REQUEST_MAX_OUTPUT_TOKENS` 상향(`cost.ts`)과 관측 로그(`paid-generation.ts`)는 단계 A-2로 Phase 11 이후에 한다. Phase 17(BUGFIX-01)은 A-1이 끝나면 문구 정정을 범위에서 뺀다.

### 원인 (코드 확인)
- `wasCapped = settled.result.finishReason === 'max_tokens'` 가 `lib/ai/chat.ts:111`, `lib/ai/document-plan.ts:82,87` 세 곳에 있다. 잘림의 원인을 구분하지 않는다.
- UI는 `ChatMessageBubble.tsx:43`("토큰이 모두 소진됐어요")와 `AiPanel.tsx:229`(토스트 "보유 토큰을 모두 사용해서…") 두 곳에서 `wasCapped`만 보고 항상 잔액 소진 문구를 보인다.
- 정말 잔액이 바닥난 경우의 `wasCapped: true`(`paid-generation.ts:146`, `insufficient_balance`)는 별개 경로라 그대로 둔다.

### 원인 구분에 필요한 값이 이미 있다 (cost.ts·paid-generation.ts 수정 불필요)
- `pre.ctx.maxOutputTokens`는 `min(잔액 환산, PER_REQUEST_MAX_OUTPUT_TOKENS)`다. 이 값이 `PER_REQUEST_MAX_OUTPUT_TOKENS`보다 **작으면 잔액 한도**, **같으면 요청당 상한**이다. (`PER_REQUEST_MAX_OUTPUT_TOKENS`는 `cost.ts`에서 읽기만 한다.)
- `settled.result.usage.thoughtsTokens`와 `outputTokens`로 사고 소진을 판별한다.

### 분류 (`cappedReason`, 새 선택 필드)
| 값 | 조건 | 안내 문구 방향 |
|---|---|---|
| `balance` | 잘림 + `ctx.maxOutputTokens < PER_REQUEST_MAX_OUTPUT_TOKENS` | 기존 "토큰이 모두 소진됐어요 / 남은 토큰 범위까지만 응답했어요" 유지 |
| `thinking` | 잘림 + 잔액 한도 아님 + `thoughtsTokens >= outputTokens` (사고량이 보이는 응답 이상) | "응답을 준비하다 길이 제한에 닿았어요. 잔액은 충분해요. 같은 요청을 다시 보내거나 요청을 나눠 보내세요" |
| `request_limit` | 잘림 + 잔액 한도 아님 + 그 외 | "한 번에 낼 수 있는 길이에 닿아 여기까지만 응답했어요. 잔액은 충분해요. '이어서 써줘'로 이어갈 수 있어요" |

- `wasCapped`는 그대로 두고 `cappedReason`만 추가한다(`ChatResult` in `chat-result.ts`). 이전 필드를 쓰는 곳이 깨지지 않는다.
- 분류 함수는 `chat-result.ts` 또는 `lib/ai/` 안 새 파일의 순수 함수로 두어 `chat.ts`·`document-plan.ts`가 공유한다.
- 사고 토큰이 보고되지 않으면(`null`) `thinking` 판정을 하지 않고 `request_limit`으로 간다.
- `thinking` 판정 기준(`thoughts >= output`)은 임시 휴리스틱이다. 관측 데이터가 쌓이면 A-2에서 조정한다. 정책이 아니라 안내 문구 선택일 뿐이라 차감·상한에는 영향이 없다.

### 변경 범위
| 파일 | 내용 |
|---|---|
| `lib/ai/chat-result.ts` | `cappedReason` 타입·필드, 원인별 문구 상수, 분류 함수 |
| `lib/ai/chat.ts` | `wasCapped` 옆에 `cappedReason` 계산해 반환 |
| `lib/ai/document-plan.ts` | 82·87행 두 곳 동일 처리 |
| `AiPanel.tsx` | 토스트를 원인별 문구로 (`wasCapped` 시 `cappedReason` 사용) |
| `ChatMessageBubble.tsx` | 제목·본문을 원인별로, `AiPanel` 메시지 상태에 `cappedReason` 전달 |
| 테스트 | `tests/ai/chat.test.ts`, `document-plan-generation.test.ts` 기대값 추가, 분류 함수 단위 테스트 |

건드리지 않는 것: `cost.ts`, `paid-generation.ts`, `providers/gemini.ts`, 차감 로직, `thinkingConfig`.

### 검증
- 단위 테스트로 세 분류(잔액 한도 / 사고 우세 / 요청당 상한)와 사고 토큰 미보고 케이스를 확인한다.
- `chat.test.ts`: 잔액이 충분할 때(`ctx.maxOutputTokens === 2048`) 잘림이면 "모두 소진" 문구가 나오지 않는다. 잔액이 적을 때 잘림이면 기존 문구가 유지된다.
- 브라우저 미리보기에서 fixture 응답으로 말풍선 문구를 확인한다(실키 없음).
- Phase 17 성공 기준 1("잔액이 충분하면 '토큰 소진' 문구가 나오지 않는다")을 충족한다.

### 적용 상태 (2026-10-08, Phase 11과 겹치는 파일은 보류)
- **적용 (A-1 부분):** `chat-result.ts`(`CappedReason`·`classifyCappedReason`·`CAPPED_COPY`·`cappedReason` 필드), `document-plan.ts`(두 반환 경로), `ChatMessageBubble.tsx`(선택 prop `cappedReason`, 없으면 balance 문구), `tests/ai/document-plan-generation.test.ts`.
- **보류 (Phase 11 이후, 겹치는 파일):** `chat.ts:111`에서 `cappedReason` 계산해 반환, `AiPanel.tsx`에서 말풍선 prop·토스트(`CAPPED_COPY[...].toast`)에 연결, `tests/ai/chat.test.ts` 케이스. **이것이 끝나기 전에는 일반 대화 경로의 안내가 여전히 잔액 소진 문구다**(문서 기획 경로만 원인별로 나온다).

### 후속 (Phase 11 이후, 단계 A-2)
`PER_REQUEST_MAX_OUTPUT_TOKENS` 소폭 상향, 관측 로그(`wasCapped`·`cappedReason`·사고 비율), `thinking` 판정 기준 조정. 그 뒤 단계 B(`T/B`).

## 단계 A-2 실행 기록 (2026-10-23, Phase 17-03 / bug-plan 보강 + bug-execute)

- **A-1 완료 확인:** 원인별 안내(`classifyCappedReason`·`CAPPED_COPY`)는 chat 경로와 문서 기획 경로 모두 연결·테스트됐다(`tests/ai/capped-reason.test.ts`, `capped-ux.test.ts`). 잔액이 충분한 잘림은 소진 문구를 쓰지 않는다.
- **상향폭 확정 (사용자, 2026-10-23):** `PER_REQUEST_MAX_OUTPUT_TOKENS` 2048 -> **4096**. BYOK 상한 8192와 `thinkingBudget`(미설정)은 그대로다. 근거: BUG-07 라이브 관측에서 사고 토큰이 2048의 약 96%(1964)를 먹어 본문 80토큰만 남았다. 4096이면 같은 사고량에서도 본문 여유가 생기고, 서비스 상한이 BYOK(8192) 아래에 머문다.
- **적용:** `lib/ai/cost.ts` 상수 변경. 분류 경계(`maxOutputTokens < 상한` = balance)는 상수 참조라 코드 변경 없음. 테스트의 상한 고정값(2048)은 4096으로, 독립 비용 계산 사례(`candidatesTokenCount: 2048`)는 그대로 둔다.
- **관측 로그(단계 A-2 나머지):** 17-03 Task 2에서 `paid-generation.ts` 공통 성공 경로에 추가한다.
- **남은 일:** 실키 효과 확인은 17-06 수동 관측 항목. 단계 B(T/B 분리)는 이후 단계이며 그때 4096은 재조정 대상이다. 상태: 단계 A 구현 완료, 실키 검증 대기(`bug-complete`는 17-06 관측 후).

## 증상

`maxOutputTokens`는 Gemini에서 "사고 토큰 + 본문 토큰"의 합계에 적용된다. 사고가 길면 본문이 그만큼 짧아지거나 아예 잘릴 수 있다(`finishReason: max_tokens`).

## 측정 (2026-09-18, lite, 한국어 지문 3개) — 참고용, 대표성 낮음

| 입력 토큰(보고) | 출력 토큰(보고) | 사고 토큰(보고) |
|---|---|---|
| 90 | 11 | 241 |
| 98 | 7 | 245 |
| 209 | 6 | 246 |

이 측정은 `maxOutputTokens: 256`으로 강제한 임시 실험 3건뿐이며, 실제 서비스에서는 잔액에 따라 훨씬 큰 상한(최대 2048)이 걸린다. KB 멘션이 포함된 정상적인 생성 트래픽에서 사고 토큰이 얼마나 쓰이는지는 별도로 관측된 바 없다.

## 결정 보류 사유 (2026-09-22 사용자 논의)

사고 예산(`thinkingConfig.thinkingBudget`)을 인위적으로 줄이면 비용/잘림은 줄지만 문체 일관성·설정 반영 같은 생성 품질이 나빠질 수 있다. 실사용 데이터 없이 지금 트레이드오프를 판단하지 않기로 하고, 다음 관찰 후 재논의하기로 함:
- 실사용에서 `wasCapped`(잘림) 발생 빈도
- 사고 예산을 줄였을 때 실제 품질 차이 (A/B 비교 필요)

## 해결 방향 후보 (미확정)

- 사고 예산을 고정값(예: 512)으로 제한해 본문 공간을 확보 — 품질 영향 미검증.
- 상한 자체를 올려서(잔액이 허용하는 한) 사고+본문 모두 여유를 주는 방식 — 차감액이 커지는 부작용.
- 현행 유지 — 관찰만 계속.

- **후보 4 (2026-10-03 논의, 유력): 사고 몫과 본문 몫 분리.**
  - 사고 상한 `T`와 본문 보장 몫 `B`를 따로 두고 `maxOutputTokens = T + B`로 계산한다. API에는 별도 본문 상한 파라미터가 없으므로 `T`는 Gemini `thinkingBudget`(2.5 계열)/`thinkingLevel`(3 계열)로 묶고, 합계 상한으로 본문 `B`를 확보한다.
  - 잔액이 `T + B`보다 적으면 `B`를 먼저 보장하고 남는 만큼만 `T`로 준다(사고가 잔액 전부를 먹는 경우 방지).
  - `T`는 코드 상수가 아니라 설정값으로 둔다. 문체·설정 반영 품질 영향은 키가 있는 환경에서 A/B로 조정한다(기존 보류 사유 유지).
  - 제공사별 번역: Gemini는 위와 같음, Anthropic 구형은 `budget_tokens`(최신 모델은 `effort`만), OpenAI는 숫자 상한 없이 `reasoning_effort` 수준으로만 가능 → 어댑터별 번역 필요.
  - 차감은 현행처럼 `candidates + thoughts` 합산 유지(`lib/ai/cost.ts:37`), 변경 지점은 `lib/ai/cost.ts` 상한 계산과 `lib/ai/providers/gemini.ts` `config`.
  - 사고가 `T`에 닿은 것은 잘림이 아니므로 "토큰이 모두 소진됐어요" 안내는 본문 `B`나 잔액 한도에 닿은 경우로 한정(Phase 17 성공 기준 1과 연결).
  - 확인 필요: 사용 모델 ID별 `thinkingBudget`/`thinkingLevel` 지원과 예산이 엄격한 상한인지, 최소 사고량(끌 수 없는 모델)이 있는지.

## 후보 5: 작가 조절형 사고·본문 한도 (2026-10-07 제안, 미확정)

> 제안 배경: 2026-09-19 Phase 9 옛 CONTEXT(삭제본, `git show b908bba^:.planning/phases/09-openai-anthropic-adapters-pricing/09-CONTEXT.md`)의 결정 D-11(사고 끔/최소)·D-12(사고 토큰 출력 단가 차감)·D-05~D-09(비용 표시)가 현행 Phase 9 CONTEXT(2026-09-22)에서 빠졌다. 추적 결과 D-12(차감)는 구현됨, D-11(사고 끔/최소)과 D-07(글자수 기준 비용 표시)은 코드·문서 어디에도 없다. 이를 한 기능으로 묶는 안이다. 결정된 바 없다.

### 구조
- **사고 강도 = 단계식** (끔 / 낮음 / 보통 / 높음). 어댑터가 제공자별 값으로 번역한다. 기본값은 "끔" 또는 모델이 허용하는 최소(= 옛 D-11).
- **본문 한도 = 게이지 슬라이더.** 후보 4의 본문 보장 몫 `B`를 작가가 정한다. 모든 제공자에서 호출 상한으로 지킬 수 있다.
- 호출 상한 `maxOutputTokens = B + T(단계)`. 잔액이 부족하면 `B`를 먼저 보장하고 남는 만큼만 `T`(후보 4와 동일).
- **비용 표시:** 설정이 바뀔 때마다 "최대 N토큰까지 차감"을 보인다(옛 D-07의 글자수 환산 대신 상한 기준). 차감은 현행처럼 실사용량 합산(`candidates + thoughts`), 사고 토큰은 출력 단가(= 옛 D-12, 구현 완료).

### 사고 토큰을 슬라이더로 하지 않는 이유
세 제공자가 지원하는 조절 방식이 달라 "한도를 지킨다"고 약속할 수 있는 단일 UI가 단계식뿐이다.
- Anthropic: `budget_tokens`로 토큰 수 지정 가능하나 최소값 제약이 있고 `max_tokens`보다 작아야 한다. 최신 모델은 `effort`만 지원한다는 기록이 있다(위 후보 4).
- Gemini: 2.5 계열 `thinkingBudget`(토큰 수), 3 계열 `thinkingLevel`(단계). 모델 세대별로 다르다.
- OpenAI: `reasoning_effort` 단계만 있고 사고 토큰 상한 파라미터가 없다. 전체 `max_output_tokens`만 걸 수 있다.
→ 사고 토큰 슬라이더는 OpenAI에서 "대략의 희망치"일 뿐 한도가 아니다.

### 해결 범위 대응 (옛 Phase 9 결정)
| 옛 결정 | 내용 | 후보 5에서 | 현재 상태 |
|---|---|---|---|
| D-11 | 사고 끔/최소 | 단계 "끔"을 기본값으로 | 미구현 (`lib/`에 `thinkingConfig`·reasoning 설정 없음) |
| D-12 | 사고 토큰 출력 단가 차감 | 그대로 유지 | 구현됨 (`fixed/08-04`) |
| D-05~D-09 | 비용 표시(모델별 단가, 글자수 기준) | "최대 차감 N토큰" 표시로 대체 | 글자수 기준 미구현, 토큰 기준 예시 표시만 있음(Haiku 조사 기준, 미검증) |

### 주의 · 미확인
- **새 기능 규모**다. 버그 수정이 아니라 별도 phase(또는 Phase 17 이후 backlog)로 다룰지 결정이 필요하다. 9/19 문서가 이미 "별도 페이즈"로 미뤘다.
- 후보 4와 마찬가지로 **관측 → 실키 A/B** 가 선행 조건이다. 사고를 끄면 문체·설정 반영 품질이 떨어질 수 있다는 보류 사유(2026-09-22)는 유효하다.
- **F만 먼저**: 사고 "끔/최소" 기본값은 UI 없이 어댑터 설정만으로 넣을 수 있다. 다만 후보 4의 품질 우려와 같으므로 이것도 사용자 결정이 필요하다.
- 모델별로 사고를 끌 수 있는지, 끌 수 없는 모델의 최소 사고량이 얼마인지는 미확인이다(리서치 필요, 담당 모델은 Haiku 지정).
- 계정 기본값 저장 위치(`/studio/settings/ai-providers`, 현행 Phase 9 D-04)와 BYOK 경로 적용 여부(위 결정 필요 3번)가 함께 걸린다.
- 관련 별도 건(이 기능과 무관, 미문서화): 서비스 키 없는 제공자 모델이 목록에 노출됨(옛 D-03), 기본 모델 대체 시 패널 안내 없음(옛 D-10c). 둘 다 Haiku 조사 기준이며 코드 직접 확인은 아직 안 했다.

## 2026-10-03 정적 검사 · 리서치 기록 (gpt-6-luna, 읽기 전용, 실키 없음)

- 정적 검사: `thinkingConfig` 미설정(`gemini.ts:75`), 상한은 `min(잔액 환산, 2048)`(`cost.ts:23`), 사고 토큰 차감은 정상(회귀 없음, `cost.ts:37`), `wasCapped`·사고 비율을 남기는 운영 로그는 없음(추가 위치: `paid-generation.ts` 정산 후 성공 반환 전).
- 업계 조사: Gemini·OpenAI는 `max` 상한에 사고 토큰이 포함되고 상한에 닿아 잘려도 사고 토큰은 청구된다. 취소 요청의 청구 면제는 공통 정책 없음(실제 `usage` 기준 정산이 안전). 생성 후 잔액만큼만 공개하고 잠금 해제하는 선례는 확인되지 못함.
- 별도 정책 아이디어(이 버그 범위 밖, backlog 후보): "끝까지 생성 후 잔액만큼 부분 공개 + 타임아웃 + 스트리밍". 주의점: 미결제 생성 비용 서비스 부담(최소 잔액 기준 필요), 잠긴 부분 서버 보관, `[DOCUMENT]` 저장·초안 삽입 차단, 08-06 지갑 lease와 차감 흐름 변경.
- 이 장치에는 키가 없어 코드 구현·실사용 관측은 보류. 키가 있는 환경에서 관측 로그 추가 → 후보 4 적용·조정 순으로 진행.

## Phase 15 BUG-07에서 넘어온 항목 (2026-12-22)
BUG-07(재생성 잘림 안내)은 `.planning/fixed/15-11 재생성 응답 잘림 안내 수정.md`로 닫았다. 단계 B에서 다음을 함께 본다.
- 재생성은 문서 전체를 다시 쓰므로, 본문 보장 몫이 문서 전체 길이를 담아야 한다.
- 상한 4096에서 재생성 5회 이상의 성공·실패 비율을 기록한다. 현재는 정상 잔액에서 2회 시도, 2회 성공만 확인했다.
