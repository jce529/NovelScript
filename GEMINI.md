# Antigravity (AGY) 프로젝트 규칙

- **언어**: 사용자와의 모든 대화는 한국어로 진행한다. (`AGENTS.md` 규칙은 자동 병합 로드됨)
- **다음 할 일 · 부족한 부분**: 코드 탐색 전에 `.planning/gaps/` 최신 점검 문서와 `.planning/STATE.md`를 먼저 읽고 STATE 기준으로 대조한다.

## GSD 워크플로 · 세션 분리 · 모델 라우팅 (AGY 브리지)

- **GSD 도구·원본 경로**: 상태 조회·진행도 갱신은 `node "$HOME/.claude/get-shit-done/bin/gsd-tools.cjs" <명령>`(예: `init manager`, `roadmap update-plan-progress <phase>`)을 실행한다. 세부 워크플로·역할 지침은 필요할 때만 `~/.claude/get-shit-done/workflows/*.md` 및 `~/.claude/agents/gsd-*.md`를 참조한다.
- **총괄(Manager) · Phase 세션 분리**: phase dispatch 또는 세션 분리 요청 시 `phase-session-dispatch` 스킬(`SKILL.md` → `hosts/agy.md`만 읽기)을 따른다. 기본값은 승인된 phase별 `.claude/worktrees/` 격리 worktree + `CreateConversation` 독립 세션 자동 생성이다.
- **모델 배정 · CLI 에이전트 구동**: 모델 선택·외부 CLI 호출 시 `jev-model-routing` 스킬(`SKILL.md` → `hosts/agy.md`만 읽기)을 따른다. 기본값은 **`Gemini ↔ Codex(GPT)` 2계열 교차 모드**(사용자 허용 전까지 Claude 호출 0)다.
  - `plan-phase`: Planner는 `codex exec -m gpt-6-sol -c model_reasoning_effort=medium`(파일 내용 대신 경로만 적은 scratch 프롬프트 파일 입력, 출력 리다이렉트), Checker는 AGY 읽기 전용 서브에이전트(`~/.claude/agents/gsd-plan-checker.md` 기준, `VERIFICATION PASSED`/`ISSUES FOUND` 판정만 반환, 수정 루프 최대 3회).

## 동기화 · UI · 버그 규칙

- **로드맵·그래프 동기화**: plan/phase 실행 직후 `gsd-tools.cjs roadmap update-plan-progress <phase>`로 `.planning/ROADMAP.md` 체크박스·Progress 표를 일치시키고, phase 상태 변경·점검 시 `traceability-sync` 스킬을 따른다.
- **UI 설계·목업**: UI 설계 이어가기 요청 시 `.planning/design/UI-DESIGN-RESUME.md`와 `UI-DESIGN-BACKLOG.md`를 먼저 읽는다. UI phase는 `UI-SPEC.md` 승인에 더해 브라우저 확인용 예시 목업(Artifact/HTML) 제공까지가 완료 조건이다.
- **버그 처리**: 발견·조사·수정·정리는 `bug-plan` → `bug-execute` → `bug-complete` 세 스킬로 진행한다.
