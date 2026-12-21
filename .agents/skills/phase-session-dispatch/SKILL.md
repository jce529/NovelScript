---
name: phase-session-dispatch
description: "Use when /gsd:manager (or the user) is about to dispatch discuss/plan/execute for a phase, or asks to run approved phases in their own sessions. Creates one dedicated session per user-approved phase only, keeps the orchestrator session for progress tracking, and reflects verified results into STATE/ROADMAP. Trigger on: gsd manager dispatch, 'phase 12, 13 세션으로', 'phase 세션 만들어', 하위 세션 보고 반영."
---

# phase-session-dispatch

GSD manager(총괄 세션)에서 사용자가 **승인한 phase에 한해** phase 전용 격리 세션을 만들어 맡기고, 그 결과를 총괄이 반영하는 절차. 원본은 이 문서(`.agents/skills/phase-session-dispatch/SKILL.md`)다.

## 호스트별 절차 로드 (자기 호스트 파일 하나만 읽을 것)

토큰 절약을 위해 실행 중인 에이전트에 해당하는 하위 문서 **하나만** 추가로 읽고 다른 호스트 문서는 읽지 않는다:

- **Claude Code Desktop 실행 중:** [hosts/claude.md](hosts/claude.md)
- **Antigravity (AGY) 실행 중:** [hosts/agy.md](hosts/agy.md) (기본값: `git worktree` + `CreateConversation` 자동 생성)

## 언제 쓰나

- GSD manager가 Discuss / Plan / Execute를 dispatch하려는 모든 순간. 기본 인라인·백그라운드 서브에이전트 동작 대신 이 절차를 따른다.
- 사용자가 "phase 12, 13 세션으로 돌려줘"처럼 직접 요청할 때.

## 원칙

1. **승인한 phase만 세션을 만든다.** 사용자가 phase 번호를 명시해 허용한 것(예: "12, 13")만 대상이다. manager 메뉴의 "Continue"처럼 여러 액션을 묶은 선택이면, 대상 phase 목록을 한 줄로 보여주고 확인받은 뒤에 만든다. 추천된 phase라도 승인 전에는 만들지 않는다.
2. **phase 하나 = 세션 하나.** 승인한 phase 수만큼만 만든다. 12, 13을 허용하면 세션 2개이고, 총괄 세션은 그대로 남는다.
3. **총괄 세션은 진행도만 본다.** STATE / ROADMAP / REQUIREMENTS / SSOT / 그래프는 총괄만 수정한다. 논의·plan·실행·UAT·버그 처리 같은 세부는 phase 세션이 한다.
4. **하위 결과의 검증은 사용자가 phase 세션에서 한다.** 총괄은 그 보고를 받아 반영만 하고, 결과물을 다시 감사하지 않는다.

## 브리프 템플릿

```
Phase {NN} ({이름}) 담당 세션이다. 총괄 세션이 사용자 승인 후 만들었다.

필수로 읽을 것: AGENTS.md, 현재 호스트 진입 문서(CLAUDE.md 또는 GEMINI.md), .planning/STATE.md,
.planning/ROADMAP.md의 이 phase 항목, {phase_dir}/ 안의 CONTEXT / RESEARCH / UI-SPEC / PLAN (있는 것).
요구사항 ID: {IDs}
시작 단계: {discuss | plan | execute | verify} (현재 상태: {STATE 기준 한 줄})

규칙
- 수정 범위는 {phase_dir}/ 와 이 phase의 코드·테스트뿐이다.
- .planning/STATE.md, ROADMAP.md, REQUIREMENTS.md, docs/SSOT-*.md, graphify-out/ 은 수정하지 않는다. 총괄이 반영한다.
- 논의·plan 승인·UAT는 사용자와 이 세션에서 직접 한다. 결정이 필요하면 사용자에게 묻는다.
- 모델 배정은 jev-model-routing 스킬(자기 호스트의 hosts/*.md 포함)과 AGENTS.md의 외부 AI 호출 규칙을 따른다.
- 버그는 bug-plan → bug-execute → bug-complete로 처리한다.
- 사용자가 "검증 끝" / "반영해"라고 한 뒤에만 총괄에 보고한다. 보고에는 phase, 브랜치, 충족한 요구사항 ID, 남은 이슈, 완료한 plan 수를 한 덩어리로 적는다.
```

## 보고를 받은 뒤 (총괄)

1. 보고가 사용자의 "검증 끝"을 거친 것인지 확인한다. 아니면 반영하지 않고 사용자에게 확인을 묻는다.
2. 반영한다: `node "$HOME/.claude/get-shit-done/bin/gsd-tools.cjs" roadmap update-plan-progress <phase>` → STATE.md 갱신 → `traceability-sync` 스킬 절차(REQUIREMENTS → ROADMAP → STATE → SSOT → `graphify update .` → `python3 scripts/graph-link-requirements.py`).
3. 동기화 결과를 커밋한다. 이때 phase 브랜치는 병합하지 않는다.
4. 브랜치 병합은 사용자가 지시할 때만 한다. 병합 전에는 각 브랜치를 `refs/heads/...` 전체 이름으로 알리고 묻는다.
5. 대시보드(manager)로 돌아가 다음 승인을 기다린다.

## discuss 세션 종료 (2026-11-18 사용자 지시)

- discuss로 시작한 phase 세션은 **UI-SPEC까지 끝나면 종료(보관)한다.** UI phase가 아니면 discuss(CONTEXT)까지가 끝이다. plan은 그 세션에서 이어가지 않고, 필요할 때 새 세션으로 만든다.
- 종료 전에 총괄이 확인한다: 보고를 반영했는지, worktree에 커밋 안 된 변경이 없는지(`git -C <worktree> status`), 산출물이 phase 브랜치에 커밋돼 있는지.
- 보관한 뒤 phase 브랜치(`claude/phase*` 또는 `gsd/phase-*`)가 남았는지 확인한다. 브랜치는 병합 지시가 있을 때까지 그대로 둔다.

## 하지 않는 것

- 승인 없는 phase 세션 생성, 승인된 수를 넘는 생성.
- 총괄에서 phase 세부 논의·plan 결정.
- 하위 세션의 브랜치를 사용자 지시 없이 병합하거나 push.
