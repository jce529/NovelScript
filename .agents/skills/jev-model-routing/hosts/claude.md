# jev-model-routing — Claude Code 오케스트레이터 절차

> 이 파일은 **현재 실행 중인 오케스트레이터가 Claude Code**일 때만 읽는다. 공통 티어 표·클래스 정의·결정 규칙·Codex Windows 템플릿·로그 형식은 상위 [SKILL.md](../SKILL.md)를 따른다.

## 1. 채널별 호출과 폴백 (3계열: Claude · Gemini(agy) · GPT(Codex))

- **Claude 채널**: 내장 `Agent` 도구에 `model` 파라미터(`opus` / `sonnet` / `haiku`)를 반드시 명시한다.
- **GPT (Codex) 채널**: 상위 `SKILL.md` §1의 Windows `codex exec` 템플릿 그대로 호출하고 로그 첫머리 `model:` 줄을 확인한다.
- **Antigravity (`agy`) 채널 (2026-11-02 추가 · 2026-11-16 자동 배정 편입 · 2026-12-12 Neon/Hydrogen 교체)**: Claude·GPT 토큰 절약을 위한 **자족 작업 1순위 채널**.
  - **작성자·검증자 계열 규칙**: Gemini가 작성하면 검증자는 Claude(안 되면 GPT), Gemini가 검증하면 작성자는 Claude 또는 GPT로 둔다. Gemini끼리 작성·검증하지 않는다.
  - **호출**: 읽기 전용(계획·조사·검증)은 `agy -p "<프롬프트>" --model <ID> --mode plan --output-format text --print-timeout <상한>`. 파일 수정(구현)만 `--mode accept-edits`로 하고 `--add-dir`로 범위를 좁힌다. `--dangerously-skip-permissions`는 쓰지 않는다. 추론 강도는 모델 ID 접미사에 있으므로 `--effort`는 붙이지 않는다. 프롬프트에 수정 허용 파일 목록을 명시하고 끝난 뒤 `git status`로 범위 밖 변경이 없는지 확인한다.
  - **agy 폴백**: agy 호출이 실패(미설치·미로그인·ID 없음·한도·시간 초과)하면 원인을 사용자에게 한 줄로 알리고, `git status`로 적용 범위를 확인한 뒤 **같은 티어의 GPT(Codex)** 로 남은 부분만 수행한다. GPT도 한도면 Claude로 간다. 에스컬레이션 횟수(상위 §5)에 넣지 않는다. 한도로 실패했으면 같은 세션에서 해제 시각까지 agy를 다시 시도하지 않는다. 로그 `비고`에 `agy <원인> → codex 폴백`을 남긴다.

### 채널 선택 (같은 티어 안에서 Claude vs Gemini vs GPT)

| 조건 | 채널 |
|---|---|
| 현재 대화 문맥에 크게 의존, 브라우저·MCP·Artifact·네트워크/원격 DB 필요 | **Claude** (Codex 샌드박스는 네트워크 차단) |
| 문서·파일 경로만으로 자족적인 구현·계획·조사·테스트 작성 | **Gemini (agy)** → 실패 시 GPT (Codex) — Claude·GPT 한도를 아낀다 |
| 위 둘 다 아님 | 작성자와 검증자가 다른 계열이 되도록 배분 |
| agy 사용 불가·한도 초과 | 같은 티어 GPT로 폴백 (위 "agy 폴백") |
| ChatGPT 사용 한도 초과 | 같은 티어 Gemini(agy)로 폴백, agy도 안 되면 Claude. 해제 시각을 사용자에게 알림 (아래 절차, 2026-12-15 순서 변경) |

### 한도 초과 폴백 절차 (ChatGPT/Codex → Gemini(agy) → Claude)

Codex 호출이 사용 한도 오류("usage limit", "try again at ..." 류 문구)로 끝나면 아래 순서로 처리한다. 이 task가 이미 agy 실패로 Codex에 온 것이면 Gemini를 다시 시도하지 않고 바로 Claude로 간다.

1. **해제 시각 전달**: 오류 메시지의 재시도 가능 시각을 사용자에게 한 줄로 그대로 알린다(추측 금지).
2. **중단 지점 확인**: `git status`/`git diff --stat`으로 어디까지 적용됐는지 확인하고 이어서 수행한다. 허용 파일 밖 변경이 있으면 사용자에게 알린다.
3. **Gemini로 이어서**: `models.md`의 같은 티어 Gemini 모델(T4 `gemini-4-neon-high`, T3 `gemini-4-neon-medium`, T2 `gemini-4-neon-low`, T1 `gemini-4-hydrogen-medium`, T0 `gemini-4-hydrogen-low`, 표 밖 ID 금지)로 남은 부분만 수행한다. Gemini가 작성자가 되면 검증자는 Claude로 맞춘다. 한도는 에스컬레이션 횟수에 넣지 않는다.
4. **agy도 안 되면 Claude로**: 원인을 한 줄로 알리고 `git status` 확인 후 같은 티어(칸이 비면 한 칸 위) Claude 모델로 남은 부분만 수행한다.
5. **검증자였다면**: 작성자가 Claude였던 task의 GPT 검증은 같은 티어 이상 Gemini(`--mode plan`)가 대신한다. agy도 안 되면 해제 시각까지 보류하고 테스트 통과 + 오케스트레이터 diff 확인으로 임시 갈음한다(위험도 `high`는 보류 후 사용자에게 알림). 작성자가 Gemini였던 task의 GPT 검증은 Claude가 대신한다.
6. **기록**: 로그 `비고`에 `codex 한도 → agy <모델> 폴백, 해제 시각 <시각>` 또는 `codex 한도 → agy <원인> → claude 폴백, 해제 시각 <시각>`을 남긴다.

## 2. Jev 분류 도구 호출 (Claude 플러그인 MCP)

- **도구 (2026-11-02 통일)**: 공식 플러그인 `mcp__plugin_claude-jev_jev__*`(`jev_ask`, `jev_choice`, `jev_noul`, `jev_score`, `jev_doctor`)만 쓴다. 직접 등록한 `mcp__jev__*`는 HTTP 401 문제가 있어 쓰지 않는다. 스키마는 추측하지 않고 ToolSearch로 확인한다(deferred일 수 있음). 외부 AI 웹 콘텐츠를 Jev 입력에 넣을 때는 `jev_screen`으로 먼저 거른다.
- `state`에는 task의 `<action>` 요약 + `files` 목록 + `<acceptance_criteria>` 요약만 넣는다(PLAN 전문 금지).
- task당 `jev_ask` 1회 호출에 `complexity`·`risk`(type `choice`, 상위 §3-a/§3-b)와 `P1`~`P4`(type `noul`, 상위 §3-c) 6문항을 담아 병렬 판정한다. task가 여러 개면 한 메시지에서 병렬 호출한다. `gated.action`이 `auto`(신뢰도 ≥ 0.75)면 확정, `escalate`면 `review`와 같이 취급한다.
- **애매한 경계 (`jev_choice`)**: 복잡도 상위 두 클래스 확률 차(margin)가 0.15 미만이고 위험도가 `medium` 이상일 때만 `state`에 요약·파일 수·P3를 담고 `"낮은 티어로 시도 후 검증"` vs `"높은 티어로 바로 실행"` 두 선택지로 1회 호출한다(`escalate`면 사용자에게 질문).

## 3. 오케스트레이터 실행 절차

1. `.planning/model-routing/models.md`와 `.planning/config.json`의 `model_overrides`를 읽는다(override가 있는 역할은 그 값 우선).
2. 대상 plan의 task 요약을 만든다(frontmatter + task별 `<action>`/`files`/`<acceptance_criteria>` 첫머리).
3. task마다 `mcp__plugin_claude-jev_jev__jev_ask`를 1회 호출한다. (도구 불가·실패 시 상위 §2 역할 기본 티어를 쓰고 executor는 T2 `gemini-4-neon-low` / 폴백 GPT Terra로 시작, 로그에 `classifier: fallback` 기록.)
4. 상위 §4 고정 표로 task별 `(모델, 채널, 검증자)`를 계산해 `PLAN.md` frontmatter `routing:`에 기록한다(기록 후 재호출 금지).
5. 사용자에게 한 줄로 알린다(AGENTS.md "호출 전 보고"): 예 `task 3개 → Gemini Neon low ×2, Neon high ×1. 검증은 sonnet.`
6. 같은 모델·같은 wave이고 파일이 겹치지 않는 task는 한 번의 CLI/Agent 호출로 묶어 프롬프트 오버헤드를 줄인다.
