# jev-model-routing — Antigravity (AGY) 오케스트레이터 절차

> 이 파일은 **현재 실행 중인 오케스트레이터가 Antigravity (AGY)** 일 때만 읽는다. 공통 티어 표·클래스 정의·결정 규칙·Codex Windows 템플릿·로그 형식은 상위 [SKILL.md](../SKILL.md)를 따른다.

## 1. 기본 운용 모드: `Gemini ↔ Codex(GPT)` 2계열 교차 모드 (Claude 토큰 보호)

- **기본값**: 사용자가 대화에서 `"Claude 채널 켜줘"` / `"3계열 모드로"`라고 명시하기 전까지 **Claude CLI(`claude -p`)를 호출하지 않는다(Claude 토큰 소모 0)**.
- **교차 검증 원칙 유지**: Claude를 제외한 **`Gemini (AGY)` ↔ `GPT (Codex)` 두 계열**로 작성자와 검증자가 반드시 서로 다른 계열이 되도록 배정한다.
  - 작성자/플래너가 **GPT (`codex exec`)** → 검증자/체커는 **Gemini (AGY)**
  - 작성자/실행기가 **Gemini (AGY)** → 검증자는 **GPT (`codex exec`)**
- **`config.json` `model_overrides`의 Claude 값 치환 (2계열 모드 중)**:
  - `model_overrides`나 역할 기본 표(상위 §2)에 Claude 모델(`opus`/`sonnet`/`haiku`)이 적혀 있으면, `config.json` 파일은 수정하지 않고 런타임에 **상대 계열의 같은 티어 모델**로 치환해 실행한다.
  - 예: `gsd-planner: "gpt-6-sol"`(GPT, T3) + `gsd-plan-checker: "sonnet"`(Claude, T3) → Planner는 그대로 `codex exec -m gpt-6-sol`, Plan Checker는 **Gemini T3**(AGY `invoke_subagent` 또는 `agy -p --model gemini-4-neon-medium --mode plan`)로 교차 실행.
  - 예: Executor가 Gemini(AGY)로 수행한 task의 Verifier(`sonnet` 자리) → **Codex T3 `gpt-6-sol`**(또는 작성자 티어 −1 이상인 `gpt-6.1-terra`)로 교차 검증.

## 2. 채널별 호출 수단 (AGY 호스트)

> 모든 외부 CLI/서브에이전트 호출 직전에는 사용자에게 **도구·모델·추론 강도**를 한 줄로 먼저 알린다(AGENTS.md 규칙). Phase worktree 세션에서 실행 중일 때는 모든 `-C` / `--add-dir` / 파일 경로를 **해당 worktree 경로**로 지정한다.

1. **GPT 채널 (`codex` CLI — 타 모델 에이전트 주력 채널)**
   - 상위 `SKILL.md` §1의 Windows `codex exec` 템플릿을 그대로 사용한다:
     ```powershell
     codex exec -m <모델> -c model_reasoning_effort=<강도> -s workspace-write -C <작업폴더> --skip-git-repo-check - < 프롬프트파일 > 출력파일 2>&1
     ```
   - 실행 직후 출력 첫머리의 `model:` 줄이 명시한 모델과 일치하는지, `setup refresh`/`Rejected`가 0인지 확인한다(다르면 즉시 중단·보고).
   - 프롬프트 파일은 scratch 경로에 작성하고 본문 대신 **읽을 파일 경로와 수정 허용 파일 목록**(검증자는 `"파일 수정 금지, 테스트 실행·판정만 수행"`)만 적는다. 끝난 뒤 `git -C <작업폴더> status`로 범위 밖 변경이 없는지 확인한다.

2. **Gemini 채널 (AGY 서브에이전트 또는 `agy` CLI)**
   - **문맥·UI·목업·브라우저·간단 검증**: AGY 내장 `invoke_subagent`(`research` 또는 `self`, `Model: "inherit"` 기본 — 사용자 지시 없이 다른 모델 값 임의 지정 금지) 또는 현재 세션에서 수행.
   - **특정 Gemini 티어 지정 자족 작업 (`models.md` agy 표 T0~T4)**: `agy` CLI로 격리 실행해 메인 세션 컨텍스트 소모를 줄인다.
     - 읽기 전용(계획·조사·검증): `agy -p "<프롬프트>" --model <ID> --mode plan --output-format text --print-timeout <상한>`
     - 파일 수정(구현): `agy -p "<프롬프트>" --model <ID> --mode accept-edits --add-dir <작업폴더> --output-format text --print-timeout <상한>` (`--dangerously-skip-permissions` 및 `--effort` 사용 금지).

3. **Claude 채널 (`claude` CLI — 사용자가 3계열 모드를 켰을 때만)**
   - 사용자가 명시적으로 허용했을 때만 비대화형으로 호출한다:
     - 읽기 전용(검증·조사): `claude -p "<프롬프트>" --model <opus|sonnet|haiku> --permission-mode plan` (작업 폴더에서 실행)
     - 파일 수정: 작업 폴더 안에서 수정 허용 파일 목록을 프롬프트에 명시해 `claude -p "<프롬프트>" --model <opus|sonnet|haiku> --permission-mode acceptEdits` 호출 후 `git status` 확인.

## 3. 채널 배정 및 한도 초과 폴백 (2계열 모드 기준)

- **기본 채널 배정 (상위 §4 ③ 적용 시)**:
  - 자족적인 구현·계획·테스트 task(`P1 ≥ 0.5` 이고 `P2 ≤ 0.3`)는 **GPT(`codex exec`)와 Gemini(`agy -p` / AGY)** 중 컨텍스트·쿼터 여유가 있는 쪽을 작성자로 두고 반대 계열을 검증자로 둔다(외부 CLI 에이전트 활용을 우선하려면 자족 구현·계획은 `codex exec` 또는 `agy -p` CLI에 맡기고, AGY 본체는 조율·검증·UI에 집중).
  - 브라우저·Artifact·대화 문맥 의존 task(`P2 > 0.3` 또는 `P1 < 0.5`)는 2계열 모드에서 Claude 대신 **AGY 본체(또는 `browser` 서브에이전트)**가 맡고, 코드 변경분의 검증은 `codex exec`로 교차 검증한다.
- **Codex 사용 한도 도달 시**:
  1. 오류 메시지의 해제 시각을 사용자에게 그대로 한 줄로 알린다.
  2. `git status`/`git diff --stat`으로 중단 지점을 확인하고 같은 티어 Gemini(`agy -p` 또는 AGY)로 남은 부분만 이어서 수행한다.
  3. 이로 인해 작성자·검증자가 모두 Gemini가 되면: 위험도 `low` + `P3` 참인 task는 테스트 통과 + 오케스트레이터 diff 확인으로 갈음하고, 위험도 `medium`/`high`는 **임의로 `claude -p`를 부르지 말고** 사용자에게 보류할지 Claude 검증을 1회 허용할지 먼저 묻는다.
  4. 로그 `비고`에 `codex 한도 → agy <모델> 폴백 (2계열 모드), 해제 시각 <시각>`을 남긴다.
- **AGY / Gemini 한도 도달 시**:
  - 원인을 사용자에게 한 줄로 알리고 `git status` 확인 후 같은 티어 `codex exec`로 남은 부분을 수행한다(서브에이전트 모델을 임의로 바꾸지 않는다).

## 4. Jev 분류 및 오케스트레이터 실행 절차 (AGY)

1. `.planning/model-routing/models.md`와 `.planning/config.json`의 `model_overrides`를 읽는다(Claude 모델 override는 §1 규칙대로 상대 계열 동급 티어로 치환).
2. 대상 plan의 task 요약(`frontmatter` + task별 `<action>`/`files`/`<acceptance_criteria>`)을 확인한다.
3. **분류**:
   - AGY에 Jev MCP(`jev_ask`)가 연결되어 있으면 1회 배치 호출한다.
   - 연결되어 있지 않으면(`claude -p`로 우회 호출하지 않음 — Claude 토큰 보호), 오케스트레이터가 상위 `SKILL.md` §3-a~c 정의에 맞춰 task별 `(complexity, risk, P1~P4)`를 판정해 §4 고정 표에 대입하고 frontmatter `routing:`에 `classifier: fallback-agy`로 기록한다(기록 후 재판정 금지).
4. 사용자에게 배정 결과와 모드를 한 줄로 보고한다: 예 `2계열 모드: task 2개 → Codex gpt-6.1-terra 작성, Gemini Neon low 검증.`
5. 같은 모델·같은 wave이고 파일이 겹치지 않는 task는 1회 CLI 호출로 묶어 실행하고, 완료 후 `.planning/model-routing/log.md`에 관측값 1줄(상위 §9)을 기록한다.
