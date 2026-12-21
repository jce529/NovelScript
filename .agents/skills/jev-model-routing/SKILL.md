---
name: jev-model-routing
description: GSD 워크플로우에서 에이전트 역할·plan·task를 어떤 모델(Claude Opus/Sonnet/Haiku, GPT 6.1 Sol/6 Sol/6 Luna/5.6 Terra/5.6 Luna, Gemini 4 Neon/Hydrogen)에 배정할지 Jev로 분류해 정한다. plan-phase·execute-phase·quick·bug-execute 등 모델을 고르는 모든 순간, 또는 "모델 배정", "어떤 모델로 돌릴까", "토큰 아끼면서" 같은 요청에 사용한다.
---

# Jev 기반 GSD 모델 라우팅

> 이 문서(`.agents/skills/jev-model-routing/SKILL.md`)가 공통 규칙 원본이다. Antigravity·Codex는 `.agents/skills/`를 직접 스캔하고, Claude Code는 `.claude/skills` 정션을 통해 같은 파일을 읽는다.

## 호스트별 절차 로드 (자기 호스트 파일 하나만 읽을 것)

토큰 절약을 위해 현재 오케스트레이터에 해당하는 하위 문서 **하나만** 추가로 읽고 다른 호스트 문서는 읽지 않는다:

- **Claude Code가 오케스트레이터일 때:** [hosts/claude.md](hosts/claude.md) (3계열 운용, `Agent` 도구 + `agy`/`codex` CLI + Claude Jev MCP)
- **Antigravity (AGY)가 오케스트레이터일 때:** [hosts/agy.md](hosts/agy.md) (**기본값: `Gemini ↔ Codex` 2계열 교차 모드** — Claude 토큰 소모 0)

## 목적과 원칙

GSD가 일을 나눌 때마다 **"이 일을 통과시킬 수 있는 가장 싼 모델"**을 고른다. 정확성은 모델을 올려서가 아니라 **싼 모델 + 검증 + 한 단계 에스컬레이션**으로 지킨다.

1. **판단은 Jev, 결정은 표.** 작업의 *성질*(복잡도·위험도·문맥 의존)만 분류하고, 모델 선택은 고정 표가 한다.
2. **싸게 시작, 실패하면 한 칸 위로.** 같은 모델 재시도는 1회, 그다음은 한 티어 위. 처음부터 최상위를 쓰는 건 위험도 `high`일 때만.
3. **작성자와 검증자는 다른 계열.** 계열은 Claude·GPT·Gemini(agy) 셋이다(AGY 2계열 모드에서는 Gemini·GPT 둘). 같은 계열끼리 작성·검증하지 않는다.
4. **분류는 plan 단위로 묶는다.** 결정은 plan frontmatter에 박아 재호출하지 않는다.
5. **불확실하면 높은 쪽.** 확신 부족(`review`/`escalate`) 축은 상위 두 후보 중 높은 쪽을 쓰되 한 칸 이상 올리지 않는다.
6. **측정한 것만 믿는다.** 아래 티어 표는 가설이며 로그(§8)로 보정하기 전까지 고정 사실처럼 쓰지 않는다.

## 1. 모델 카탈로그와 공통 Codex 템플릿

검증된 실제 모델 ID 원본은 항상 `.planning/model-routing/models.md`를 확인한다(지원하지 않는 ID 임의 대체 금지, AGENTS.md 규칙).

| 티어 | 의미 | Claude (`model`) | GPT (`codex -m`) | Gemini (`agy --model`) |
|---|---|---|---|---|
| T4 | 최상위 추론 | `opus` | `gpt-6.1-sol` | `gemini-4-neon-high` |
| T3 | 강함 | `sonnet` | `gpt-6-sol` | `gemini-4-neon-medium` |
| T2 | 중간 | — | `gpt-6.1-terra` (`5.6 Terra` 대체 확인본) | `gemini-4-neon-low` |
| T1 | 가벼움 | `haiku` | `gpt-6-luna` | `gemini-4-hydrogen-medium` |
| T0 | 최경량·기계적 | — | `gpt-5.6-luna` | `gemini-4-hydrogen-low` |

- **Codex Windows 공통 호출 템플릿** (`[windows] sandbox = "elevated"` 기본값 사용, `config.toml` 수정 금지, 과거의 `windows.sandbox="unelevated"`는 기본으로 붙이지 않음):
  ```
  codex exec -m <모델> -c model_reasoning_effort=<강도> \
    -s workspace-write -C <작업 폴더> --skip-git-repo-check - < 프롬프트파일 > 출력파일 2>&1
  ```
  - 작성자·검증자 모두 `-s workspace-write`를 쓴다(`read-only`는 vitest Temp 생성 시 `EPERM` 실패). 대신 `-C`로 범위를 좁히고 프롬프트에 수정 허용 파일(검증자는 수정 금지)을 명시한 뒤 `git status`로 범위 밖 변경을 확인한다.
  - 테스트는 `npx vitest` 대신 `node node_modules/vitest/vitest.mjs run <파일>`로 호출하게 한다(PowerShell 실행 정책 우회).
  - 출력 첫머리 `model:` 줄 일치와 `setup refresh`/`Rejected` 건수 0을 확인한다(0이 아니면 `-c 'windows.sandbox="unelevated"'`로 1회 재시도). 조사 기록: `.planning/model-routing/codex-sandbox-findings.md`.

## 2. 역할별 기본 티어 (분류 신호 반영 전 출발점)

`config.json`의 `model_overrides`는 **사용자가 박아 둔 값이 항상 우선**이다(단, AGY 2계열 모드에서의 Claude 값 치환은 `hosts/agy.md` §1을 따른다).

| GSD 역할 | 기본 | 기본 채널 (3계열 기준) | 비고 |
|---|---|---|---|
| gsd-planner | T3 | Gemini Neon medium → 폴백 GPT 6 Sol | 위험도 high/architectural은 T4. 현재 `model_overrides`는 `gpt-6-sol` 우선 |
| gsd-phase-researcher / project-researcher | T2 | Gemini Neon low → 폴백 GPT Terra | 웹 검색 필요 시 오케스트레이터(Claude/AGY) |
| gsd-plan-checker | T3 | Claude sonnet (AGY 2계열: Gemini T3) | planner와 다른 계열 |
| gsd-executor | **task별 결정** (§3~4) | | 이 문서의 핵심 대상 |
| gsd-verifier | T3 | 작성자와 다른 계열 | executor가 Gemini·GPT면 Claude(2계열이면 반대쪽), Claude면 Gemini/GPT |
| gsd-debugger | T3 | 오케스트레이터 T3 → 실패 시 T4 | 원인 추적은 대화 문맥 의존이 큼 |
| gsd-codebase-mapper, research-synthesizer | T1 | 경량 채널 (haiku / Hydrogen medium) | 읽기·요약 위주 |
| gsd-ui-researcher / ui-checker / ui-auditor | T2~T3 | 오케스트레이터 (Claude sonnet / AGY) | 목업·Artifact 도구 사용 |
| gsd-roadmapper, integration-checker | T3 | 오케스트레이터 T3 | |
| gsd-nyquist-auditor | T2 | Gemini Neon low → 폴백 GPT Terra | 테스트 생성 |
| 문서 정합(traceability-sync, 로드맵 동기화) | T1 | 경량 채널 | 스크립트가 대부분 처리 |

## 3. 분류 축 정의 (복잡도 · 위험도 · P1~P4)

### 3-a. 복잡도 (`complexity`)

| class id | 정의 |
|---|---|
| `trivial` | 한 파일, 설명 가능한 기계적 수정(이름 변경, 문구, 설정 값, 포맷) |
| `routine` | 범위와 완료 조건이 명확한 단일 기능·단일 모듈 구현, 기존 패턴 복제 |
| `multi_file` | 여러 모듈을 가로지르는 구현, 기존 코드의 미묘한 상호작용 이해 필요 |
| `architectural` | 구조·데이터 모델·API 계약 결정, 열린 설계 판단, 마이그레이션 설계 |

### 3-b. 위험도 (`risk`)

| class id | 정의 |
|---|---|
| `low` | 되돌리기 쉽고 영향 범위가 작음. 테스트가 잘 잡아줌 |
| `medium` | 사용자 데이터·공유 컴포넌트에 영향, 테스트가 일부만 덮음 |
| `high` | 결제·인증·권한(RLS)·키/비밀·데이터 마이그레이션·삭제, 틀리면 조용히 깨짐 |

### 3-c. 보조 신호 (`P1`~`P4`)

- **P1 (자족성)**: "이 task는 task 설명과 지정된 파일만 있으면, 다른 대화 맥락이나 사용자 결정 없이 완수할 수 있다." (참일수록 외부 CLI 친화)
- **P2 (외부 자원)**: "이 task를 완수하거나 완료 조건을 확인하려면 네트워크, 원격 DB, 브라우저, MCP 같은 샌드박스 밖 자원이 필요하다."
- **P3 (기계적 검증)**: "이 task의 완료 조건은 grep/테스트로 기계적으로 검증할 수 있다."
- **P4 (설계 판단)**: "이 task는 완료 조건이 모호해 구현 중 설계 판단이 필요하다."

(`noul` 신뢰도 ≥ 0.75는 확률 ≤ 0.25 또는 ≥ 0.75일 때이며, 그 사이는 불확실로 취급한다.)

## 4. 결정 규칙 (고정 표)

**① 기준 티어**: `trivial` → T0(기계적 검증 불가 시 T1) / `routine` → T2 / `multi_file` → T3 / `architectural` → T4

**② 보정** (순서대로 적용, T0~T4 클램프):
1. 복잡도 판정이 `review`면 상위 두 후보 중 높은 쪽.
2. 위험도 `high` → +1. `medium`이고 P3가 거짓/불확실 → +1.
3. P4가 참 → 최소 T3.
4. P3가 참이고 위험도 `low` → −1 가능(T0 미만 불가, `trivial`은 미적용).

**③ 채널 결정**: `P1 ≥ 0.5` 그리고 `P2 ≤ 0.3` → 자족 채널(Gemini/GPT, 세부 우선순위와 폴백은 각 `hosts/*.md` 참조). 그 외(`P2 > 0.3` 또는 `P1 < 0.5`) → 오케스트레이터 본체(Claude 또는 AGY). 경계(`P1` 0.4~0.6 또는 `P2` 0.25~0.4)는 로그 `비고`에 표시.

**④ 모델 결정**: (티어, 채널)을 §1/`models.md` 표에서 찾고, 칸이 비어 있으면(Claude T2·T0) 같은 채널의 한 칸 위 티어를 쓴다.

**⑤ 검증자 결정**: 작성자 티어 −1 이상, **작성자와 다른 계열**. 위험도 `high`면 검증자도 T3 이상. 위험도 `low` + P3 참이면 별도 모델 검증 없이 테스트 통과 + 오케스트레이터 diff 확인으로 갈음한다.

## 5. 에스컬레이션 사다리

1. 실행 → 테스트·`acceptance_criteria` 검증 실패 시 **같은 모델로 구체적 수정 지시 + 실패 로그 요약과 함께 1회 재시도**.
2. 그래도 실패 → **한 티어 위로 올려 처음부터가 아니라 이어서** 재실행.
3. 그래도 실패 → 사용자에게 보고(무한 상승 금지, task당 모델 호출 최대 3회).
- 샌드박스 제약(네트워크·DB) 실패는 티어가 아니라 오케스트레이터 채널로 전환한다. 한도·미설치 실패는 에스컬레이션이 아니라 호스트별 폴백으로 처리한다. 두 번 에스컬레이션되면 로그에 `routing_miss`로 표시한다.

## 6. 결과 기록 형식 (`PLAN.md` frontmatter)

```yaml
routing:
  decided: 2026-12-18
  classifier: jev            # jev | fallback | fallback-agy
  tasks:
    - id: 1
      complexity: routine
      risk: medium
      flags: {P1: true, P2: false, P3: true, P4: false}
      tier: 2
      model: gpt-6.1-terra     # models.md의 실제 ID
      channel: codex           # agy | codex | claude
      verifier: gemini-4-neon-low
```

## 7. 금지·주의

- high probability여도 위험도 `high` 보정과 검증 단계를 생략하지 않는다.
- 분류기/외부 CLI 프롬프트에 비밀 값·키·개인정보를 보내지 않는다.
- 사용자가 모델을 지정하면(대화 또는 override) 그 값이 최우선이다.
- 분류 결과로 `model_overrides`나 `config.json`을 사용자 승인 없이 수정하지 않는다.

## 8. 로그와 보정

작업이 끝날 때마다 `.planning/model-routing/log.md`에 관측값 한 줄을 적는다:

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`

- 5건 이상 쌓이고 사용자가 요청하면 티어×복잡도별 1차 통과율·에스컬레이션률을 요약해 조정안을 제안한다(승인 전 문서 수정 금지).

## 9. 이력 메모

- (완료 2026-10-13) Codex 모델 ID·추론 강도 확인 → `models.md`
- (완료 2026-12-18) 단일 원본 `.agents/skills/jev-model-routing/SKILL.md` 통합 + 호스트별 호출 절차 `hosts/{claude,agy}.md` 분리(타 호스트 불필요 토큰 절감)
