# phase-session-dispatch — Antigravity (AGY) 호스트 절차

> 이 파일은 **현재 실행 중인 에이전트가 Antigravity (AGY)** 일 때만 읽는다. 공통 원칙·브리프 템플릿·보고 반영 규칙은 상위 [SKILL.md](../SKILL.md)를 따른다.

## 만들기 전 확인 (총괄)

1. `git status --short`를 본다. 커밋 안 된 변경이 새 worktree 세션에 필요한 것이면 사용자에게 먼저 커밋할지 묻는다(worktree는 `HEAD` 커밋 기준으로 분기).
2. 승인된 phase끼리 의존·파일 겹침이 있는지 `.planning/ROADMAP.md`로 확인한다. 겹치면 사용자에게 알리고 순서를 묻는다.
3. 같은 phase의 worktree(`git worktree list`) 또는 기존 AGY 세션(`ConversationService/ListConversations`, `tags: ["gsd-phase-{NN}"]`)이 이미 있는지 확인한다. 있으면 새로 만들지 않고 기존 세션 링크(`conversation://<id>`)를 안내한다.

## 세션 만들기 (기본값: 자동 생성 = `git worktree` + `CreateConversation`)

사용자가 별도로 `"UI 포크로 할게"`라고 지정하지 않는 한 **자동 생성**을 기본으로 수행한다.

### 1단계: Phase 전용 Git Worktree 생성

`.claude/worktrees/`는 `.git/info/exclude`에 이미 제외되어 있으므로 이곳에 격리 worktree를 만든다(브랜치 템플릿: `gsd/phase-{NN}-{slug}`).

```powershell
git worktree add ".claude/worktrees/phase{NN}-{slug}" -b "gsd/phase-{NN}-{slug}"
```

(이미 해당 브랜치가 있으면 `-b` 없이 체크아웃하거나 사용자에게 기존 브랜치 재사용 여부를 확인한다.)

### 2단계: `ConversationService/CreateConversation`으로 독립 세션 자동 생성

내장 `conversations` 스킬 규격에 따라 로컬 Language Server에 UTF-8 JSON POST 요청을 보낸다(한글 깨짐 방지를 위해 PowerShell에서는 반드시 `UTF8.GetBytes`를 쓴다).

- 초기 프롬프트에는 상위 `SKILL.md`의 **브리프 템플릿**에 더해 아래 **Worktree 경로 강제 문구**를 맨 위에 붙인다(새 세션의 기본 쉘 경로가 메인 루트이므로 반드시 명시해야 한다):
  ```text
  [필수 작업 경로] 모든 파일 읽기·수정·테스트·커밋·외부 CLI(-C)는 반드시 worktree 절대경로 `{worktree_abs_path}` 안에서만 수행한다. 메인 루트(`d:\MyProject\NovelScript`)의 파일은 절대 수정하지 않는다.
  총괄 세션: conversation://{orchestrator_conversation_id}
  ```

```powershell
$payload = @{
  projectId = $env:ANTIGRAVITY_PROJECT_ID
  title     = "Phase {NN} {phase 이름}"
  tags      = @("gsd-phase", "gsd-phase-{NN}")
  prompt    = @(@{ text = $briefText })
} | ConvertTo-Json -Depth 5

$res = Invoke-RestMethod -Method Post `
  -Uri "http://$($env:ANTIGRAVITY_LS_ADDRESS)/product.v1.ConversationService/CreateConversation" `
  -Headers @{
    "Connect-Protocol-Version" = "1"
    "x-antigravity-csrf-token" = $env:ANTIGRAVITY_CSRF_TOKEN
  } `
  -ContentType "application/json; charset=utf-8" `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($payload))

$res.conversation.id
```

- 샌드박스가 로컬 포트 호출을 차단하면 해당 명령만 샌드박스 밖 실행 승인을 받아 재실행한다.
- 생성 직후 사용자에게 `[Phase {NN} {phase 이름}](conversation://<생성된-id>)` 클릭 링크와 worktree 경로·브랜치 이름을 한 줄로 알린다.

### 보조 대안: 앱 UI 수동 포크 (사용자가 요청할 때만)

사용자가 대화 히스토리까지 복제하고 싶어 UI 포크를 택한 경우, 총괄이 세션을 생성하지 않고 **브리프 블록만 출력**한 뒤 사용자에게 *"이 응답 우측 포크 아이콘 → `Fork in New Git Worktree`를 클릭하고 새 세션에 위 브리프를 붙여넣어 시작하세요"*라고 안내한다.

## 보고 전달 및 세션 종료 (AGY)

- AGY의 독립 상위 세션끼리는 자동 푸시 메시지가 없으므로, phase 세션에서 사용자가 `"검증 끝"` / `"반영해"`라고 승인하면 phase 세션이 **총괄 보고 요약 1덩어리**(phase, 브랜치 `refs/heads/gsd/phase-...`, worktree 경로, 충족 요구사항 ID, 남은 이슈, 완료 plan 수)를 출력하고 커밋을 마친다.
- 사용자가 총괄 세션에서 `"Phase {NN} 반영해"`라고 지시하면(요약을 붙여넣거나 phase 번호만 지목), 총괄은 `git -C <worktree> status` 및 `git log -1 <branch>`로 커밋 완료를 확인한 뒤 상위 `SKILL.md`의 **보고를 받은 뒤** 절차를 수행한다.
- 종료(보관) 대상 세션(예: UI-SPEC까지 끝난 discuss 세션 또는 완료된 phase 세션)은 `git -C <worktree> status`가 깨끗한지 확인한 뒤:
  1. `ConversationService/UpdateConversation`으로 `annotations: { archived: true }` 처리한다.
  2. 필요 시 `git worktree remove <worktree>`로 폴더만 정리하되, **`gsd/phase-*` 브랜치는 사용자의 병합 지시가 있을 때까지 절대 삭제·병합하지 않는다** (`git branch --list 'gsd/phase*' 'claude/phase*'`로 보존 확인).
