---
name: jev-model-routing
description: GSD 워크플로우에서 에이전트 역할·plan·task를 어떤 모델(Claude Opus/Sonnet/Haiku, GPT 6.1 Sol/6 Sol/6 Luna/5.6 Terra/5.6 Luna, Gemini 4 Neon/Hydrogen)에 배정할지 Jev로 분류해 정한다. plan-phase·execute-phase·quick·bug-execute 등 모델을 고르는 모든 순간, 또는 "모델 배정", "어떤 모델로 돌릴까", "토큰 아끼면서" 같은 요청에 사용한다.
---

# Jev 기반 GSD 모델 라우팅

> 이 문서가 규칙의 원본이다. `.claude/skills/`·`.codex/skills/`의 같은 이름 스킬은 이 문서를 가리키는 포인터만 둔다(bug-* 스킬과 같은 구조).

## 목적과 원칙

GSD가 일을 나눌 때마다 **"이 일을 통과시킬 수 있는 가장 싼 모델"**을 고른다. 정확성은 모델을 올려서가 아니라 **싼 모델 + 검증 + 한 단계 에스컬레이션**으로 지킨다.

1. **판단은 Jev, 결정은 표.** Jev는 작업의 *성질*(복잡도·위험도·문맥 의존)만 확률로 분류한다. 모델 선택은 아래 고정 표가 한다. Jev에게 "어느 모델?"을 직접 묻지 않는다 — 모델 능력은 Jev가 모르는 우리 쪽 사실이다.
2. **싸게 시작, 실패하면 한 칸 위로.** 같은 모델 재시도는 1회, 그다음은 한 티어 위. 처음부터 최상위를 쓰는 건 위험도 high일 때만.
3. **작성자와 검증자는 다른 계열.** 계열은 Claude·GPT·Gemini(agy) 셋이다. Gemini나 GPT가 쓰면 Claude가, Claude가 쓰면 Gemini(안 되면 GPT)가 검증한다. 같은 계열의 같은 실수를 같이 놓치는 걸 줄인다.
4. **Jev 호출은 plan 단위로 묶는다.** task마다 따로 부르지 않는다(배치 호출). 결정은 plan frontmatter에 박아 재호출하지 않는다.
5. **불확실하면 높은 쪽.** Jev가 `review`(확신 부족)로 돌려준 축은 상위 두 후보 중 높은 쪽을 쓴다. 단, 이 규칙은 비용이 아니라 정확도를 위한 안전장치라 한 칸 이상 올리지 않는다.
6. **측정한 것만 믿는다.** 아래 티어 표는 가설이다. 로그(§9)로 보정하기 전까지 고정 사실처럼 쓰지 않는다.

## 1. 모델 카탈로그와 티어

| 티어 | 의미 | Claude (Agent `model`) | GPT (Codex `-m`) |
|---|---|---|---|
| T4 | 최상위 추론 | `opus` | GPT 6.1 Sol |
| T3 | 강함 | `sonnet` | GPT 6 Sol |
| T2 | 중간 | — | GPT 5.6 Terra |
| T1 | 가벼움 | `haiku` | GPT 6 Luna |
| T0 | 최경량·기계적 작업 | — | GPT 5.6 Luna |

- **티어 배치는 이름·세대에서 추정한 가설이다** (Sol > Terra > Luna, 6.1 > 6 > 5.6). 실제 격차는 §9 로그로 보정한다.
- **Codex 모델 ID를 추측하지 않는다.** `gpt-6-sol`, `gpt-6-luna`는 이 레포에서 쓰는 값이고, `6.1 Sol`·`5.6 Terra/Luna`의 정확한 ID는 최초 1회 `codex exec --help`/모델 목록으로 확인해 `.planning/model-routing/models.md`에 적어 둔다. 지원하지 않는 ID면 임의 대체하지 말고 사용자에게 묻는다(AGENTS.md "외부 AI 호출 시 모델 명시").
- **Antigravity 채널 (2026-11-02 추가 · 2026-11-16 자동 배정 편입 · 2026-12-12 Argon/Flash 퇴역으로 Neon/Hydrogen 교체, Gemini 4 Neon / Hydrogen)**: Claude·GPT와 별개의 세 번째 계열이며, **자족적인 작업의 1순위 채널**이다(사용자 결정 2026-11-16: Claude·GPT 토큰 절약). 티어 매핑은 `models.md`의 agy 표를 따른다(T4 `gemini-4-neon-high`, T3 `gemini-4-neon-medium`, T2 `gemini-4-neon-low`, T1 `gemini-4-hydrogen-medium`, T0 `gemini-4-hydrogen-low`, 모두 가설. 근거는 agy changelog뿐이다).
  - **작성자·검증자 계열 규칙 (원칙 3)**: Gemini가 작성하면 검증자는 Claude(안 되면 GPT), Gemini가 검증하면 작성자는 Claude 또는 GPT로 둔다. Gemini끼리 작성·검증하지 않는다.
  - **호출**: 읽기 전용(계획·조사·검증)은 `agy -p "<프롬프트>" --model <ID> --mode plan --output-format text --print-timeout <상한>`. 파일 수정(구현)만 `--mode accept-edits`로 하고 `--add-dir`로 범위를 좁힌다. `--dangerously-skip-permissions`는 쓰지 않는다. 추론 강도는 모델 ID 접미사에 있으므로 `--effort`는 붙이지 않는다. 프롬프트에 수정 허용 파일 목록을 명시하고 끝난 뒤 `git status`로 범위 밖 변경이 없는지 확인한다.
  - **agy 폴백**: agy 호출이 실패(미설치·미로그인·ID 없음·한도·시간 초과)하면 원인을 사용자에게 한 줄로 알리고, `git status`로 적용 범위를 확인한 뒤 **같은 티어의 GPT(Codex)** 로 남은 부분만 수행한다. GPT도 한도면 Claude로 간다. 에스컬레이션 횟수(§5)에 넣지 않는다. 한도로 실패했으면 같은 세션에서 해제 시각까지 agy를 다시 시도하지 않는다. 로그 `비고`에 `agy <원인> → codex 폴백`을 남긴다.
- 호출 규칙은 AGENTS.md 그대로: Codex는 `-m`+`-c model_reasoning_effort`를 매번 명시하고 로그 첫머리 `model:` 줄을 확인, Agent 도구는 `model` 파라미터를 명시.
- **Codex 호출 템플릿 (Windows, 2026-11-02 갱신)**: 기본값 `[windows] sandbox = "elevated"` 그대로 쉘·`apply_patch`·vitest가 정상 동작한다(codex-cli 0.166.0, 프로젝트 폴더 쓰기 포함 시험 통과). 이전(2026-10-19)에 `setup refresh had errors`로 실패해 붙이던 `-c 'windows.sandbox="unelevated"'`는 **더 이상 붙이지 않는다.** 설정 파일(`config.toml`)은 고치지 않는다.
  ```
  codex exec -m <모델> -c model_reasoning_effort=<강도> \
    -s workspace-write -C <작업 폴더> --skip-git-repo-check - < 프롬프트파일 > 출력파일 2>&1
  ```
  - 작성자와 검증자 모두 `-s workspace-write`를 쓴다. `read-only`는 쓰지 않는다: vitest 등이 시스템 Temp에 폴더를 만들다 `EPERM`으로 실패한다(2026-11-02 재현). 쓰기 권한을 주는 대신 `-C`로 작업 범위를 좁히고, 프롬프트에 "수정 허용 파일 목록"(검증자는 "수정 금지")을 명시하고, 끝난 뒤 `git status`로 범위 밖 변경이 없는지 확인한다.
  - 테스트는 `npx vitest`가 아니라 `node node_modules/vitest/vitest.mjs run <파일>`로 호출하게 한다. Codex의 PowerShell에서 `npx.ps1`이 실행 정책에 막힌다.
  - 호출 후 출력에서 `setup refresh`/`Rejected` 건수가 0인지 확인한다(0이 아니면 `-c 'windows.sandbox="unelevated"'`를 붙여 1회 재시도하고, 그래도 실패하면 Claude로 폴백한다).
  - 조사 기록: `.planning/model-routing/codex-sandbox-findings.md`

### 채널 선택 (같은 티어 안에서 Claude vs Gemini vs GPT)

| 조건 | 채널 |
|---|---|
| 현재 대화 문맥에 크게 의존, 브라우저·MCP·Artifact·네트워크/원격 DB 필요 | **Claude** (Codex 샌드박스는 네트워크 차단) |
| 문서·파일 경로만으로 자족적인 구현·계획·조사·테스트 작성 | **Gemini (agy)** → 실패 시 GPT (Codex) — Claude·GPT 한도를 아낀다 |
| 위 둘 다 아님 | 작성자와 검증자가 다른 계열이 되도록 배분 |
| agy 사용 불가·한도 초과 | 같은 티어 GPT로 폴백 (절차: §1 "agy 폴백") |
| ChatGPT 사용 한도 초과 | 같은 티어 Gemini(agy)로 폴백, agy도 안 되면 Claude. 해제 시각을 사용자에게 알림 (절차: 아래 "한도 초과 폴백 절차", 2026-12-15 순서 변경) |

### 한도 초과 폴백 절차 (ChatGPT/Codex)

Codex 호출이 사용 한도 오류("usage limit", "try again at ..." 류 문구; 정확한 문구는 사례가 생길 때마다 로그 비고에 기록)로 끝나면 아래 순서로 처리한다.

**폴백 순서 (2026-12-15 사용자 결정): Codex 한도 → 같은 티어 Gemini Neon(agy) → Claude.** Claude 토큰을 아끼려고 Gemini를 먼저 쓴다. 티어 대응은 `models.md`의 agy 표를 따른다(T4 `gemini-4-neon-high`, T3 `gemini-4-neon-medium`, T2 `gemini-4-neon-low`, T1 `gemini-4-hydrogen-medium`, T0 `gemini-4-hydrogen-low`). Carbon·xhigh 등 표에 없는 ID는 쓰지 않는다. 이 task가 이미 agy 실패로 Codex에 온 것이면(§1 "agy 폴백") Gemini를 다시 시도하지 않고 바로 Claude로 간다.

1. **해제 시각을 그대로 전달**: 오류 메시지의 재시도 가능 시각을 사용자에게 한 줄로 알린다(추측하지 않는다).
2. **중단 지점 확인**: 폴백 전에 `git status`/`git diff --stat`으로 Codex가 어디까지 적용했는지 본다. 일부만 적용됐으면 그 상태에서 이어서 하고 처음부터 다시 쓰지 않는다. 수정 허용 파일 밖의 변경이 있으면 사용자에게 알린다.
3. **Gemini로 이어서**: 같은 티어의 Gemini 모델로 남은 부분만 수행한다. 호출은 §1 "Antigravity 채널" 규칙 그대로다(읽기 전용은 `--mode plan`, 파일 수정은 `--mode accept-edits` + `--add-dir`로 범위 제한, 수정 허용 파일 목록 명시, 끝난 뒤 `git status`로 범위 확인). 계열 규칙(원칙 3)은 다시 맞춘다: Gemini가 작성자가 되면 검증자는 Claude로 둔다(원래 검증자가 Gemini였다면 Claude로 바꾼다). 한도는 모델 능력 문제가 아니므로 에스컬레이션 횟수(§5)에 넣지 않는다.
4. **agy도 안 되면 Claude로**: agy가 미설치·미로그인·ID 없음·한도·시간 초과로 실패하면 원인을 한 줄로 알리고, `git status`로 적용 범위를 다시 본 뒤 같은 티어의 Claude 모델(Claude에 칸이 없으면 한 칸 위)로 남은 부분만 수행한다.
5. **검증자였다면**: 작성자가 Claude였던 task의 GPT 검증은 같은 티어 이상의 Gemini가 `--mode plan`으로 대신한다. agy도 안 되면 해제 시각까지 보류하고 테스트 통과 + 오케스트레이터 diff 확인으로 임시 갈음한다(위험도 `high`는 보류하고 사용자에게 알린다). 작성자가 Gemini였던 task의 GPT 검증은 Claude가 대신한다.
6. **기록**: 로그 `비고`에 `codex 한도 → agy <모델> 폴백, 해제 시각 <시각>` 또는 `codex 한도 → agy <원인> → claude 폴백, 해제 시각 <시각>`을 남긴다.

## 2. 역할별 기본 티어 (Jev 신호를 반영하기 전의 출발점)

| GSD 역할 | 기본 | 채널 | 비고 |
|---|---|---|---|
| gsd-planner | T3 | Gemini Neon medium → 폴백 GPT 6 Sol | 위험도 high 또는 architectural이면 T4(Neon high, 폴백 6.1 Sol). 현재 `model_overrides`가 `gpt-6-sol`로 고정해 두어 그 값이 우선 |
| gsd-phase-researcher / project-researcher | T2 | Gemini Neon low → 폴백 GPT Terra | 웹 검색이 필요하면 Claude sonnet |
| gsd-plan-checker | T3 | Claude sonnet | planner와 다른 계열 (현행 유지) |
| gsd-executor | **task별 Jev 결정** (§3~4) | | 이 문서의 핵심 대상 |
| gsd-verifier | T3 | Claude sonnet | executor가 Gemini·GPT면 Claude, Claude면 Gemini Neon medium(폴백 GPT Sol) |
| gsd-debugger | T3 | Claude sonnet → 실패 시 opus | 원인 추적은 대화 문맥 의존이 큼 |
| gsd-codebase-mapper, research-synthesizer | T1 | Claude haiku | 읽기·요약 위주 |
| gsd-ui-researcher / ui-checker / ui-auditor | T2~T3 | Claude sonnet | 목업·Artifact가 Claude 도구라서 |
| gsd-roadmapper, integration-checker | T3 | Claude sonnet | |
| gsd-nyquist-auditor | T2 | Gemini Neon low → 폴백 GPT Terra | 테스트 생성 |
| 문서 정합(traceability-sync, 로드맵 동기화) | T1 | Claude haiku | 스크립트가 대부분 처리 |

`config.json`의 `model_overrides`는 **사용자가 박아 둔 값이 항상 우선**이다. 이 스킬은 override가 없는 곳과 executor의 task 단위만 채운다.

## 3. Jev 분류 (task당 `jev_ask` 1회)

`state`에는 task의 `<action>` 요약 + `files` 목록 + `<acceptance_criteria>` 요약만 넣는다. PLAN 전문을 넣지 않는다.

**도구 (2026-11-02 통일)**: Claude Code 플러그인(claude-jev)의 공식 서버 `mcp__plugin_claude-jev_jev__*`(`jev_ask`, `jev_choice`, `jev_noul`, `jev_score`, `jev_doctor`)만 쓴다. 직접 등록한 `mcp__jev__*`(`jev_classify` 등)는 인증 문제(HTTP 401)가 있어 쓰지 않는다. task 하나당 `jev_ask`를 1회 호출하고, `questions` map에 `complexity`·`risk`(type `choice`, criteria는 §3-a/§3-b 클래스 정의)와 `P1`~`P4`(type `noul`, instructions는 §3-c 명제)를 담으면 6문항이 병렬로 판정된다. task가 여러 개면 task별 호출을 한 메시지에서 병렬로 보낸다. 각 답의 `gated.action`이 `auto`(신뢰도 ≥ 0.75)면 확정이고, `escalate`면 §4 ②1의 `review`와 같이 취급한다. 도구 스키마는 추측하지 않고 ToolSearch로 확인한다(deferred일 수 있다).

### 3-a. 복잡도 — `jev_ask`(type `choice`)

| class id | 정의 |
|---|---|
| `trivial` | 한 파일, 설명 가능한 기계적 수정(이름 변경, 문구, 설정 값, 포맷) |
| `routine` | 범위와 완료 조건이 명확한 단일 기능·단일 모듈 구현, 기존 패턴 복제 |
| `multi_file` | 여러 모듈을 가로지르는 구현, 기존 코드의 미묘한 상호작용 이해 필요 |
| `architectural` | 구조·데이터 모델·API 계약 결정, 열린 설계 판단, 마이그레이션 설계 |

### 3-b. 위험도 — `jev_ask`(type `choice`)

| class id | 정의 |
|---|---|
| `low` | 되돌리기 쉽고 영향 범위가 작음. 테스트가 잘 잡아줌 |
| `medium` | 사용자 데이터·공유 컴포넌트에 영향, 테스트가 일부만 덮음 |
| `high` | 결제·인증·권한(RLS)·키/비밀·데이터 마이그레이션·삭제, 틀리면 조용히 깨짐 |

### 3-c. 보조 신호 — `jev_ask`(type `noul`)

task마다 아래 명제를 같은 `jev_ask` 호출에 담는다.

- P1 (자족성) "이 task는 task 설명과 지정된 파일만 있으면, 다른 대화 맥락이나 사용자 결정 없이 완수할 수 있다." — **참일수록 GPT 친화**. (2026-10-19 개정: 이전 문구 "대화 문맥을 모르면 수행할 수 없다"는 단순한 task도 0.83으로 나와 채널이 거의 항상 Claude로 갔다.)
- P2 "이 task를 완수하거나 완료 조건을 확인하려면 네트워크, 원격 DB, 브라우저, MCP 같은 샌드박스 밖 자원이 필요하다."
- P3 "이 task의 완료 조건은 grep/테스트로 기계적으로 검증할 수 있다."
- P4 "이 task는 완료 조건이 모호해 구현 중 설계 판단이 필요하다."

`noul`의 신뢰도는 확률이 0.5에서 떨어진 정도라, `auto`(신뢰도 ≥ 0.75)는 확률이 0.25 이하 또는 0.75 이상일 때다. 그 사이는 "불확실"로 취급한다.

### 3-d. 애매한 경계에서만 — `jev_choice`

복잡도 상위 두 클래스의 확률 차(margin)가 0.15 미만이고 위험도가 `medium` 이상일 때만 쓴다. `state`에 task 요약·파일 수·검증 가능성(P3)을 담고, criteria는 "낮은 티어로 시도 후 검증"과 "높은 티어로 바로 실행" 두 선택지로 놓는다. 같은 입력으로 더 마음에 드는 답이 나올 때까지 반복 호출하지 않는다. `gated.action`이 `escalate`면 사용자에게 묻는다.

## 4. 결정 규칙 (고정 표 — Jev 출력을 여기에 넣기만 한다)

**① 기준 티어** = 복잡도 클래스

| 복잡도 | 기준 티어 |
|---|---|
| trivial | T0 (기계적·테스트로 검증 가능하면, 아니면 T1) |
| routine | T2 |
| multi_file | T3 |
| architectural | T4 |

**② 보정** (순서대로 적용, 티어는 T0~T4로 클램프)

1. 복잡도 판정이 `review`면 상위 두 후보 중 높은 쪽을 쓴다.
2. 위험도 `high` → +1. `medium`이고 P3(기계적 검증 가능)가 거짓/불확실 → +1.
3. P4(설계 판단 필요)가 참 → 최소 T3.
4. P3가 참이고 위험도 `low` → −1 가능(단 T0 미만 불가, trivial은 이미 최저라 적용 안 함).

**③ 채널 결정** (2026-10-19 개정, 문턱 완화 · 2026-11-16 agy 편입): **P1(자족성) ≥ 0.5 그리고 P2 ≤ 0.3 → Gemini(agy), agy를 쓸 수 없으면 GPT(Codex).** 그 외(P2 > 0.3 이거나 P1 < 0.5) → Claude. 확률을 그대로 쓰며 "불확실" 구간에서 자동으로 Claude로 보내지 않는다. 경계(P1 0.4~0.6 또는 P2 0.25~0.4)는 로그 `비고`에 표시해 보정 대상으로 삼는다.

**④ 모델 결정**: ①~③ 결과의 (티어, 채널)을 §1 표(Gemini는 `models.md`의 agy 표)에서 찾는다. 해당 칸이 비어 있으면(Claude T2·T0) 같은 채널의 한 칸 위 티어를 쓴다.

**⑤ 검증자 결정**: 작성자 티어 −1 이상, 다른 계열(작성자가 Gemini·GPT면 Claude, 작성자가 Claude면 Gemini, 폴백 GPT). 검증자 agy는 `--mode plan`으로 돌린다. 위험도 `high`면 검증자도 T3 이상. 위험도 `low` + P3 참이면 별도 모델 검증 없이 테스트 통과 + 오케스트레이터 diff 확인으로 갈음한다(토큰 절약 구간). 검증자 Codex도 `-s workspace-write`로 돌려 테스트를 직접 실행하게 한다(§1 템플릿, 프롬프트에 수정 금지 명시).

### 예시

| task | Jev 결과 | 결정 |
|---|---|---|
| 에러 문구 5곳 교체 | trivial / low / P3 참 | T0, Gemini Hydrogen low, 검증은 테스트만 |
| 신규 API route + zod 스키마 + 테스트 | routine / medium / P3 참 | T2, Gemini Neon low, 검증은 Claude sonnet diff 리뷰 |
| 결제 웹훅 서명 검증 수정 | multi_file / high | T3+1=T4, Gemini Neon high, 검증 Claude sonnet(T3) |
| 브라우저로 화면 확인하며 UI 수정 | routine / low / P2 참 | T2→Claude는 T2 없음→T3 sonnet |
| 위 2번째 task인데 agy 한도 초과 | (동일) | 같은 티어 GPT로 폴백 → T2 `gpt-6.1-terra` |
| GPT로 배정된 task인데 ChatGPT 한도 초과 | (동일) | 같은 티어 Gemini로 폴백 → 예: T3 `gpt-6-sol` 대신 `gemini-4-neon-medium`, 검증 Claude sonnet. agy도 안 되면 Claude |

## 5. 에스컬레이션 사다리

한 task에서 일어날 수 있는 최대 비용을 묶는다.

1. 실행 → 테스트·acceptance_criteria 검증 실패
2. **같은 모델로 구체적 수정 지시와 함께 1회 재시도** (실패 로그 요약 첨부)
3. 그래도 실패 → **한 티어 위로 올려 처음부터가 아니라 이어서** 재실행
4. 그래도 실패 → 사용자에게 보고(무한 상승 금지). task 하나당 모델 호출은 최대 3회.

티어를 올릴 때도 채널은 유지하되, 실패 원인이 샌드박스 제약(네트워크·DB)이면 Claude로 채널을 바꾼다. agy 자체가 안 되는 경우(미설치·한도·시간 초과)는 에스컬레이션이 아니라 §1 "agy 폴백"으로 처리한다. 같은 task가 두 번 에스컬레이션되면 §9 로그의 `routing_miss`로 표시해 분류 규칙 보정 대상으로 삼는다.

## 6. 호출 절차 (오케스트레이터 = Claude)

1. `.planning/model-routing/models.md`와 `config.json`의 `model_overrides`를 읽는다(override가 있으면 그 역할은 여기서 종료).
2. 대상 plan의 task 요약을 만든다(PLAN 전문을 읽지 않고 frontmatter + task별 `<action>`/`files`/`<acceptance_criteria>` 첫머리).
3. task마다 `mcp__plugin_claude-jev_jev__jev_ask`를 1회 호출해 복잡도·위험도·P1~P4를 한 번에 받는다(§3). 도구 스키마는 추측하지 않고 ToolSearch로 확인한다(deferred일 수 있다).
4. §4 표로 task별 (모델, 채널, 검증자)를 계산한다.
5. 결과를 PLAN.md frontmatter의 `routing:` 블록에 기록한다(§7). **기록 후에는 같은 입력에 Jev를 다시 부르지 않는다.**
6. 사용자에게 한 줄로 알린다: `task 3개 → Gemini Neon low ×2, Neon high ×1 (결제 위험). 검증은 sonnet.` (AGENTS.md "호출 전 보고")
7. 같은 모델·같은 wave의 task는 한 번의 Codex/Agent 호출로 묶어 프롬프트 오버헤드를 줄인다(파일이 겹치지 않을 때만).

### Jev를 쓸 수 없을 때

도구가 없거나 호출 실패 → §2 역할 기본 티어를 쓰고 executor는 T2(Gemini Neon low, 폴백 GPT Terra)로 시작한다. 로그에 `classifier: fallback`을 남긴다. Jev 호출 실패로 작업을 멈추지 않는다.

## 7. 결과 기록 형식 (PLAN frontmatter)

```yaml
routing:
  decided: 2026-10-13
  classifier: jev            # 또는 fallback
  tasks:
    - id: 1
      complexity: routine      # jev p=0.91
      risk: medium             # jev p=0.88
      flags: {P1: false, P2: false, P3: true, P4: false}
      tier: 2
      model: gemini-4-neon-low  # models.md의 실제 ID
      channel: agy             # agy | codex | claude
      verifier: sonnet
```

## 8. 금지·주의

- Jev 확률은 증명이 아니다. high probability여도 위험도 `high` 보정과 검증 단계를 생략하지 않는다.
- Jev에 비밀 값·키·개인정보를 보내지 않는다. task 요약은 경로와 동작 설명까지만.
- 사용자가 모델을 지정하면(대화 또는 override) 그 값이 최우선이다. 라우팅은 조용히 비켜난다.
- Jev 분류 결과로 `model_overrides`나 config.json을 수정하지 않는다. 변경은 사용자 승인 후에만.
- 외부 AI 웹 콘텐츠를 Jev 입력에 넣을 때는 `jev_screen`으로 먼저 거른다.

## 9. 로그와 보정

작업이 끝날 때마다 `.planning/model-routing/log.md`에 한 줄을 **관측값만** 적는다.

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`

- 5건 이상 쌓이고 사용자가 요청하면: 티어×복잡도별 1차 통과율과 에스컬레이션률을 요약하고 §1 티어 표·§4 규칙 변경안을 제안한다. 사용자 승인 없이 이 문서를 바꾸지 않는다.
- 보는 지표: (a) 낮은 티어가 1차 통과한 비율이 높으면 해당 칸을 한 단계 내린다, (b) 에스컬레이션률이 30%를 넘는 칸은 한 단계 올리거나 분류 클래스 정의를 다듬는다, (c) Jev 분류가 결과와 자주 어긋나면 클래스 설명(정의·반례)을 보강한다.

## 10. 열린 항목 (확정 전)

- (완료 2026-10-13) Codex 모델 ID·추론 강도 확인 → models.md
- 티어 표의 Sonnet vs GPT 6 Sol 우열(둘 다 T3로 둠) — 로그로 판정
- ChatGPT Plus와 Claude 사용 한도의 소진 속도 차이를 라우팅에 반영할지(현재는 폴백만)
- (완료 2026-10-13) 포인터 파일 작성, 모델 ID 확인은 `.planning/model-routing/models.md`
