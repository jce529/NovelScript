# phase-session-dispatch — Claude Code 호스트 절차

> 이 파일은 **현재 실행 중인 에이전트가 Claude Code Desktop**일 때만 읽는다. 공통 원칙·브리프 템플릿·보고 반영 규칙은 상위 [SKILL.md](../SKILL.md)를 따른다.

## 만들기 전 확인 (총괄)

- `git status`를 본다. 커밋 안 된 변경이 worktree 세션에 필요한 것이면 사용자에게 먼저 커밋할지 묻는다. (worktree는 마지막 커밋 기준으로 시작한다.)
- 승인된 phase끼리 의존·파일 겹침이 있는지 ROADMAP으로 확인한다. 겹치면 사용자에게 알리고 순서를 묻는다.
- 같은 phase의 세션이 이미 있는지 `list_sessions`로 본다. 있으면 새로 만들지 않고 그 세션에 메시지를 보낸다.

## 세션 만들기

phase마다 `mcp__ccd_session__start_session`을 쓴다. 호출 직전 메시지에 굵은 제목과 한 문장을 쓴다. 두 개 이상이면 먼저 `mark_chapter`로 묶는다.

- `initiation`: `user_asked` (사용자가 승인했으므로)
- `context`: `fresh`
- `use_worktree`: `true` (쓰기 작업이고 phase끼리 병렬이므로)
- 세션 이름·제목: `Phase {NN} {phase 이름}`
- 초기 프롬프트: 상위 `SKILL.md`의 **브리프 템플릿** 그대로 전달.

## 세션 종료·추가 주의 (Claude)

- discuss 세션 보관 후 `git branch --list 'claude/phase*'`로 phase 브랜치가 남았는지 확인한다. 브랜치는 병합 지시가 있을 때까지 그대로 둔다.
- 클라우드 세션은 사용하지 않는다(보고가 돌아오지 않으므로). 사용자가 요청할 때만 쓴다.
