# 모델 ID 확인 기록

확인일: 2026-11-02 · 출처: `~/.codex/models_cache.json` (visibility=list) + `codex exec` 실제 호출(codex-cli 0.166.0, effort=low, unelevated, read-only) · 규칙 원본: `.agents/skills/jev-model-routing/SKILL.md`

표의 5개 ID는 모두 호출 성공(로그 `model:` 줄이 요청 모델과 일치, 응답 `OK`). 10-25에 `model_not_found`였던 `gpt-6.1-sol`도 이번엔 통과 — 계정 상태가 바뀌었을 수 있으니 실패하면 다시 확인한다.

| 티어 | Claude (Agent `model`) | Codex `-m` |
|---|---|---|
| T4 | `opus` | `gpt-6.1-sol` |
| T3 | `sonnet` | `gpt-6-sol` |
| T2 | — | `gpt-6.1-terra` |
| T1 | `haiku` | `gpt-6-luna` |
| T0 | — | `gpt-5.6-luna` |

- 추론 강도: Sol/Terra는 low~ultra, Luna는 low~max. 기본 `medium`, T4·위험도 high는 `high`.
- 티어 표에 없는 목록 모델: `gpt-6-astra`, `gpt-5.6-sol`, `gpt-5.6-terra` (호출 확인은 하지 않음, 용도 미정 — 쓰기 전 사용자에게 확인). `gpt-5.6-terra`는 T2가 `gpt-6.1-terra`로 바뀌면서 표에서 빠졌다.
- 숨김 모델(`gpt-reserve`, `gpt-5.5`, `codex-auto-review`)은 쓰지 않는다.
- 새 모델이 추가되면 `models_cache.json`을 다시 읽어 이 표를 갱신한다.

## Antigravity CLI (agy) 채널 — Gemini 4 Neon / Hydrogen

확인일: 2026-12-12 · 확인 방법: `agy models`(계정 로그인 기준) + `agy -p "Reply with exactly: OK" --mode plan` 스모크 테스트 · agy 버전 1.5.30 · 이전 기록: 2026-11-02(Argon), 2026-11-16(Flash 추가·자동 배정 편입, agy 1.4.12)

**2026-12-12 교체:** Phase 27 실행 중 `gemini-4-argon-high`가 거부돼 확인해 보니, 현재 목록에 Gemini 4 Argon과 Gemini 3.8 Flash가 모두 없다. 지금 목록은 Gemini 4 Neon(low·medium·high·xhigh), Carbon(low·medium·high), Hydrogen(low·medium·high·xhigh)과 Orchestrator 3종, Claude 5.5다. 표를 아래처럼 바꿨다.

2026-11-16 사용자 결정: Claude·GPT 토큰 절약을 위해 agy를 **자족 작업의 1순위 채널**로 자동 배정에 넣는다. 규칙은 `.agents/skills/jev-model-routing/SKILL.md`의 §1 "Antigravity 채널"·"agy 폴백"과 §4 ③을 따른다.

| 티어(가설) | agy `--model` | 표시 이름 | 호출 확인 |
|---|---|---|---|
| T4 | `gemini-4-neon-high` | Gemini 4 Neon (High) | 응답 `OK` (12-12) |
| T3 | `gemini-4-neon-medium` | Gemini 4 Neon (Medium) | 응답 `OK` (12-12) |
| T2 | `gemini-4-neon-low` | Gemini 4 Neon (Low) | 응답 `OK` (12-12) |
| T1 | `gemini-4-hydrogen-medium` | Gemini 4 Hydrogen (Medium) | 응답 `OK` (12-12) |
| T0 | `gemini-4-hydrogen-low` | Gemini 4 Hydrogen (Low) | 응답 `OK` (12-12) |

- **티어 배치는 가설이다.** 성능 비교 자료는 확인하지 않았다. 근거는 agy changelog뿐이다: Neon이 가장 늦게 추가됐고(1.5.13) xhigh가 있으며 Orchestrator 플래너로도 쓰인다. Orchestrator는 Carbon(High)으로 계획하고 Hydrogen(High)에 실행을 넘긴다. Auto 모드의 명령 검토도 Hydrogen에서 돈다. 그래서 Neon을 Argon 자리(T2~T4)에, Hydrogen을 Flash 자리(T0·T1)에 놓았다. 로그(§9)로 보정하기 전까지 고정 사실로 쓰지 않는다.
- `gemini-4-carbon-*`(호출 확인: medium `OK`), `gemini-4-neon-xhigh`, `gemini-4-hydrogen-high`·`-xhigh`, `gemini-pro-orchestrator*`는 라우터 대상이 아니다(사용자 요청 시 추가).
- Claude 5.5(`claude-opus-5-5-*`, `claude-sonnet-5-5-*`)도 agy에서 보이지만, Claude는 Agent 도구 채널을 그대로 쓴다.
- 추론 강도는 모델 ID 접미사에 들어 있다. `--effort`는 따로 붙이지 않는다.
- 호출 템플릿(읽기 전용 기본):
  ```
  agy -p "<프롬프트>" --model <위 표의 ID> --mode plan --output-format text
  ```
  - 파일 수정을 맡길 때만 `--mode accept-edits`, 작업 폴더는 `--add-dir`로 좁힌다. `--dangerously-skip-permissions`는 쓰지 않는다.
  - `--print-timeout`으로 시간 상한을 둔다(기본 0 = 턴이 끝날 때까지 대기).
  - 호출 후 출력이 비었거나 로그인·한도 오류면 실패로 보고 같은 티어의 GPT(Codex)로 폴백한다. GPT도 한도면 Claude로 간다.
- 계정 로그인은 사용자가 Antigravity 앱에서 직접 한다. agy는 그 세션을 빌려 쓴다.
- API 키 과금과 구독은 별개다. agy 호출은 구독 한도 안에서 처리되는 것으로 보이지만, 한도 소진 시 동작은 아직 확인하지 않았다.
