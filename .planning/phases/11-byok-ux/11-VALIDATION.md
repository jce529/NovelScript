---
phase: 11
slug: byok-ux
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-10-01
---

# Phase 11 — Validation Strategy

> 실행 중 피드백 샘플링을 위한 페이즈별 검증 계약. `11-RESEARCH.md`의 Validation Architecture를 기준으로 한다.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.11 + Supabase DB integration + browser UAT |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `npx vitest run tests/ai/provider-errors.test.ts tests/ai/byok-generation.test.ts tests/ai/ai-usage.test.ts --no-file-parallelism` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | quick ~30초, full ~120초 |

---

## Sampling Rate

- **After every task commit:** 해당 task의 `<verify><automated>` 명령 실행
- **After every plan wave:** `npx vitest run tests/ai --no-file-parallelism`
- **Before `/gsd:verify-work`:** `npm test`, `npx tsc --noEmit`, `npm run lint`, `graphify update .`가 모두 통과해야 함
- **Max feedback latency:** 60초. 60초를 넘는 DB/full gate는 plan 또는 wave 종료 시 별도 실행

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 11-01-01 | 01 | 1 | COST-02 | T-11-01, T-11-02 | owner-only read, service-role-only write, prompt/response 컬럼 없음 | DB integration | `npx vitest run tests/ai/ai-usage-db.test.ts --no-file-parallelism` | ❌ W0 | ⬜ pending |
| 11-01-02 | 01 | 1 | BYOK-07, COST-02 | T-11-03 | KST `[start,end)` 집계, best-effort insert, 중복 1행 | unit | `npx vitest run tests/ai/ai-usage.test.ts --no-file-parallelism` | ❌ W0 | ⬜ pending |
| 11-01-03 | 01 | 1 | COST-02 | T-11-01 | 원격 migration 적용 뒤 RLS/grant/RPC 검증에서 skipped 0 | DB integration | `npx vitest run tests/ai/ai-usage-db.test.ts --no-file-parallelism` | ❌ W0 | ⬜ pending |
| 11-02-01 | 02 | 1 | BYOK-05 | T-11-04 | raw SDK error/message/key 비노출, allowlist 분류 | unit | `npx vitest run tests/ai/provider-errors.test.ts --no-file-parallelism` | ✅ extend | ⬜ pending |
| 11-02-02 | 02 | 1 | BYOK-05 | T-11-05 | OpenAI/Anthropic SDK 내부 자동 retry 0회 | unit | `npx vitest run tests/ai/provider-openai.test.ts tests/ai/provider-anthropic.test.ts tests/ai/provider-gemini.test.ts --no-file-parallelism` | ✅ extend | ⬜ pending |
| 11-03-01 | 03 | 2 | PROV-06, BYOK-06 | T-11-06, T-11-07 | 서버가 owner/provider/model/key 상태를 재도출하고 secret을 DTO/로그에 노출하지 않음 | lifecycle unit | `npx vitest run tests/ai/byok-generation.test.ts --no-file-parallelism` | ❌ W0 | ⬜ pending |
| 11-03-02 | 03 | 2 | BYOK-05 | T-11-08 | stale invalid-key 응답이 재등록된 새 key id를 failed 처리하지 않음 | DB/unit | `npx vitest run tests/ai/byok-generation.test.ts tests/ai/ai-usage-db.test.ts --no-file-parallelism` | ❌ W0 | ⬜ pending |
| 11-04-01 | 04 | 3 | BYOK-06, BYOK-09 | T-11-06 | 잔액 0 BYOK 성공, wallet read/cap/debit/RPC 0회, BYOK 8192/서비스 2048 | lifecycle unit | `npx vitest run tests/ai/byok-generation.test.ts tests/ai/paid-generation.test.ts --no-file-parallelism` | ❌ W0 / ✅ extend | ⬜ pending |
| 11-04-02 | 04 | 3 | COST-02 | T-11-02, T-11-03 | 성공·보고된 거절만 기록하고 기록 실패는 생성을 막지 않음 | lifecycle unit | `npx vitest run tests/ai/ai-usage.test.ts tests/ai/paid-generation.test.ts --no-file-parallelism` | ❌ W0 / ✅ extend | ⬜ pending |
| 11-05-01 | 05 | 4 | PROV-06, BYOK-05, BYOK-06 | T-11-06, T-11-07 | chat action이 클라이언트 keySource를 신뢰하지 않고 unavailable BYOK는 provider 호출 전 중단 | action unit | `npx vitest run tests/ai/chat-action.test.ts tests/ai/byok-generation.test.ts --no-file-parallelism` | ✅ extend / ❌ W0 | ⬜ pending |
| 11-05-02 | 05 | 4 | COST-02, BYOK-09 | T-11-03 | chat/document plan/regeneration 모두 공통 route/preflight/settle과 usage refs 사용 | integration unit | `npx vitest run tests/ai/document-regenerate.test.ts tests/ai/paid-generation.test.ts tests/ai/ai-usage.test.ts --no-file-parallelism` | ✅ extend / ❌ W0 | ⬜ pending |
| 11-06-01 | 06 | 5 | BYOK-05, BYOK-08 | T-11-04 | 네 실패 문구가 정제된 kind에서만 생성되고 invalid만 설정 링크를 제공 | component/unit | `npx vitest run tests/ai/chat-request-lifecycle.test.ts tests/ai/ai-panel-notice.test.ts --no-file-parallelism` | ✅ extend | ⬜ pending |
| 11-06-02 | 06 | 5 | PROV-06, BYOK-08 | T-11-07 | 명시 동의 전 전송 없음, 동일 idempotency snapshot, 취소 초기 focus | component/unit | `npx vitest run tests/ai/ai-panel-model.test.ts tests/ai/ai-panel-notice.test.ts tests/ai/chat-action.test.ts --no-file-parallelism` | ✅ extend | ⬜ pending |
| 11-07-01 | 07 | 2 | BYOK-07 | T-11-01, T-11-09 | 서버 DAL이 owner-scoped 최소 DTO만 반환하고 조회 실패를 카드 오류 값으로 격리 | unit | `npx vitest run tests/ai/ai-usage.test.ts tests/ai/byok-settings-ui.test.ts --no-file-parallelism` | ❌ W0 / ✅ extend | ⬜ pending |
| 11-07-02 | 07 | 2 | BYOK-07 | T-11-09 | 등록·failed 카드에만 KST 합계/정렬 상세를 표시하고 금액은 렌더하지 않음 | component/unit | `npx vitest run tests/ai/byok-settings-ui.test.ts --no-file-parallelism` | ✅ extend | ⬜ pending |
| 11-08-01 | 08 | 6 | PROV-06, BYOK-05~09, COST-02 | T-11-01~T-11-09 | 전 요구사항 자동 회귀 및 비밀/원문 누출 정적 게이트 | full suite | `npm test && npx tsc --noEmit && npm run lint` | ✅ | ⬜ pending |
| 11-08-02 | 08 | 6 | PROV-06, BYOK-05~09, COST-02 | T-11-04, T-11-07, T-11-09 | 실제 브라우저에서 focus/alert/retry/동의/0잔액/mobile을 확인 | browser UAT | `npx vitest run tests/ai --no-file-parallelism` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/ai/byok-generation.test.ts` — PROV-06, BYOK-05, BYOK-06, BYOK-09 lifecycle 계약
- [ ] `tests/ai/ai-usage.test.ts` — COST-02 insert/idempotency/best-effort 및 BYOK-07 KST 집계 계약
- [ ] `tests/ai/ai-usage-db.test.ts` — schema/RLS/grant/unique/FK/index/comment/conditional RPC 계약
- [ ] 기존 `tests/ai/provider-errors.test.ts`, `tests/ai/chat-action.test.ts`, `tests/ai/paid-generation.test.ts`, `tests/ai/document-regenerate.test.ts`, `tests/ai/ai-panel-model.test.ts`, `tests/ai/ai-panel-notice.test.ts`, `tests/ai/byok-settings-ui.test.ts`에 Phase 11 회귀 케이스 추가

새 테스트 프레임워크나 패키지는 필요하지 않다. 각 구현 task가 `tdd="true"`로 해당 계약을 먼저 실패시키고 같은 task 안에서 green으로 만든다.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 대체 동의 카드의 정확한 문구, `role="alert"`, [취소] 초기 focus, 버튼 없이 전송 없음 | PROV-06 | 실제 브라우저 focus 이동과 Server Action 전송 유무 확인 필요 | 삭제/failed BYOK를 선택한 채 전송 → 카드 확인 → Enter/Space로 취소 → 다시 열어 명시 버튼으로만 서비스 키 전송 |
| 네 실패 카드의 버튼·focus·새로고침 후 피커 상태 | BYOK-05 | provider fixture와 브라우저 라우트 refresh 상호작용 | invalid/rate/credit/unavailable fixture별 전송 후 문구와 focus, invalid만 피커에서 사라지는지 확인 |
| 잔액 0 계정의 BYOK 실제 호출과 원장 0행 | BYOK-06 | 실제 DB 계정·벤더 키·원장 관측 필요 | 잔액 0 테스트 작가 + 유효 BYOK로 성공 호출 후 ledger_entries에 해당 idempotency 행이 없는지 조회 |
| 모델 선택 전환 시 비용 표시/안내와 8192 smoke | BYOK-08, BYOK-09 | 실제 picker/벤더 request shape 확인 | 서비스↔BYOK 전환 시 즉시 문구 교체, 세 provider smoke에서 max output 파라미터 확인 |
| 설정 카드 desktop/mobile, empty/error/failed 상태, keyboard toggle | BYOK-07 | 반응형 wrap·ARIA 토글·시각 계층 확인 | 3개 제공자 카드에서 합계/상세 정렬·빈 상태·오류 상태를 375px/desktop에서 확인 |
| 세 제공자 실제 error shape 보조 probe | BYOK-05 | credit/rate 상황은 안정적 재현이 어려움 | 비밀을 출력하지 않는 probe로 성공/401과 가능한 live shape를 확인하고, 재현 불가 항목은 structured fixture를 주 증거로 기록 |

## 11-12 실행 결과 (2026-12-22)

**환경:** 별도 worktree 서버(`localhost:3110`, HEAD `b293f65`), 일회용 DB, 시험용 작가 계정. 제공자는 로컬 가짜 서버로 대신했다. 실제 SDK 어댑터와 오류 분류 코드는 그대로 거치지만 **실제 벤더 응답은 아니다.** 주소 변경 등 임시 코드는 커밋하지 않고 지웠다.

기대 문구는 커밋 `41f9398` 이후의 `11-UI-SPEC.md` 표를 따랐다. 아래의 "제공자 호출 횟수"는 가짜 서버의 수신 기록이다.

### Task 1 — 실DB·자동 게이트

| 게이트 | 결과 |
|---|---|
| 일회용 DB 회귀 (`byok-db`, `ai-usage-db`, `ai-service-settlement.database`, `paid-generation-lock.database`, `byok-generation-lock.database`, `chat.test.ts`) | 6 files / 61 tests 통과, failed 0, skipped 0 (byok-db 14, settlement 12 포함) |
| unit 전체 | 285 files / 4621 tests 통과 |
| `next typegen` + `tsc --noEmit` | 통과 |
| `eslint . --max-warnings=0` | **실패** — 오류 2, 경고 2. 모두 Phase 10·11 밖의 기존 파일: `components/moderation/suspension-notice.tsx:65,118`(set-state-in-effect), `scripts/flow-spine.mjs:217`, `tests/author/subscriptions.test.ts:30` |

신규 0원 사용은 원장 0행·usage 1행, 양수 비용은 차감 1회, 동시 요청 1회 차감, 실패 시 롤백, 권한 거부, 과거 이력 보존이 settlement 테스트에서 확인됐다.

### Task 2 — 브라우저 (2026-10-09에 남은 항목)

| 항목 | 판정 | 확인한 내용 |
|---|---|---|
| UAT-3 채팅 `rate_limited` / `credit_exhausted` / `unavailable` | **PASS** | OpenAI BYOK로 429 / 429(잔액 소진) / 503을 각각 받음. 문구가 표와 일치, `role=alert`, `다시 시도`에 포커스, 키 상태와 모델 유지. 전송 1회당 제공자 호출 1회로 자동 재시도와 서비스 키 전환 없음. 404와 400도 표와 일치. 총괄 세션이 확인한 채팅 503과도 같은 결과 |
| UAT-3 문서 재생성 모달 | **PASS** | 같은 5종이 `role=alert` 배너로 표시되고 각 1회 호출. 제목과 본문이 구두점 없이 한 줄로 이어져 읽기가 조금 불편하다(관찰) |
| UAT-4 모달: 동의 전·취소·재열기 | **PASS** | 동의 전 서비스 호출 0회, 잔액·원장 불변. 취소하면 추가 호출 0회. 닫았다 열면 동의 카드가 사라짐 |
| UAT-4 모달: 동의 후 | **PASS** | 첫 시도와 같은 요청 키 `842fd4ec…`에 동의 표시가 붙어 서비스 키로 1회 호출, 잔액 998 → 997, 원장 1행의 `reference_id`와 usage 키 일치. 이름 중복으로 저장만 실패한 뒤 다시 저장해도 AI 재호출과 추가 차감이 없었고 문서가 저장됨 |
| UAT-4 모달: 초기 포커스·`role=alert` | **FAIL → 수정 후 PASS** (`c9b4e16`) | 포커스가 템플릿 선택 상자에 남고 `role=alert`가 없음 → BUG-05 |
| UAT-4 대체 후보 | **FAIL → 수정 후 PASS** (`79ece7d`) | 서비스 키가 없는 OpenAI도 서비스 키로 보낼 수 있다고 권함(채팅·모달). 호출·차감은 0 → BUG-06 |
| UAT-5 error 상태 | **PASS** | 조회 실패를 흉내 내자 카드마다 `role=alert` "사용량을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.", 다시 확인·삭제는 계속 동작 |
| UAT-5 정렬 | **PASS** | 5회 → 2회 내림차순, 3회 동률은 Claude Haiku 4.5 → Sonnet 5 모델명 순. 토글은 키보드로 동작 |
| UAT-6 375px 줄바꿈 | **PASS** | 채팅 실패 카드, 채팅 동의 카드, 모달 동의 카드에서 가로 스크롤 0, 카드 밖으로 넘친 요소 0. 버튼과 링크가 잘리지 않고 줄바꿈됨 |

기존에 PASS였던 UAT-1·2, `invalid_key`, 채팅 대체 동의, connected/failed/empty 카드는 다시 판정하지 않았다.

**버그 3건 수정 뒤 재검증 (2026-12-22):** unit 286파일 4631/4631, 같은 일회용 DB 6파일 61/61(skip 0), tsc와 변경 파일 eslint 통과. 브라우저는 데스크톱 폭에서 키 관리 카드, 채팅 카드, 모달을 다시 확인했다. 전체 lint와 라이브 프로브는 다시 실행하지 않았고, 새 '후보 없음' 카드는 375px에서 확인하지 않았다.

**한계:** 실제 벤더의 한도 초과·잔액 소진·장애 응답은 확인하지 못했다. 일회용 DB에는 시험 사용자 `uat-byok-p10p11@novelscript.test`와 작품 1개가 남아 있다. 잠긴 기본 폴더와 추가만 되는 원장 규칙 때문에 지워지지 않아 우회하지 않았다. 가짜 키와 usage 행은 지웠다.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s for task-level commands
- [ ] DB gate passes with skipped 0 after `supabase db push`
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-12-22 — 라이브 프로브 미실행과 범위 밖 lint 실패를 알린 상태에서 사용자가 승인했다.
