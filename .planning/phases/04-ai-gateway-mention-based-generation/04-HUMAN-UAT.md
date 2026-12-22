---
status: complete
phase: 04-ai-gateway-mention-based-generation
source: [04-VERIFICATION.md]
started: 2026-08-30T07:15:00.000Z
updated: 2026-12-22T11:50:00.000Z
---

## Current Test

[3번 재검증 PASS(2026-12-22), 2번 skipped, 04-12는 전 항목 PASS·사용자 승인(2026-12-22)]

## Tests

### 1. Live Gemini generation round-trip with a real GEMINI_API_KEY
expected: Clicking 생성하기 with mentions/preset/style/genre selected produces a real, non-mock generated Korean prose preview (not "(mock) 생성된 본문") within GenerationPreview, matching the composed system instruction/context.
result: PASS (2026-10-02, 브라우저 실사용 계정 "버그 재현용 작품" 1화) — 실제 Gemini 3.5 Flash 호출로 한국어 본문 생성 확인(mock 문구 아님). 단, UI가 GenerationPreview 방식에서 AI 어시스턴트 채팅 방식으로 바뀌어 있어 채팅 응답/"본문 초안"/"본문에 삽입하기" 기준으로 확인함.

### 2. Live token-cost estimate accuracy
expected: The "예상 토큰" value shown in AiPanel updates ~500ms after changing model tier/genre/preset/style/mentions, and reflects Gemini's real countTokens response for the actual composed prompt (not the mock's fixed 10).
result: skipped
reason: "해당 UI 소멸 — AiPanel의 '예상 토큰'(countTokens, 500ms 갱신)은 현재 '입력 1,000 + 출력 1,000 토큰 기준 약 N 지갑 토큰'이라는 고정 예시 문구(AiPanel.tsx exampleCost)로 대체됨. 후속은 .planning/seeds/SEED-002-streaming-token-usage.md (실시간 토큰 표시)로 이관. a(countTokens 사전 추정)는 하지 않기로 결정."

### 3. Wallet debit against a real balance after a real Gemini call
expected: After a live generation completes, the wallet balance decreases by computeDebitAmount()'s value computed from the REAL response.usageMetadata (promptTokenCount/candidatesTokenCount), and a ledger_entries row is created with reference_type='ai_generation'.
result: PARTIAL (2026-10-02) — 원장 생성·차감·잔액 감소(ai_generation, -2 x3)는 확인. 실제 usageMetadata 대비 차감액 대조는 미완: 사용량(입력/출력/thoughts 토큰)이 어디에도 저장되지 않아 사후 대조 불가, 직접 호출 대조는 Gemini 503으로 실패. SEED-002(스트리밍 + 최종 usageMetadata 저장) 구현 후 재검증.

### 4. Low-balance / balance-exhausted banner with a real generation call
expected: With a near-zero or zero wallet balance, clicking 생성하기 either (a) shows the "보유 토큰을 모두 사용해서 생성할 수 없어요" error with no Gemini call made (balance already 0), or (b) completes a real but token-capped generation and GenerationPreview shows the "토큰이 모두 소진됐어요 / 남은 토큰 범위까지만 생성됐어요." banner.
result: PASS (2026-10-02) — 지갑 잔액을 apply_wallet_delta(UAT_ADJUST)로 조작해 검증 후 원래 값(10958)으로 복구. (a) 잔액 0: "보유 토큰을 모두 사용해서 대화할 수 없어요." 오류 표시(문구가 "생성할"→"대화할"로 변경됨), Gemini 호출·ai_generation 원장 행 없음. (b) 잔액 1: 실제 호출이 토큰 상한으로 잘려 "토큰이 모두 소진됐어요 / 남은 토큰 범위까지만 응답했어요." 배너 표시, 원장에 ai_generation -1(잔액 0). 중간에 Gemini 503 1회(차감 없음) 후 재시도로 성공.

### 5. Regeneration with free-text feedback against a real Gemini call
expected: Typing feedback (e.g. "더 짧게") in GenerationPreview's free-text row and pressing Enter produces a NEW real generation whose content is visibly influenced by the feedback, replacing the old preview.
result: PASS (2026-10-02) — 채팅에서 "더 짧게, 세 문단으로 줄여줘." 입력 → 실제 Gemini 호출로 세 문단 분량의 새 본문 초안 생성(응답 문구에 요청 반영 언급). 첫 시도는 Gemini 503으로 실패했으나 "다시 시도"로 성공.

### 4-재검증. 잔액 부족 배너 (2026-10-08, 계정 새작가·서비스 키 Gemini 3.5 Flash)
result: PASS — 지갑을 apply_wallet_delta(UAT_ADJUST)로 1로 낮추고 챕터 AI 채팅을 보내자 실제 호출이 상한으로 잘려 "토큰이 모두 소진됐어요 / 남은 토큰 범위까지만 응답했어요." 배너와 토스트 "보유 토큰을 모두 사용해서 여기까지만 응답했어요."가 표시됨. 원장에 ai_generation -1(chapter:…) 기록. 잔액 10860으로 복구 후 같은 계정에서 긴 응답 요청은 정상 완료되어 배너 없음.
gap(16-UAT: 잔액이 충분한데 요청당 상한 2048에서 잘릴 때 '소진' 배너가 뜨는 문제)은 이번에 상한에 걸리는 응답을 만들지 못해 재현하지 못함 — 코드(lib/ai/chat.ts wasCapped) 기준으로는 여전히 열려 있음.

### 3-재검증. 실제 사용량 대비 차감액 (2026-12-22, 관리자 계정·서비스 키 Gemini 3.5 Flash)
result: PASS — `ai_usage` 입력 636 / 출력 29 / 추론 444 → 636×$1.50/M + 473×$9.00/M을 1400원/$·7원/토큰으로 환산하면 1.04, 올림 2. 원장 `ai_generation` -2, 잔액 50→48과 일치.

### 04-12 체크포인트 (2026-12-22, 브라우저 + 공유 DB)
result: PASS (전 항목 확인, 2026-12-22 사용자 승인)
- 1단계 PASS: 0026 RLS 일회용 DB 5/5. 공유 DB는 RLS 켜짐·anon 조회 불가 확인.
- 2단계 PASS: 자유형 입력칸 표시·숨김·값 유지. 요청 전달은 단위 테스트 194건.
- 3단계 PASS: ⚙ 기본 지시 읽기 전용, 추가 지시 저장·재열기·KB 편집기 공유, 초보자 비활성, Enter/Esc·포커스 복귀. 다른 작품 격리는 DB 테스트로만 확인. 저장·조회 실패 화면 PASS(요청 차단으로 재현): 조회 실패는 안내·`다시 불러오기`·저장 비활성, 연결 복구 뒤 다시 불러오기 성공. 저장 실패는 입력한 내용 유지·재시도 가능, 취소 후 다시 열면 기존 저장값 그대로.
- 4단계: 단위 테스트로 확인(2단계와 같은 묶음). 문서 생성·저장, 초안 삽입은 같은 날 PASS(`16-UAT.md` 3번, `17-UAT.md` 2026-12-22 절). 이때 찾은 표식 파싱 결함 BUG-06은 수정·재확인 완료(`.planning/fixed/04-06 답변 속 표식이 초안에 섞이는 문제 수정.md`).
- 5단계 PASS: 원장 없음(50/0), 서비스 대화 후 갱신(48/2), BYOK 문구·게이지 숨김, BYOK 대화 시 차감·원장 없음, 잔액 0 서비스 전송 차단(Gemini 호출 없음), 포커스 갱신(0/2), 조회 실패 문구와 다시 불러오기.
- 5단계 FAIL: 잔액 부족 차단 뒤와 BYOK→서비스 전환 뒤 게이지가 옛 잔액 유지 → BUG-05(`.planning/fixed/04-05 지갑 게이지 옛 잔액 표시 수정.md`). 수정 병합(`b293f65`) 뒤 같은 날 재확인 PASS: 차단 뒤 48→0, BYOK→서비스 전환 뒤 48.
- 5단계 PASS(재시도): 잔액 0에서 BYOK 대화 성공, 차감·원장 없음(새 BYOK 키, 09:12 UTC). 앞서 이전 키로는 120초 시간 초과 1회·503 등 연속 실패했으며, 키 등급 때문인지 일시적 과부하인지는 확정하지 못함.
- 5단계 PASS(추가): 템플릿 재생성 직후 게이지 43→40, 원장 -3과 일치(`17-UAT.md`).
- 5단계 PASS(안전 거부): Gemini 응답 자리에 임시 거부 결과를 넣어 확인(실제 모델의 거부가 아님). 27→26, 카드의 "보유 토큰 26"과 게이지 일치.
- 5단계 PASS(응답 유실): 첫 응답을 버리자 재조회로 28→27. 원장 -1과 `ai_usage` refused 1행의 요청 키 일치.
- 5단계 PASS(이미 처리됨): 같은 키로 다시 시도해도 추가 차감 없음. 화면 25, DB 28인 상태에서 다시 시도하자 게이지가 28로 갱신.
- BYOK 실패 카드(연결 불가)와 다시 시도는 실제 시간 초과·503으로 확인. 이후 문구를 키 쪽/우리 쪽 둘로 나눔(`41f9398`), 두 카드 모두 브라우저 확인(503은 임시 코드, 응답 유실은 요청 차단으로 재현).
- 정리: 흉내 거부로 빠진 3토큰은 UAT_ADJUST +3으로 복구(28), 임시 코드 삭제. 앞서 잔액은 UAT_ADJUST -48/+48 세 차례로 48 복구. 테스트 추가 지시 삭제.

### fixture UAT 준비 (2026-10-12 Reopen, 10-07 인계)
선택한 제공자의 실제 서버 키(GEMINI_API_KEY/OPENAI_API_KEY/ANTHROPIC_API_KEY)가 먼저 있어야 한다. 키가 없으면 해당 UAT는 "키 부재"로 pending이다. AI_PROVIDER_FIXTURE나 DECISION_FIXTURE로 이 조건을 우회하지 않는다.

## Summary

total: 5
passed: 4
issues: 0
pending: 0
skipped: 1
blocked: 0

## Gaps

- truth: "Clicking 생성하기 with mentions/preset/style/genre selected produces a real, non-mock generated Korean prose preview within GenerationPreview."
  status: fixed
  reason: "User reported: {\"error\":{\"code\":404,\"message\":\"This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.6-flash for the latest features and improvements. We recommend you to use the Interactions API.\",\"status\":\"NOT_FOUND\"}}"
  severity: blocker
  test: 1
  root_cause: "gemini-2.5-flash and gemini-2.5-pro are both 404 'no longer available to new users' on a freshly created (2026-08-31) AI Studio API key — Google restricts new keys to the 3.x model generation regardless of the models/pricing docs still listing 2.5 as GA. Verified via direct API calls: gemini-2.5-pro also 404s (not just flash); gemini-3.5-flash, gemini-3.5-flash-lite, gemini-3.1-flash-lite all work on this key; gemini-3.1-pro-preview exists (not 404) but 429s (quota exceeded) on the free tier — needs billing enabled on the same project (no new key needed) plus a code change to actually call it."
  artifacts:
    - path: "lib/ai/gemini.ts"
      issue: "MODEL_TIER_TO_ID mapped lite/pro to gemini-2.5-flash/gemini-2.5-pro, both retired for new keys"
    - path: "lib/ai/cost.ts"
      issue: "GEMINI_PRICING_USD_PER_MILLION hardcoded 2.5-flash/2.5-pro list pricing, now stale"
  missing:
    - "Repoint MODEL_TIER_TO_ID (lite, pro) at a model ID that actually works on the user's key — done: both now gemini-3.5-flash per user decision (unify to flash for the prototype; move pro to gemini-3.1-pro-preview once billing is enabled)"
    - "Update GEMINI_PRICING_USD_PER_MILLION to match whatever model is actually called, so computeDebitAmount()/computeMaxOutputTokens() don't drift from real Gemini billing"
  debug_session: ""
