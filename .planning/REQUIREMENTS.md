# Requirements: NovelScript

**Defined:** 2026-08-25
**Core Value:** 작가가 이 IDE로 실제로 반복해서 집필하고, 독자가 그 결과물에 몰입해서 완독·연독한다 — 창작과 소비 양쪽 루프가 동시에 성립해야 의미가 있다.

## v1 Requirements

### Auth (AUTH)

- [x] **AUTH-01**: User can sign up/log in via social login (Kakao 또는 Google 중 1개 이상)
- [x] **AUTH-02**: One account serves both reader and writer roles — no separate signup flow; a "글쓰기 시작하기" entry point upgrades the same account
- [x] **AUTH-03**: User session persists across visits/browser refresh
- [ ] **AUTH-04**: User can sign up with email + password (verification mail required); duplicate emails (including social-registered) get an "already registered" notice, no auto-linking
- [ ] **AUTH-05**: User can log in/out with email + password; unverified, wrong-password and soft-deleted accounts get distinct, non-enumerating messages
- [ ] **AUTH-06**: User can reset a forgotten password via emailed link
- [ ] **AUTH-07**: 본인 확인(카카오·구글 연결 또는 번호 인증)이 없는 로그인 계정의 조회·완독 기록은 랭킹 입력 지표에 새로 집계하지 않는다(기존 누적값 유지)
- [ ] **AUTH-08**: 본인 확인이 없는 계정은 회차를 유료로 발행할 수 없다(무료 발행·초안·AI 작성은 허용)
- [ ] **AUTH-09**: 이메일로만 가입한 사용자가 계정 설정의 '본인 확인' 섹션에서 카카오·구글 계정을 연결해 본인 확인을 마치고, 확인 상태를 보며, 연결을 마치면 시작한 화면으로 돌아온다
- [ ] **AUTH-10**: 이미 다른 계정에 연결된 카카오·구글 계정은 연결을 막고 다음 할 일을 안내한다. 화면에서 연결을 해제할 수 없고 계정 합치기는 하지 않는다
- [ ] **AUTH-11**: 본인 확인이 없는 작가에게 회차 발행 설정에서 유료 선택이 막혀 있음을 미리 알리고 확인하러 가는 링크를 준다(서버가 유료 발행을 막을 때의 오류 문구에도 같은 링크)

### Knowledge Base (KB)

- [x] **KB-01**: Writer can create, edit, and delete KB documents across 5 templates (인물/장소/사건/세력/아이템)
- [x] **KB-02**: Writer can browse their KB documents in an IDE-style folder/file tree, organized by template type (인물/장소/사건/세력/아이템), scoped per work (amended in Phase 2 discussion — see `.planning/phases/02-studio-core-writer-loop-no-ai/02-CONTEXT.md`; supersedes the original "flat, filterable list" framing)
- [x] **KB-03**: Writer can create new folders (not just documents) at any point in the KB tree except the two root containers themselves (the work root and the account-shared root) — including brand-new user-defined top-level folders directly under a work or under the account-shared space, with no template auto-applied to user-defined folders (added in Phase 04.1 discussion — see `.planning/phases/04.1-kb/04.1-CONTEXT.md`)
- [x] **KB-04**: The account-level KB space is a "계정 공유 폴더" root containing multiple top-level shared folders (the existing `template` folder plus any user-created shared folders, e.g. world-bible content meant to be reused across works); every document inside it is mentionable (`@`) from any of the writer's works, one-directionally (added in Phase 04.1 discussion)
- [x] **KB-05**: 회차(chapters) appear as a fixed, locked "회차" folder inside each work's KB tree (alongside template/인물/장소/사건/세력/아이템), and writers can create sub-folders inside it to organize episodes (e.g. story arcs); individual chapter items keep all existing fields/behavior (title, draft/publish state, price tier, view count) unchanged — chapters remain a distinct, non-mentionable content type, not merged into generic KB documents (added in Phase 04.1 discussion)

### Editor / AI Generation (EDIT)

- [x] **EDIT-01**: Writer can insert `@`-mention references to KB documents via autocomplete search by name/type
- [x] **EDIT-02**: Writer can see a visible list of currently-mentioned/in-context documents before generating
- [ ] **EDIT-03**: Writer can select one of 3 tone presets (초보자/중급자/자유형), with 자유형 offering a custom-instruction textarea
- [x] **EDIT-04**: Writer can trigger AI generation that sends mentioned KB docs + preset + instruction to Gemini and inserts the result into the canvas
- [x] **EDIT-05**: Writer sees a token/cost estimate before generating

### Content / Publishing (CONT)

- [x] **CONT-01**: Writer can create and save chapter drafts with title and order
- [x] **CONT-02**: Writer can publish a chapter, marking it free or paid with a price
- [x] **CONT-03**: Writer can edit or unpublish their own chapters after publishing

### Reader / Discovery (READ)

- [x] **READ-01**: Reader can browse a discovery feed showing cover, title, synopsis, and a simplified ranking signal (views/likes/next-chapter click-through)
- [x] **READ-02**: Reader can read chapters in a viewer with prev/next chapter navigation and a table of contents
- [x] **READ-03**: Reader can adjust 5 viewer settings (글꼴·모드 라이트/다크/시스템·크기·여백·줄간격) in the viewer; settings persist in a 1-year cookie (`ns_viewer`)
- [x] **READ-04**: Reader's last-read chapter **and in-chapter scroll position** are remembered and resumed on return (이어보기). Per-chapter scroll/active-time state is the completion source (0024·0025, server-judged `complete_chapter`)
- [x] **READ-05**: Reader can report a novel or chapter for review from the detail page or viewer
- [x] **READ-07**: Reader can toggle a per-work new-chapter notification subscription (알림) from the work detail page header, login-gated; subscription state persists to the account. Actual delivery channel (push/email/in-app inbox) is not defined by this requirement and remains open for a later phase — v1 scope is the subscription toggle and its persisted state only.
- [x] **READ-08**: Reader can save/unsave a work to a personal 선호작 (bookmark) list from the work detail page header, login-gated — distinct from the 좋아요 (like) action, which remains a separate count-based control.
- [x] ~~**READ-09**~~: **Superseded/Removed** — 2026-10-12 결정으로 홍보 배너를 제거했다. 홈 구조는 READ-01 보완(03-10 홈 4구역)으로 대체한다. ID는 이력용으로 유지한다.

### Payments (PAY)

- [ ] **PAY-01**: User can purchase tokens through Toss Payments and see the charge reflected as a wallet balance
- [ ] **PAY-02**: User can spend tokens to unlock a paid chapter, with balance deducted atomically at unlock time; the chapter's author is credited 90% of the spent tokens, with the remaining 10% retained as a platform fee. This 90/10 split is a **provisional figure** (not final — subject to revision), and must be implemented behind a single adjustable constant rather than hardcoded inline (see `.planning/phases/06-paid-chapter-unlock/06-CONTEXT.md` D-10)
- [ ] **PAY-03**: Wallet balance is only credited by a verified Toss webhook event, never by a client-side redirect/return callback

### Admin / Moderation (ADMIN)

- [ ] **ADMIN-01**: Admin can view a queue of open reports (reporter, target content, reason category, timestamp, status)
- [ ] **ADMIN-02**: Admin can unpublish/blind a specific chapter
- [ ] **ADMIN-03**: Admin can warn, suspend, or ban a user account with a logged reason, and view that user's past reports/actions
- [x] **ADMIN-04**: Admin can mark a report resolved or dismissed with a short note

## v1.1 Requirements (멀티 프로바이더 AI · BYOK · 구독형 AI MCP)

**Defined:** 2026-09-16 · **Milestone:** v1.1 · **Phases:** 8~15 (v1.0 잔여 Phase 5/6/7은 별도 트랙)

### 프로바이더 추상화 · 선택 (PROV)

- [x] **PROV-01**: 작가가 공통 프로바이더 어댑터로 이관된 뒤에도 기존과 똑같이 Gemini로 생성할 수 있다 — 멘션 주입, 3단계 프리셋, 4종 문체, `[REPLY]/[DRAFT]/[DOCUMENT]` 초안·제안 파싱이 모두 그대로 동작한다
- [x] **PROV-02**: 작가가 OpenAI 모델을 선택해 본문 생성·어시스트를 받을 수 있다 (비스트리밍, 고정 base URL)
- [x] **PROV-03**: 작가가 Anthropic 모델을 선택해 본문 생성·어시스트를 받을 수 있다 (비스트리밍, 고정 base URL)
- [x] **PROV-04**: 작가가 계정 설정에서 기본 제공자·모델을 지정하고, AI 패널 드롭다운에서 이 대화 동안 다른 제공자·모델로 전환할 수 있다(새 대화는 계정 기본값으로 시작) — 2026-12-21 개정: 원래 "이번 호출만", Phase 15 BUG-04(`8cfd528`)로 대화 동안 유지로 바뀐 것을 사용자가 확정(Phase 15 BUG-09)
- [ ] **PROV-05**: 모델 피커는 서비스 키 모델을 숨기지 않고, 호출 불가 모델은 선택 불가(비활성+안내)로 표시한다. 호출 가능 여부는 서버가 실제 키 유무와 BYOK 키의 연결 상태·검증 모델 교집합으로 판정하며, 각 항목의 BYOK / 서비스 키 배지로 비용 주체를 보여 준다. 서비스 키 없는 모델은 AI_PROVIDER_FIXTURE에서도 같은 규칙을 적용하고 서버 호출 경로에서 거부한다(전역 모드 토글 없음).
- [x] **PROV-06**: 선택한 제공자·모델을 쓸 수 없을 때 작가는 무엇으로 대체됐는지 화면에서 보고 진행 여부를 결정한다 — 서비스 키↔BYOK 간 조용한 전환은 일어나지 않는다
- [x] **PROV-07**: 서비스 키 모드에서 작가는 선택한 제공자·모델의 실제 단가가 반영된 비용 추정치를 생성 전에 본다 (Gemini 단가를 다른 제공자에 재사용하지 않는다)

### BYOK 키 관리 (BYOK)

- [x] **BYOK-01**: 작가가 계정 설정 화면에서 제공자별로 자신의 API 키를 등록할 수 있다 (제공자당 1개)
- [x] **BYOK-02**: 서버가 저장 전에 제공자의 모델 목록 엔드포인트로 키의 유효성·소유권을 검증하고, 실패하면 활성 키로 저장하지 않는다 (실제 생성 호출로 검증해 사용자에게 과금하지 않는다)
- [x] **BYOK-03**: 저장된 키는 제공자·끝 4자리·등록일과 `연결됨/검증 실패/미등록` 상태로만 표시되고, 평문은 클라이언트 응답이나 로그로 다시 노출되지 않는다
- [x] **BYOK-04**: 작가가 키를 삭제할 수 있고, 삭제 시 해당 제공자가 어떻게 되는지 안내받는다. 삭제된 키가 기본 선택이었다면 선택이 자동 대체된다. 교체는 삭제 후 재등록으로 이뤄진다
- [x] **BYOK-05**: 무효·폐기된 키 / 레이트리밋 / 크레딧 소진 / 타임아웃·장애 네 가지 실패가 각각 구분되는 메시지로 안내되고, 경우마다 키 상태 변화와 재시도 동작이 다르다 (무효 키만 `검증 실패`로 표시, 자동 재시도 없음, 서비스 키로 자동 폴백하지 않음)
- [x] **BYOK-06**: BYOK 모델로 호출하면 플랫폼 토큰이 전혀 차감되지 않고, 지갑 잔액이 0이어도 호출이 차단되지 않는다
- [x] **BYOK-07**: 작가가 이번 달 제공자별 BYOK 호출 수·토큰 수를 볼 수 있다 (금액은 표시하지 않음 — Phase 11 D-09)
- [x] **BYOK-08**: BYOK 모델을 선택하면 AI 패널의 지갑 토큰 비용 게이지가 숨겨진다
- [x] **BYOK-09**: BYOK 호출은 서비스 키 호출보다 높은 1회 출력 토큰 상한을 사용한다

### AI 과금 경로 (COST)

- [x] **COST-01**: 서비스 키 호출의 토큰 차감이 멱등하다 — 같은 호출이 재시도돼도 두 번 차감되지 않는다 (현재 매 호출 랜덤 `reference_id`를 넘겨 RPC 중복 방지가 무력화된 상태를 수정)
- [ ] **COST-02**: 모든 AI 호출이 지갑 원장과 분리된 사용 기록에 남아 제공자·모델·토큰 수를 조회할 수 있다 — 지갑 원장에는 0원 행이 기록되지 않는다

### MCP 서버 (MCP)

- [ ] **MCP-01**: 작가가 Claude에서 NovelScript를 커스텀 커넥터로 연결하고, OAuth 계정 연결로 자기 계정 데이터에만 접근하도록 승인할 수 있다
- [x] **MCP-02**: 연결된 AI가 작가의 작품 목록·회차 목록·회차 본문을 조회할 수 있다
- [x] **MCP-03**: 연결된 AI가 작가의 설정집 문서를 검색하고 내용을 읽을 수 있다
- [x] **MCP-04**: 연결된 AI가 멘션 방식 집필 컨텍스트 번들(설정집 + 프리셋 + 문체 조합)을 한 번에 받아 앱 안에서와 같은 구성으로 초안을 쓸 수 있다
- [ ] **MCP-05**: 연결된 AI가 특정 회차에 '제안된 초안'을 저장할 수 있고, 기존 본문은 어떤 경우에도 덮어쓰이지 않는다 (본문 직접 수정 툴 자체를 제공하지 않는다)
- [ ] **MCP-06**: 연결된 AI가 설정집 문서의 신규 생성안 또는 기존 문서 수정안을 제안할 수 있고, 수정안은 작가가 원문과 나란히 비교해 수락/거절한다
- [ ] **MCP-07**: 작가가 스튜디오에서 MCP로 도착한 초안·제안을 출처(어느 클라이언트에서, 언제)와 함께 검토하고 수락 또는 거절할 수 있다
- [ ] **MCP-08**: 작가가 NovelScript에서 연결된 클라이언트 목록과 마지막 사용 시각을 보고 연결을 해제할 수 있으며, 해제 후에는 해당 토큰의 접근이 즉시 차단된다
- [x] **MCP-09**: 모든 MCP 툴에 읽기/쓰기 성격 annotation이 붙어, 클라이언트가 읽기 툴에 불필요한 확인을 요구하지 않는다

### AI 문서 계획 · 저장 (AIDOC)

- [ ] **AIDOC-01**: 설정 문서 생성 전에 Jev가 서버가 제공한 제한된 후보 안에서 작업 종류·문서 카테고리·저장 폴더·템플릿을 계획하고, 확신도가 낮으면 문서 생성을 강행하지 않고 추가 질문으로 전환한다
- [ ] **AIDOC-02**: Gemini가 Jev가 선택한 템플릿의 제목·필수 섹션·순서를 유지해 문서를 생성하고, 작가는 생성 결과와 추천 저장 위치·템플릿을 확인하고 변경할 수 있다
- [ ] **AIDOC-03**: AI 제안 저장과 @멘션 빠른 추가는 사용자가 선택한 실제 폴더를 서버에서 소유권·작품·범위·카테고리·삭제 상태까지 재검증한 뒤 저장하며, 위치가 유효하지 않으면 다른 폴더로 조용히 대체하지 않는다
- [ ] **AIDOC-04**: Jev 계획은 정답셋 오프라인 평가·후보 순서 교란 평가·그림자 운영을 거쳐 품질 기준을 충족한 뒤 활성화되고, 데이터 처리 정책 검토 전에는 실제 작품 본문을 프로덕션 Jev 호출에 보내지 않는다

### 스튜디오 작업 흐름 (STUDIO)

- [x] **STUDIO-01**: 작가가 계정 설정에서 제공자별 BYOK 연결 상태와 키 끝 4자리를 바로 확인하고 관리 페이지로 이동할 수 있다
- [x] **STUDIO-02**: 작가가 설정 문서 편집 화면에서 회차와 동일한 AI 패널로 대화할 수 있고, 현재 문서가 컨텍스트로 쓰이며 초안 삽입·문서 제안 저장이 동일하게 동작한다
- [x] **STUDIO-03**: 작가가 로컬 .md/.txt를 업로드해 설정 문서로 일괄 저장하거나 이번 대화에만 첨부할 수 있고, Jev 자동 분류 시 기존 트리 위의 제안 배치를 드래그앤드롭으로 수정·승인한 뒤에만 그 배치대로 저장된다 (저장 시 서버가 폴더를 재검증)
- [ ] **STUDIO-04**: 스튜디오가 모바일 세로 화면에서 가로 스크롤 없이 사용 가능하다 (작품 사이드바·편집기·AI 패널·계정/설정 페이지)

### 작가용 작품 홈 (WORKHOME)

- [x] **WORKHOME-01**: 작가가 작품 홈에서 전체 회차·공개·미공개 3칸 현황을 기존 데이터(`listChapters`)만으로 볼 수 있다
- [x] **WORKHOME-02**: 첫 연재를 마칠 때까지 4단계 연재 시작 가이드(체크리스트 + 진행 막대)가 보이고, 4단계를 모두 마치면 가이드가 사라진다
- [x] **WORKHOME-03**: 가이드가 끝난 뒤 회차 목록·세계관 설정·타임라인·가지 치기 고정 바로가기 4개 카드가 상태 문구와 함께 보인다
- [x] **WORKHOME-04**: 홈은 개요, 17-07 왼쪽 트리는 탐색 역할을 유지하며 트리 구조는 바뀌지 않는다
- [x] **WORKHOME-05**: 회차가 0개인 새 작품은 현황 3칸을 숨기고 가이드만 크게 보여 주며, 작업 화면 카드는 접혀 있고 트리 빈 폴더에 안내 문구가 있다
- [x] **WORKHOME-06**: 모바일에서는 하단 `집필` 탭 안에 홈이 들어가고 현황 2x2, 작업 화면 세로 목록(행 44px 이상), 가이드 버튼 전체 폭 알약으로 보인다
- [x] **WORKHOME-07**: 승인된 UI-SPEC과 최종 목업대로 실제 화면이 구현되고, 시안에 없는 UI는 목업을 먼저 보여 준 뒤 넣는다

### 버그 수정 통합 (BUGFIX)

- [ ] **BUGFIX-01**: AI 응답이 잘렸을 때 원인(잔액 캡 / 요청당 출력 상한 / thinking 토큰 소진)에 맞는 안내가 표시되고, 잔액이 충분하면 "토큰 소진" 문구가 나오지 않는다
- [ ] **BUGFIX-02**: 템플릿 재생성·저장 후에도 문서 이름과 저장 위치가 의도대로 유지되고, 템플릿 카테고리 폴더의 남은 UAT 항목이 검증된다
- [ ] **BUGFIX-03**: 파일 업로드 다이얼로그가 콘솔 경고 없이 동작하고 파일 입력 기본 문구가 보이지 않는다
- [ ] **BUGFIX-04**: AI 패널 재시도가 현재 선택된 모델·제공자로 요청을 다시 보낸다
- [ ] **BUGFIX-05**: 타입체크·린트가 깨끗하고 전체 테스트 실패가 환경 요인과 실제 결함으로 분류된다

**v1.1 범위 노트**

- **MCP 인수 기준 클라이언트는 Claude.** ChatGPT는 쓰기 가능한 커스텀 커넥터를 Business/Enterprise/Edu 워크스페이스로 제한하고 Free는 커스텀 MCP 자체를 차단하므로, 개인 Plus 작가에게 MCP-05~07이 도달하지 못할 수 있다. ChatGPT는 best-effort로 문서화하며 성공 기준에 넣지 않는다.
- **1차(PROV/BYOK/COST)와 2차(MCP)는 코드를 공유하지 않는다.** BYOK는 "우리가 남의 비밀을 보관해 밖으로 호출", MCP OAuth는 "우리가 비밀을 발급해 밖에서 들어옴" — 방향이 반대이므로 하나의 '인증 페이즈'로 묶지 않는다.
- **로컬 토큰 추정이 어댑터 리팩터링의 숨은 선행 조건이다.** 원격 `countTokens`는 Gemini만 제공하므로 어댑터 시그니처에 넣을 수 없다. 사전 상한은 로컬 추정, 사후 차감은 제공자가 반환한 실사용량 기준.
- **멱등 차감(COST-01)이 재시도 로직보다 먼저 와야 한다.** 순서가 뒤집히면 429 재시도가 이중 차감을 만든다.
- **BYOK 경로는 "상한 0인 서비스 경로"가 아니다.** 현재 `maxOutputTokens <= 0`에서 하드 에러를 던지는 분기를 BYOK에서는 구조적으로 건너뛰어야 한다.

## v1.1 확장 — 공개 출시 범위 (2026-11-13 확정: 최소 플랫폼형 + 작가 허브)

청사진(`design/UI-DESIGN-BACKLOG.md`)에 확정돼 있었으나 ID·phase가 없던 영역을 정의한다. 범위 결정: `.planning/gaps/2026-11-13-unassigned-areas-scope.md`. 화면 설계는 목업 보드(21·22·26~29번 등)가 있고, 구현 전 phase별 UI-SPEC에서 확정한다.

### 내서재 (LIB) — Phase 22

2026-11-18 Phase 22 discuss·UI-SPEC 확정(`22-CONTEXT.md` D-01~D-09, 브랜치 `claude/phase22-my-shelf-161f84`)으로 정의했다.

- [ ] **LIB-01**: 독자가 헤더 `내서재` 탭과 서브 행 4종(이어 읽기·선호작·알림 구독·소장함)으로 내서재에 진입하고, 서브 행이 곧 탭이며 선택 탭·정렬·필터·페이지가 URL에 유지된다. 비로그인은 화면 안 로그인 안내(돌아올 경로 보존), 탭마다 빈 상태 안내와 다음 행동 버튼을 보인다
- [ ] **LIB-02**: 이어 읽기 탭이 최근 읽은 순으로 작품 전체 진도 바(마지막 읽은 회차 순번 / 공개 회차 수)와 `이어 읽기` 버튼을 보이고, 숨겨진 회차는 `볼 수 없음`으로 표시한다. X는 목록에서만 숨기며(실행 취소 가능) 진도·완독 기록은 유지하고, 다시 읽으면 목록에 돌아온다
- [ ] **LIB-03**: 선호작 탭이 `최근 업데이트순`·`최근 추가순`·`제목순` 정렬을 제공하고, 안 읽은 새 회차가 있는 작품에 `새 회차` 배지를 붙인다
- [ ] **LIB-04**: 알림 구독 탭이 작품 알림(작품별 스위치)과 작가 알림(작가별 스위치, APAGE-03)을 보이고, 스위치를 꺼도 목록에 남는다(`알림 꺼짐`). 작품 알림은 `work_subscriptions`의 알림 여부 플래그로 행을 유지하며 작품 상세의 알림 버튼도 같은 플래그를 토글한다
- [ ] **LIB-05**: 소장함 탭이 소장한 유료 회차를 작품별로 묶어 `전체`·`소장중` 필터로 보이고, 소유 상태 계산은 소장/대여중/대여 만료를 구분할 수 있게 만든다(대여 필터·팝업은 Phase 33, RENT)

### 랭킹 목록 (RANK) — Phase 23

2026-11-18 Phase 23 discuss 확정(`23-CONTEXT.md`, 브랜치 `claude/phase23-ranking-eed36d`)으로 정의했다.

- [ ] **RANK-01**: 헤더 랭킹 탭·홈 `더보기 ›`에서 `/ranking`으로 진입하고, 서브 행 4종(주간 랭킹·루키 쿼터존·명예의 전당·완결작)을 URL(`?sub=`)로 유지한다
- [ ] **RANK-02**: 순위는 완독·연독 종합 점수(RDATA-03)로 매기고 정렬 3종을 제공한다. 도달 독자 5명 미만인 작품은 배지와 순위에서 모두 빼며, 카드에 순위 숫자와 `연독률 N%` 배지를 보인다(최대 100위, 24개씩 더보기)
- [ ] **RANK-03**: 주간(지난주 월~일, KST)·월간(지난달)·전체(누적) 스냅샷을 월요일 0시 예약 작업이 계산·저장하고, 기간 셀렉트로 읽는다
- [ ] **RANK-04**: 루키 쿼터존(10화 또는 5만 자 이상, 연재 시작 90일 이내)·완결작(`serial_status` 완결) 필터, 명예의 전당 준비 셸, 빈 상태 안내를 제공한다

### 완독 데이터 (RDATA) — Phase 26

- [ ] **RDATA-01**: 뷰어가 독자의 스크롤 위치(끝 기준)를 회차별로 저장하고 다시 들어오면 그 위치로 복귀시킨다 (비로그인은 저장하지 않음)
- [ ] **RDATA-02**: 회차 완독은 끝까지 스크롤하고 사람이 읽는 속도 기준 최소 읽기 시간을 넘겼을 때만 인정하며, 너무 빠른 스크롤은 미인정한다 (속도 기준 값은 phase 계획에서 확정하고 설정 상수 하나로 둔다)
- [ ] **RDATA-03**: 작품별 완독률(회차 도달 독자 중 완독 비율)과 연독률(이전 회차 완독 독자가 다음 회차를 이어 읽은 비율)이 산출된다 — 작가 본인과 본인 확인이 없는 계정(AUTH-07)의 기록은 제외한다
- [ ] **RDATA-04**: 회차 내 이탈 구간(스크롤 위치별 이탈 분포)이 집계되어 작가 대시보드(HUB-02)와 랭킹·연재 목록·세계수(WTREE-08)가 쓸 수 있는 형태로 제공된다 (기존 인기 점수는 이 지표가 안정될 때까지 병행)

### 독자 검색 (SEARCH) — Phase 27

- [ ] **SEARCH-01**: 독자가 헤더 검색창에서 작품·태그·작가를 검색하고 전체·작품·태그·작가 탭으로 결과를 본다 (자동완성 없음, 발행·공개 작품만 노출)
- [ ] **SEARCH-02**: 검색창을 누르면 `최근 검색어`(개별·전체 삭제)와 `추천 검색어`(운영 선정 + 최근 인기 검색어, `운영`·`인기` 표시, 비율은 운영 설정값)를 분리해 보여준다
- [ ] **SEARCH-03**: 작품 결과를 누르면 작품 상세로, 작가 결과(키워드가 이름에 포함된 작가 명단)를 누르면 작가 페이지(APAGE-01)로 이동한다
- [ ] **SEARCH-04**: 결과가 없으면 화면 안에 안내와 다음 행동 버튼을 보인다 (자동 이동 없음)

### 작가 페이지 (APAGE) — Phase 28

- [ ] **APAGE-01**: 독자가 작가 프로필(소개·작품 수·연재중/완결 수·구독자 수)과 공개 작품 그리드(연재 상태 필터, 업데이트·신작·인기 정렬)를 볼 수 있고, 작품 상세의 작가 이름과 검색 결과에서 진입한다
- [ ] **APAGE-02**: 독자가 `작가 알림 구독`을 켜고 끌 수 있다(로그인 필요, 구독 중 표시) — 작가의 새 작품·새 회차 알림이며 작품별 알림 구독(READ-07)과 별개로 저장된다. 실제 전달 채널은 정의하지 않고 구독 상태 저장까지가 범위다
- [ ] **APAGE-03**: 내서재 `알림 구독` 탭(Phase 22)에서 작가별 스위치로 구독을 끄면 알림만 멈추고 목록에는 남으며, 이름을 누르면 작가 페이지로 이동한다

### 댓글 (CMT) — Phase 29

- [ ] **CMT-01**: 독자·작가가 회차 댓글 창에서 댓글을 열람하고 작성한다 (익명 불가, 독자 닉네임 공개, 로그인 필요, 본인 확인이 없는 계정의 제한 여부는 phase 계획에서 확정)
- [ ] **CMT-02**: 댓글에 답글을 달 수 있고 좋아요를 누를 수 있다
- [ ] **CMT-03**: 수정은 작성자 본인만, 삭제는 작성자 본인 또는 관리자만 할 수 있다 (작가도 같은 규칙)
- [ ] **CMT-04**: 댓글·답글을 신고할 수 있다 (본인 글 제외, 사유: 욕설·비하·혐오 / 스포일러 / 광고·도배 / 기타). 작성자가 독자든 작가든 같은 기준이다
- [ ] **CMT-05**: 관리자가 `댓글 신고` 탭에서 큐·상세를 보고 댓글 숨김 · 경고 · 댓글 정지(1일·7일·30일·영구) · 계정 정지(7일·30일·영구) · 기각을 처리한다 — 기존 작품·회차 신고(ADMIN-01~04)와 탭으로 병렬
- [ ] **CMT-06**: 작가가 작품 단위로 댓글 허용 여부를 정할 수 있다 (통합 설정 허브 HUB-09의 기본값과 연결). 독자 닉네임 변경 시 이전 댓글에도 새 닉네임이 반영된다 (닉네임 변경 UI와 14일 제한은 RENT-05)

### 작가 허브 (HUB) — Phase 30~32

- [x] **HUB-01**: 작가 대시보드가 작품 카드 그리드(표지·연재 상태·무료/유료·최신 회차·업데이트일·연독률/완독률, 임시저장 작품 포함)와 `새 작품 만들기`를 보인다 — Phase 19 작품 홈과 역할을 나눈다 (RDATA-03 선행)
- [x] **HUB-02**: 선택한 작품의 통계로 KPI 4개(연독률·평균 완독률·누적 조회·선호작)와 그래프 2종(회차별 완독률 / 회차 내 이탈 구간)을 보이고 가장 크게 하락한 지점을 표시한다 (RDATA-04 선행). 작품·회차가 없으면 `데이터 없음`
- [x] **HUB-03**: 대시보드 오른쪽에 경제 관리 요약(토큰 잔액·토큰 충전·BYOK 관리 링크, 현금 환전은 비활성 `준비 중`)과 이번 달 작가 크레딧(정산 화면 링크)을 보인다
- [x] **HUB-04**: 작가가 경제 관리 상세에서 기간(7일·이번 달·30일)별 KPI·일별 누적 막대(AI 코워커 대화·AI 이미지 생성·회차 구매)·작품별/모델별 소모를 본다 (내 키 모델은 호출 수만 표시하고 `차감 없음`)
- [x] **HUB-05**: 작가가 거래 내역 표(전체·소모·충전·작가 크레딧 필터)를 보고 CSV로 내려받는다
- [x] **HUB-06**: 작가가 정산·수익 화면에서 기간·작품별 크레딧(소장·대여·누적·결제 독자 수), 일별 막대, 회차별 표를 본다 — 90/10 잠정 안내 배너를 보이고 현금 환전은 지원하지 않는다 (PAY-02 데이터 사용, 대여 건수는 대여 도입 전까지 0)
- [x] **HUB-07**: 통합 설정 허브(`/settings`)가 계정(공통: 내 계정·본인 확인·독자 닉네임·탈퇴, 지갑) / 작가(작가 전용 `/settings/writer/*`: 작가 프로필, AI 키·모델·사용량, AI 커넥터, 작품 기본값) 섹션을 좌 메뉴로 묶는다 — 에디터·프로필 메뉴에서 진입하고 기존 `/account`·`/studio/settings/*`는 새 주소로 리다이렉트한다(2026-12-15 Phase 32 discuss 확정)
- [x] **HUB-08**: 작가 프로필 설정에서 작가 이름(2~20자, 독자 닉네임과 별개)·소개를 편집하고 탈퇴(확인 문구 `탈퇴` 입력)로 이동한다
- [x] **HUB-09**: 작품 설정에서 새 작품 기본값 `댓글 허용`을 정하고, 바꾸면 이후 새로 만드는 작품에만 적용된다 — (2026-12-15 범위 축소: 작품별 유료 회차 기본 가격은 만들지 않고 플랫폼이 고정(발행 초기 10, 회차별 10·30·50·100 선택 유지). 선호작 알림·설정 문서 기본 공개·AI 이미지 표기 기본값은 각 기능 phase(알림 phase, Phase 36)가 목록에 추가)

## v1.2 후보 요구사항 — 공개 출시 이후 (2026-11-13 정의, Phase 33~37)

공개 출시 범위 밖이다. ID와 phase만 확보해 두며 착수 시 discuss에서 범위를 다시 확정한다.

### 소장·대여·정주행 (RENT) — Phase 33

- [ ] **RENT-01**: 유료 회차를 누르면 소장/대여 선택 팝업이 뜨고, 토큰이 부족하면 충전 모달로 갔다가 결제로 복귀한다 (대여 기간은 기존 `entitlements.expires_at` 사용, 스키마 변경 불필요)
- [ ] **RENT-02**: 대여 회차는 `대여중`(만료 일시 작은 글씨)과 `대여 만료`(빨간색) 두 상태만 표시하고 만료 회차를 누르면 결제 팝업이 뜬다 (대여 알림은 보내지 않음)
- [ ] **RENT-03**: 뷰어의 `정주행` 토글이 켜져 있으면 보유 토큰이 소진될 때까지 다음 화로 이동할 때마다 자동 결제하고, 소진되면 꺼지며 팝업을 띄운다 (자동 결제 방식은 독자 계정 설정에서 소장/대여 중 선택, 기본 대여)
- [ ] **RENT-04**: 작가 크레딧 정산이 대여를 포함하고 대여 크레딧 소수 처리 규칙이 확정된다 (PAY-02 확장)
- [ ] **RENT-05**: 독자 계정 설정에서 닉네임 변경(변경 후 14일 재변경 불가, 남은 일수 표시)과 자동 결제 방식을 바꾼다

### 구독 플랜 · 결제 내역 (SUB) — Phase 34

- [ ] **SUB-01**: 독자·작가가 구독 플랜(무료 / Pro / BYOK 플랜, 가격·지급 토큰은 임시값)을 보고 시작·해지(기간 말일까지 혜택 유지)·해지 취소할 수 있다 — 정기결제(빌링) 인프라가 선행이며 PAY-04를 승격한다
- [ ] **SUB-02**: 결제 실패는 원인을 보여주지 않고 알림만 띄우며 3일 안에 재결제하지 않으면 자동 종료된다
- [ ] **SUB-03**: 결제 내역(전체·토큰 충전·구독·환불)에서 영수증을 보고 PDF로 저장한다
- [ ] **SUB-04**: 충전 후 7일 안 미사용 토큰 등 환불 기준(임시)으로 환불을 요청한다 (환불 기준은 LEGAL 게이트 결과를 따른다)

### 관리자 확장 (ADMIN) — Phase 35

- [ ] **ADMIN-06**: 관리자가 제재 이력 탭에서 사용자별 현재 제재와 경고·댓글 정지·계정 정지·해제 타임라인을 조회한다
- [ ] **ADMIN-07**: 관리자가 제재를 조기 해제하거나 기간을 바꾸고(이력에 남김), 해제 시 선호작 독자에게 공개 알림만 보낸다
- [ ] **ADMIN-08**: 정산 보류·상계 규칙이 관리자 화면과 약관 조항(LEGAL)에 맞게 구현된다

### Lore 위키 · 세계관 공개 설정 (LORE) — Phase 36

- [ ] **LORE-01**: 작가가 세계관 공개 설정에서 설정 문서별 공개 스위치·등장 회차·세부 항목 잠금 회차를 정하고 독자 화면 미리보기로 확인한다 (READ-06 승격)
- [ ] **LORE-02**: 작가가 설정 문서의 AI 시각화 이미지를 생성·업로드·승인·교체·노출 중지하고 독자에게 `AI 생성 이미지` 표기와 함께 노출한다 (생성 비용 20토큰은 임시, 내 키 모델은 지갑 차감 없음)
- [ ] **LORE-03**: 독자가 세계관 탭에서 진도 이후 항목이 가려진 Lore 위키를 보고, WTREE-09의 세계수 단위 스포일러 잠금이 함께 적용된다

### 에셋 스토어 (STORE) — Phase 37

- [ ] **STORE-01**: 판매자가 세계관·문체 프롬프트·템플릿을 한 세트 가격으로 패키징해 등록한다 (등록 전 확인 통과 필요, 임시저장 지원)
- [ ] **STORE-02**: 구매자가 스토어에서 검색·필터·장바구니·바로 구매로 에셋을 사고 `내 구매 에셋`에 보관한다 (WTREE-11 연계)
- [ ] **STORE-03**: 판매자 대시보드에서 수익(90/10 잠정, 토큰 입금)·에셋별 판매·파생작 전시를 본다
- [ ] **STORE-04**: 에셋 환불·판매 중지·신고 처리는 WTREE-12·13 규칙을 따른다
- [ ] **STORE-05**: 구매 에셋을 쓴 작품은 작품 상세 소개 탭 맨 아래에 `세계관 출처`를 표기한다

## 출시 게이트 (LEGAL) — phase가 아닌 출시 조건

코드 phase가 아니라 **서비스 공개 전에 충족해야 하는 조건**이다. 원문·질문 목록은 `.planning/business/` (`이용약관_저작권리스크_대응안.md`, `변호사_자문_필요사항.md`). 이 문서의 AI 검토 결과는 법률 판단이 아니며, 법령 사실은 원문 대조 전까지 확정으로 쓰지 않는다.

- [ ] **LEGAL-01**: 이용약관 초안이 변호사 자문(`변호사_자문_필요사항.md` 우선순위 A: OSP 책임 제한, 책임 귀속 문구, 정산 보류·상계, 제103조 신고 절차, 제44조의2 재게시, BYOK 국외 이전)을 거쳐 `[ ]` 미확정 값이 모두 확정되고 게시된다
- [ ] **LEGAL-02**: 법령 사실 확인 표의 불일치·미확인 항목(저작권법 제103조 기한·재개예정일 산정, 정당한 권리 없이 중단 요구한 자의 책임, 개인정보보호법 제28조의8 고지사항, 약관규제법 제8~11조, AI 학습 면책 개정안 현황)이 원문 대조로 해소된다
- [ ] **LEGAL-03**: AI기본법(2026.1 시행)의 생성형 AI 고지 의무 해당 여부가 검토되고, 해당하면 약관·화면에 반영된다 (현재 문서에 미반영)
- [ ] **LEGAL-04**: BYOK 사용 시 개인정보 국외 이전·제3자 제공 고지와 동의 구조(약관 조항 10④)가 처리방침에 반영된다

### 세계수 (WTREE) — 설계 확정(2026-10-12), Phase 18 배정

첫 버전은 **셀프 가지**(작가가 자기 작품의 세계관을 가지치기)만 범위다. 스토어 구매 연동(판매 철회·라이선스·크레딧)은 스토어 보류 해제 후 별도 정의한다. 규칙 원본은 `.planning/design/WORLD-TREE.md`, 시안은 목업 보드 40~43.

- [ ] **WTREE-01**: 작가가 세계관마다 연표를 만들 수 있다 — 시대 구간(이름·순서)은 필수, 연도 숫자는 선택이며, 작품을 구간에 배치하고 같은 구간 안 순서를 수동 지정하며 병렬 작품은 `동시 진행`으로 표시한다(구간의 첫 작품은 표시 불가)
- [ ] **WTREE-02**: 각 가지가 자기 연표를 가진다 — 잔가지는 분기 시점까지 본가지 연표를 이어받고(수정 불가) 이후 구간만 독립 편집하며, 독립 구간에 "본가지 몇 기에 해당" 메모를 선택 입력할 수 있다
- [ ] **WTREE-03**: 작가가 `이 세계관에서 가지 치기`로 If 가지를 만든다 — 세계관을 복제해 설정 문서를 하나 이상 수정·삭제·추가해야 `가지 확정`되고(변경 0건이면 확정 불가) 새 작품과 연표 위치가 만들어진다 — 부모 작품은 발행 상태에서 발행 회차 50화 이상·본문 있는 설정 문서 20개 이상(인물 5·장소 3·사건 3)을 충족해야 가지를 칠 수 있다(임시 기준, WORLD-TREE 규칙 22)
- [ ] **WTREE-04**: 작가가 확장 가지를 만든다 — 기존 설정은 그대로 가져오고(수정·삭제 불가) 새 설정을 하나 이상 추가해야 확정된다(추가가 없으면 가지가 아니라 연표의 새 작품) — 부모 조건은 WTREE-03과 같다
- [ ] **WTREE-05**: 잔가지는 분기 시점 스냅샷으로 고정되고, 원작 설정이 나중에 바뀌어도 가지에는 반영되지 않고 알림만 간다
- [ ] **WTREE-06**: 세계수 보기에서 본가지·잔가지·열매(작품)를 세계관 내 시간순으로 보고(동시 진행은 위·아래), If 가지와 확장 가지가 구분되며, 열매·가지를 선택하면 상세가 나온다 — 독자는 작품 상세 `세계관` 탭의 `세계수` 보기(모바일 포함), 작가는 스튜디오 세계관 공개 설정에서 편집하고, 큰 화면용 단독 화면을 병행한다
- [ ] **WTREE-07**: 별도 연결 공개 토글 없이 발행 여부로 공개를 정한다 — 독자에게는 발행된 작품만 세계수에 보이고, 부모 작품을 비공개로 돌리면 세계수는 유지되며 그 가지는 작품명·열매 없이 위치만 암시되는 `부러진 가지`로 표시된다(복원은 재발행). 작가 본인과 관리자에게는 항상 전체가 보인다
- [ ] **WTREE-08**: 가지 굵기는 본가지와의 근접도(1 − 변경·추가 문서 비율, 분기 깊이 감쇠)와 파생 규모, 열매 크기는 독자 지표(독자 수·완독률·연독률)로 정해진다 — 작가 본인 조회는 지표에서 제외하고 세부 계수는 phase 계획에서 확정한다
- [ ] **WTREE-09**: 스포일러 잠금이 가지로 확장된다 — 독자 진도는 세계관 단위로 합산하고, 분기 이전 설정은 본가지 진도 기준, 잔가지 고유 설정은 잔가지 진도 기준으로 잠근다 (READ-06 Lore 위키 선행)
- [ ] **WTREE-10**: 하위 가지가 있는 가지·작품은 삭제할 수 없고(하위부터 정리), 비공개 전환은 하위 가지에 전파되지 않는다
- [ ] **WTREE-11**: 작가가 스토어에서 구매한 세계관을 `내 구매 에셋`에서 `이 세계관으로 작품 시작`(가지 치기)으로 편입한다 — 설정을 수정하면 If 가지, 새 설정만 추가하면 확장 가지로 확정되고, 변경·추가가 없으면 확정할 수 없다. 이 가지는 원작자 세계수에 잔가지로 연결되며 원작자는 숨길 수 없고 구매자는 자기 가지의 독자 공개만 선택한다 (스토어 보류 해제 후 구현, WTREE-03~05 선행)
- [ ] **WTREE-12**: 구매한 세계관 에셋은 구매 후 7일 이내이고 가지 확정(스냅샷 복제)을 하지 않았을 때만 전액 환불되며(토큰 그대로 반환, 판매자 크레딧 환불분 차감·미정산분은 정산 전 취소), 가지를 확정하거나 작품을 공개하면 취소·환불할 수 없다(이후 비공개·삭제해도 동일). 구매 화면과 `가지 확정` 직전에 이를 안내한다 (스토어 보류 해제 후 구현, WTREE-11 선행, 법적 청약철회 정합성은 LEGAL 게이트에서 확인)
- [ ] **WTREE-13**: 세계관 에셋은 등록 시 자동 점검(금칙어·저작권 유사 등)을 통과하면 사전 심사 없이 등록되고, 이후 신고가 접수되면 관리자 신고 큐에서 판매 중지·경고·정지로 처리된다. 판매가 중지되면 세계관 자체의 문제(표절·저작권 침해 등)일 때는 파생 가지도 블라인드하고 해당 구매자를 보상하며, 그 외 사유는 기존 가지·구매를 스냅샷 그대로 유지하고 신규 구매만 막는다 (스토어 보류 해제 후 구현, 저작권·보상 범위는 LEGAL 게이트에서 확인)

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Editor

- **EDIT-06**: Wiki-linking (`[[ ]]`) between KB documents
- **EDIT-07**: Dynamic recommended-prompt chips for beginner-tier writers
- **EDIT-08**: Ghost-text inline AI continuation (Tab-to-accept)

### Reader

- **READ-06**: Reader-facing opt-in "AI로 작성됨" / lore-wiki showcase — **2026-10-10 결정: Lore 위키 + 스포일러 잠금은 최종 청사진 범위로 승격**(2026-11-13: LORE-01~03·WTREE-09로 Phase 36에 배정, v1.2 후보)

### Admin

- **ADMIN-05**: Report queue search/filter, audit log UI, canned-response templates

### v1.1 후속 (AI / MCP)

- **PROV-08**: 한국 소설 창작 관점의 모델 힌트 1줄("대사체가 자연스러움" 등) — 실사용 데이터 확보 후
- **BYOK-10**: 사용자별 월간 BYOK 호출 상한 (남용 방지) — `ai_usage` 데이터가 필요성을 보여줄 때
- **MCP-10**: MCP prompts로 3단계 프리셋 × 4종 문체를 슬래시 커맨드로 노출 — 대상 클라이언트가 prompts를 실제로 렌더링하는 것이 확인된 뒤
- **MCP-11**: MCP resources로 설정집 문서 노출 — 지원 클라이언트가 소비하는 것이 확인된 뒤

### Payments

- **PAY-04**: [2026-11-13 SUB-01~04로 승격, Phase 34] 구독제(월정액 무제한 열람) — 정기결제(빌링) 인프라가 필요하며 v1엔 존재하지 않음. 지금 당장 개발하지 않고, v1 핵심 루프(소장형 결제) 검증 이후 별도 마일스톤에서 재검토할 후보 기능으로만 명시한다. Phase 6(06-CONTEXT.md D-09)에서 v1 범위 밖으로 확인됨.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| 에셋 스토어 (설정집/프롬프트 마켓플레이스) | v1 핵심 루프(집필-열람-결제) 검증 이후로 유예 — 2026-11-13 v1.2 후보로 이동(STORE-01~05, Phase 37) |
| ~~BYOK (외부 API 키 연동)~~ | v1.0 한정 제외였음 — **v1.1에서 범위 안으로 이동** (BYOK-01~09) |
| 커스텀 OpenAI 호환 엔드포인트 / 로컬 모델 (Ollama, LM Studio, OpenRouter, LiteLLM) | 서버를 임의 외부 HTTP 프록시로 만들어 SSRF 노출·응답 형태 불확정·단가 추정 불가. 고정 3개 제공자로 한정 |
| 전역 "BYOK 모드" on/off 토글 | 지난주에 켠 모드는 오늘 누가 돈 내는지 알려주지 못함. 모드는 선택한 모델 + 키 존재 여부에서 파생되고 피커 배지로 노출 (PROV-05) |
| BYOK 실패 시 서비스 키로 자동 폴백 | 플랫폼 과금을 거부한 사용자에게 조용히 플랫폼 비용을 쓰게 됨. 실패는 가시적으로 알리고 1탭 재시도 버튼으로 명시 동의 (BYOK-05) |
| 스트리밍 응답 | 현재 패널이 전체 응답 텍스트에서 `[REPLY]/[DRAFT]/[DOCUMENT]` 블록을 파싱하는 구조 — 스트리밍은 응답 프로토콜 교체가 선행돼야 하는 별도 마일스톤 |
| 제공자당 다중 키 / 모델별 키 스코핑 | 페르소나는 계정 하나를 쓰는 1인 작가. 선택 UI·폴백·검증 상태가 N배로 늘어남. 제공자당 1키, 교체는 삭제+재등록 |
| MCP 회차 본문 직접 수정 툴 (`update_chapter_body` 류) | 프롬프트 인젝션 하나로 발행 본문이 조용히 재작성될 수 있음. 초안/제안 객체만 제공해 구조적으로 차단 (MCP-05) |
| MCP 성공 기준에 ChatGPT E2E 검증 포함 | ChatGPT가 쓰기 가능 커스텀 커넥터를 Business/Enterprise/Edu로 제한 — 개인 Plus 작가에게 달성 불가능한 기준이 됨. Claude만 검증 대상 |
| 토큰 현금 환전 (작가 정산/Cash-out) | 초기엔 매출이 AI 비용을 상쇄하는 데 집중 |
| SLM 기반 자동 사전검수 파이프라인 | 베타 규모에서는 운영자 수동 검토(ADMIN-01~04)로 대체. 2026-10-10: 출시는 수동 검토로 확정, 자동 검수는 출시 후 후속 |
| 정밀 스크롤 심도 기반 유효완독률 알고리즘 | 간소화 지표(READ-01)로 시작. 2026-10-10: 완독률·연독률 랭킹은 최종 청사진 범위로 결정(요구사항 ID 미배정), 지금 로드맵에서는 계속 제외 |
| 3-Strike 자동 제재 체계 | 계정 조치는 v1에서 전부 수동 판단(ADMIN-03) |
| 3패널 AI 협업 캔버스 (`@`멘션 컨텍스트 주입, 전용 시스템프롬프트 모달, KB 그래프 뷰), 파일트리 내 드래그앤드롭 이동 | 멘션 기반 컨텍스트 주입 메커니즘 자체를 먼저 검증; UI 정교화는 그 다음. (Phase 2 amendment: 기본 폴더/파일 트리 탐색·생성·이름변경·삭제 자체는 범위에 포함됨 — 위 KB-02 참고. 드래그앤드롭 이동만 계속 범위 밖.) 2026-10-10: 에디터 최종 형태는 3패널 IDE로 결정, 단계 배분은 미정 |
| 실시간 색상 그라데이션 비용 게이지 / 관계 지역성 가중치 | 단순 추정치(EDIT-05)로 충분, 튜닝은 사용 데이터 확보 후 |
| PortOne 등 PG 추상화 레이어 | Toss Payments 직접 연동으로 확정 (founder decision, 2026-08-25) |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Phase 1 | Complete |
| AUTH-02 | Phase 1 | Complete |
| AUTH-03 | Phase 1 | Complete |
| AUTH-04 | Phase 24 | Code complete (일회용 DB 검증: 로그인·트리거·유료 발행·집계 제외. 메일 가입 end-to-end는 SMTP 제한으로 미검증) |
| AUTH-05 | Phase 24 | Code complete (일회용 DB 검증: 로그인·트리거·유료 발행·집계 제외. 메일 가입 end-to-end는 SMTP 제한으로 미검증) |
| AUTH-06 | Phase 24 | Code complete (일회용 DB 검증: 로그인·트리거·유료 발행·집계 제외. 메일 가입 end-to-end는 SMTP 제한으로 미검증) |
| AUTH-07 | Phase 24 | Code complete (일회용 DB 검증: 로그인·트리거·유료 발행·집계 제외. 메일 가입 end-to-end는 SMTP 제한으로 미검증) |
| AUTH-08 | Phase 24 | Code complete (일회용 DB 검증: 로그인·트리거·유료 발행·집계 제외. 메일 가입 end-to-end는 SMTP 제한으로 미검증) |
| AUTH-09 | Phase 25 | Code complete (사용자 검증 끝 2026-12-21, 공유 DB 수동 확인 PASS·취소 항목 생략, 2026-12-21 master 병합 `b6d7b29`, 마이그레이션 없음) |
| AUTH-10 | Phase 25 | Code complete (사용자 검증 끝 2026-12-21, 공유 DB 수동 확인 PASS·취소 항목 생략, 2026-12-21 master 병합 `b6d7b29`, 마이그레이션 없음) |
| AUTH-11 | Phase 25 | Code complete (사용자 검증 끝 2026-12-21, 공유 DB 수동 확인 PASS·취소 항목 생략, 2026-12-21 master 병합 `b6d7b29`, 마이그레이션 없음) |
| KB-01 | Phase 2 | Complete (Phase 2 재개 보완 02-07~13: 일회용 DB·브라우저 UAT 통과 2026-10-19) |
| KB-02 | Phase 2 | Complete (Phase 2 재개 보완 02-07~13: 일회용 DB·브라우저 UAT 통과 2026-10-19) |
| KB-03 | Phase 04.1 | Complete |
| KB-04 | Phase 04.1 | Complete |
| KB-05 | Phase 04.1 | Complete |
| EDIT-01 | Phase 4 | Complete |
| EDIT-02 | Phase 4 | Complete |
| EDIT-03 | Phase 4 | Code complete (04-12 실제 키·브라우저 pending; 자유형 지시 입력·서버 전달 구현 04-09·04-10) |
| EDIT-04 | Phase 4 | Complete (live GEMINI_API_KEY UAT pending) |
| EDIT-05 | Phase 4 | Complete (live GEMINI_API_KEY UAT pending) |
| CONT-01 | Phase 2 | Complete |
| CONT-02 | Phase 2 | Complete |
| CONT-03 | Phase 2 | Complete |
| READ-01 | Phase 3 | Complete (03-19 승인 2026-12-22, 터치 기기 → Phase 20) |
| READ-02 | Phase 3 | Complete (03-19 승인 2026-12-22, 터치 기기 → Phase 20) |
| READ-03 | Phase 3 | Complete (03-19 승인 2026-12-22, 터치 기기 → Phase 20) |
| READ-04 | Phase 3 | Complete (0024·0025 공유 DB 적용 2026-11-05; 03-19 승인 2026-12-22) |
| READ-05 | Phase 3 | Complete |
| READ-07 | Phase 3 | Complete |
| READ-08 | Phase 3 | Complete |
| READ-09 | Phase 3 | Superseded/Removed (2026-10-12, 03-10 배너 제거) |
| PAY-01 | Phase 5 | Complete (05-07 Toss 테스트 키 사용자 확인 2026-12-13; 충전은 웹훅 전용) |
| PAY-02 | Phase 6 | Reopened (청사진 갭: 대여·정주행·소장함 없음; 이전: Complete (DB tests passed 2026-10-01; browser E2E pending)) |
| PAY-03 | Phase 5 | Complete (05-07 Toss 테스트 키 사용자 확인 2026-12-13) |
| ADMIN-01 | Phase 7 | Code complete (07-15 실DB·브라우저 pending) |
| ADMIN-02 | Phase 7 | Code complete (0029 공유 DB 적용 2026-11-05; 07-15 실DB·브라우저 pending) |
| ADMIN-03 | Phase 7 | Code complete (0029 공유 DB 적용 2026-11-05; 07-15 실DB·브라우저 pending) |
| ADMIN-04 | Phase 7 | Complete |

**v1.1 (멀티 프로바이더 AI · BYOK · 구독형 AI MCP)**

| Requirement | Phase | Status |
|-------------|-------|--------|
| PROV-01 | Phase 8 | Complete |
| PROV-02 | Phase 9 | Complete |
| PROV-03 | Phase 9 | Complete |
| PROV-04 | Phase 9 | Complete |
| PROV-05 | Phase 10 | Code complete (10-10 UAT pending; 서비스 키 없는 모델은 비활성 표시) |
| PROV-06 | Phase 11 | Code complete (browser UAT pending) |
| PROV-07 | Phase 9 | Complete |
| BYOK-01 | Phase 10 | Complete |
| BYOK-02 | Phase 10 | Complete |
| BYOK-03 | Phase 10 | Complete |
| BYOK-04 | Phase 10 | Complete |
| BYOK-05 | Phase 11 | Code complete (browser UAT pending) |
| BYOK-06 | Phase 11 | Code complete (browser UAT pending) |
| BYOK-07 | Phase 11 | Code complete (browser UAT pending) |
| BYOK-08 | Phase 11 | Code complete (browser UAT pending) |
| BYOK-09 | Phase 11 | Code complete (browser UAT pending) |
| COST-01 | Phase 8 | Complete |
| COST-02 | Phase 11 | Code complete (0030 공유 DB 적용 2026-11-05; 11-12 실DB 회귀 pending) |
| MCP-01 | Phase 12 | Complete (실제 Claude 왕복 PASS, 12-06 #7·#8·#9 PASS 2026-12-13) |
| MCP-02 | Phase 13 | Complete (일회용 DB 실제 Claude 인수 통과, 공유 DB 0037~0040 적용 2026-11-05) |
| MCP-03 | Phase 13 | Complete (일회용 DB 실제 Claude 인수 통과, 공유 DB 0037~0040 적용 2026-11-05) |
| MCP-04 | Phase 13 | Complete (일회용 DB 실제 Claude 인수 통과, 공유 DB 0037~0040 적용 2026-11-05) |
| MCP-05 | Phase 14 | Code complete (14-09 실제 Claude·화면 수동 인수 사용자 판정 끝 2026-12-13, 후속 수정 master 병합(`0d4f60e`, 2026-12-13), 병합 후 tsc 0·unit 3779/3779·일회용 DB read-boundary 20/20; 공유 DB 0045·0046 적용 2026-12-13; VALIDATION Sign-Off는 사이드 채팅 일부 미확인으로 pending) |
| MCP-06 | Phase 14 | Code complete (14-09 실제 Claude·화면 수동 인수 사용자 판정 끝 2026-12-13, 후속 수정 master 병합(`0d4f60e`, 2026-12-13), 병합 후 tsc 0·unit 3779/3779·일회용 DB read-boundary 20/20; 공유 DB 0045·0046 적용 2026-12-13; VALIDATION Sign-Off는 사이드 채팅 일부 미확인으로 pending) |
| MCP-07 | Phase 14 | Code complete (14-09 실제 Claude·화면 수동 인수 사용자 판정 끝 2026-12-13, 후속 수정 master 병합(`0d4f60e`, 2026-12-13), 병합 후 tsc 0·unit 3779/3779·일회용 DB read-boundary 20/20; 공유 DB 0045·0046 적용 2026-12-13; VALIDATION Sign-Off는 사이드 채팅 일부 미확인으로 pending) |
| MCP-08 | Phase 12 | Complete (실제 Claude 왕복 PASS, 12-06 #7·#8·#9 PASS 2026-12-13) |
| MCP-09 | Phase 13 | Complete (일회용 DB 실제 Claude 인수 통과, 공유 DB 0037~0040 적용 2026-11-05) |
| AIDOC-01 | Phase 15 | Code complete (activation blocked; browser UAT pending) |
| AIDOC-02 | Phase 15 | Code complete (activation blocked; browser UAT pending) |
| AIDOC-03 | Phase 15 | Code complete (activation blocked; browser UAT pending) |
| AIDOC-04 | Phase 15 | Code complete (activation blocked; browser UAT pending) |
| STUDIO-01 | Phase 16 | Complete (live Jev/browser/mobile verification pending) |
| STUDIO-02 | Phase 16 | Complete (live Jev/browser/mobile verification pending) |
| STUDIO-03 | Phase 16 | Complete (live Jev/browser/mobile verification pending) |
| STUDIO-04 | Phase 16 | Code complete (16-03 브라우저 UAT pending; 계정·AI 설정 페이지 범위 충돌 미결) |
| BUGFIX-01 | Phase 17 | Not started |
| BUGFIX-02 | Phase 17 | Mostly fixed (fixed/15-03·15-04 2026-10-02; 잔여 검증·문서 갱신) |
| BUGFIX-03 | Phase 17 | Not started |
| BUGFIX-04 | Phase 17 | Not started |
| BUGFIX-05 | Phase 17 | Not started |
| WTREE-01 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-02 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-03 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-04 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-05 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-06 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-07 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-08 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-09 | Deferred (READ-06 Lore 위키·스포일러 잠금 phase에서 함께) | Defined |
| WTREE-10 | Phase 18 | Code complete (0032~0036 공유 DB 적용 2026-11-05; 18-12 실DB·브라우저 pending) |
| WTREE-11 | Deferred (스토어 보류 해제 후) | Defined |
| WTREE-12 | Deferred (스토어 보류 해제 후) | Defined |
| WTREE-13 | Deferred (스토어 보류 해제 후) | Defined |
| WORKHOME-01 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| WORKHOME-02 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| WORKHOME-03 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| WORKHOME-04 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| WORKHOME-05 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| WORKHOME-06 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| WORKHOME-07 | Phase 19 | Complete (사용자 실화면 UAT 2026-12-22) |
| LIST-01 | Phase 21 | Code complete (0056 일회용 DB 적용, 브라우저 화면 확인 pending, 공유 DB 미적용) |
| LIST-02 | Phase 21 | Code complete (0056 일회용 DB 적용, 브라우저 화면 확인 pending, 공유 DB 미적용) |
| LIST-03 | Phase 21 | Code complete (0056 일회용 DB 적용, 브라우저 화면 확인 pending, 공유 DB 미적용) |
| LIST-04 | Phase 21 | Code complete (0056 일회용 DB 적용, 브라우저 화면 확인 pending, 공유 DB 미적용) |
| LIB-01 | Phase 22 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14), 0061 일회용 DB만) |
| LIB-02 | Phase 22 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14), 0061 일회용 DB만) |
| LIB-03 | Phase 22 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14), 0061 일회용 DB만) |
| LIB-04 | Phase 22 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14), 0061 일회용 DB만) |
| LIB-05 | Phase 22 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14), 0061 일회용 DB만) |
| RANK-01 | Phase 23 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소), 0062 일회용 DB만) |
| RANK-02 | Phase 23 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소), 0062 일회용 DB만) |
| RANK-03 | Phase 23 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소), 0062 일회용 DB만) |
| RANK-04 | Phase 23 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소), 0062 일회용 DB만) |
| RDATA-01 | Phase 26 | Code complete (0053~0055 일회용 DB 적용·DB 테스트 26/26 통과, 공유 DB 미적용) |
| RDATA-02 | Phase 26 | Code complete (0053~0055 일회용 DB 적용·DB 테스트 26/26 통과, 공유 DB 미적용) |
| RDATA-03 | Phase 26 | Code complete (0053~0055 일회용 DB 적용·DB 테스트 26/26 통과, 공유 DB 미적용) |
| RDATA-04 | Phase 26 | Code complete (0053~0055 일회용 DB 적용·DB 테스트 26/26 통과, 공유 DB 미적용) |
| SEARCH-01 | Phase 27 | Code complete (사용자 검증 끝 2026-12-12, master 병합 2026-12-13, 0058 일회용 DB만) |
| SEARCH-02 | Phase 27 | Code complete (사용자 검증 끝 2026-12-12, master 병합 2026-12-13, 0058 일회용 DB만) |
| SEARCH-03 | Phase 27 | Code complete (사용자 검증 끝 2026-12-12, master 병합 2026-12-13, 0058 일회용 DB만) |
| SEARCH-04 | Phase 27 | Code complete (사용자 검증 끝 2026-12-12, master 병합 2026-12-13, 0058 일회용 DB만) |
| APAGE-01 | Phase 28 | Code complete (단위·DB 테스트 통과, 로그인 상태 UAT pending, 0057 일회용 DB만, master 병합) |
| APAGE-02 | Phase 28 | Code complete (단위·DB 테스트 통과, 로그인 상태 UAT pending, 0057 일회용 DB만, master 병합) |
| APAGE-03 | Phase 28 | Code complete (단위·DB 테스트 통과, 로그인 상태 UAT pending, 0057 일회용 DB만, master 병합) |
| CMT-01 | Phase 29 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`97fd7b2`, 2026-12-14), 0059·0060 일회용 DB만) |
| CMT-02 | Phase 29 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`97fd7b2`, 2026-12-14), 0059·0060 일회용 DB만) |
| CMT-03 | Phase 29 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`97fd7b2`, 2026-12-14), 0059·0060 일회용 DB만) |
| CMT-04 | Phase 29 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`97fd7b2`, 2026-12-14), 0059·0060 일회용 DB만) |
| CMT-05 | Phase 29 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`97fd7b2`, 2026-12-14), 0059·0060 일회용 DB만) |
| CMT-06 | Phase 29 | Code complete (사용자 검증 끝 2026-12-14, master 병합(`97fd7b2`, 2026-12-14), 0059·0060 일회용 DB만) |
| HUB-01 | Phase 30 | Code complete (사용자 검증 끝 2026-12-16, master 병합(`3764bef`, 2026-12-17), 0064 일회용 DB만) |
| HUB-02 | Phase 30 | Code complete (사용자 검증 끝 2026-12-16, master 병합(`3764bef`, 2026-12-17), 0064 일회용 DB만) |
| HUB-03 | Phase 30 | Code complete (사용자 검증 끝 2026-12-16, master 병합(`3764bef`, 2026-12-17), 0064 일회용 DB만) |
| HUB-04 | Phase 31 | Code complete (사용자 검증 끝 2026-12-16, master 병합(`3764bef`, 2026-12-17), 0065 일회용 DB만) |
| HUB-05 | Phase 31 | Code complete (사용자 검증 끝 2026-12-16, master 병합(`3764bef`, 2026-12-17), 0065 일회용 DB만) |
| HUB-06 | Phase 31 | Code complete (사용자 검증 끝 2026-12-16, master 병합(`3764bef`, 2026-12-17), 0065 일회용 DB만) |
| HUB-07 | Phase 32 | Code complete (사용자 검증 끝 2026-12-17, master 병합(`3764bef`, 2026-12-17), 0066 일회용 DB만) |
| HUB-08 | Phase 32 | Code complete (사용자 검증 끝 2026-12-17, master 병합(`3764bef`, 2026-12-17), 0066 일회용 DB만) |
| HUB-09 | Phase 32 | Code complete (사용자 검증 끝 2026-12-17, master 병합(`3764bef`, 2026-12-17), 0066 일회용 DB만) |
| RENT-01 | Phase 33 | Not started (v1.2 후보) |
| RENT-02 | Phase 33 | Not started (v1.2 후보) |
| RENT-03 | Phase 33 | Not started (v1.2 후보) |
| RENT-04 | Phase 33 | Not started (v1.2 후보) |
| RENT-05 | Phase 33 | Not started (v1.2 후보) |
| SUB-01 | Phase 34 | Not started (v1.2 후보) |
| SUB-02 | Phase 34 | Not started (v1.2 후보) |
| SUB-03 | Phase 34 | Not started (v1.2 후보) |
| SUB-04 | Phase 34 | Not started (v1.2 후보) |
| ADMIN-06 | Phase 35 | Not started (v1.2 후보) |
| ADMIN-07 | Phase 35 | Not started (v1.2 후보) |
| ADMIN-08 | Phase 35 | Not started (v1.2 후보) |
| LORE-01 | Phase 36 | Not started (v1.2 후보) |
| LORE-02 | Phase 36 | Not started (v1.2 후보) |
| LORE-03 | Phase 36 | Not started (v1.2 후보) |
| STORE-01 | Phase 37 | Not started (v1.2 후보) |
| STORE-02 | Phase 37 | Not started (v1.2 후보) |
| STORE-03 | Phase 37 | Not started (v1.2 후보) |
| STORE-04 | Phase 37 | Not started (v1.2 후보) |
| STORE-05 | Phase 37 | Not started (v1.2 후보) |
| LEGAL-01 | Launch Gate | Not started |
| LEGAL-02 | Launch Gate | Not started |
| LEGAL-03 | Launch Gate | Not started |
| LEGAL-04 | Launch Gate | Not started |

**Coverage:**
- v1.0 requirements: 31 total / mapped 31 / unmapped 0 ✓ (Phases 1–04.1, 5–7)
- v1.1 requirements: 40 total (PROV 7 + BYOK 9 + COST 2 + MCP 9 + AIDOC 4 + STUDIO 4 + BUGFIX 5) / mapped 40 / unmapped 0 ✓ (Phases 8–16)
- 세계수(WTREE): 13 defined / mapped 9 (Phase 18: WTREE-01~08·10) + deferred 4 (WTREE-09는 READ-06 phase, WTREE-11~13은 스토어 보류 해제 후) — v1.1 합계 40과 별도
- 작품 홈(WORKHOME): 7 defined / mapped 7 (Phase 19) — v1.1 합계 40과 별도
- v1.1 확장(AUTH-04~08): 5 total / mapped 5 (Phase 24, 번호 인증 화면은 Phase 25)
- v1.1 확장 — 공개 출시 범위(2026-11-13): 26 defined / mapped 26 (RDATA 4 → Phase 26, SEARCH 4 → 27, APAGE 3 → 28, CMT 6 → 29, HUB 9 → 30~32)
- v1.2 후보(2026-11-13): 20 defined / mapped 20 (RENT 5 → Phase 33, SUB 4 → 34, ADMIN-06~08 3 → 35, LORE 3 → 36, STORE 5 → 37). WTREE-09는 Phase 36, WTREE-11~13은 Phase 37 이후
- 내서재(LIB, 2026-11-18): 5 defined / mapped 5 (Phase 22)
- 랭킹 목록(RANK, 2026-11-18): 4 defined / mapped 4 (Phase 23)
- 출시 게이트(LEGAL): 4 total / mapped 4 (phase 아님, ROADMAP "Launch Gate" 절)
- Reopened(청사진 갭, 2026-10-12): KB-01·02는 2026-10-19 실DB·브라우저 검증을 통과해 Complete로 복구. READ-01~04, ADMIN-01~03, PROV-05, COST-02, STUDIO-04, PAY-01·03, WTREE-01~08·10은 보완 코드 완료·실DB/브라우저 검증 대기(체크박스 해제 유지). EDIT-03은 04-09·04-10으로 자유형 지시 입력·전달을 구현해 코드 완료(04-12 대기). PAY-02는 Phase 6이 GSD 밖이라 아직 Reopened. 구현·검증 기록은 유효
- 전체: 130 mapped, 0 unmapped ✓ (see .planning/ROADMAP.md)

---
*Requirements defined: 2026-08-25*
*Last updated: 2026-11-18 — Phase 22 내서재 LIB-01~05(discuss·UI-SPEC 확정), Phase 23 랭킹 목록 RANK-01~04(discuss 확정) 정의. 이전: 2026-11-13 — 미배정 청사진 영역을 RDATA·SEARCH·APAGE·CMT·HUB(v1.1 확장, Phase 26~32)와 RENT·SUB·ADMIN-06~08·LORE·STORE(v1.2 후보, Phase 33~37)로 정의*
*Previously updated: 2026-10-12 — 청사진 기준 재판정으로 14개 요구사항을 Reopened 처리(`.planning/gaps/2026-10-12-blueprint-reconcile.md`), 세계수 WTREE-01~13 정의, Phase 18에 01~08·10 배정(09·11~13 보류)*
*Previously updated: 2026-10-02 — 스튜디오 작업 흐름 확장을 STUDIO-01~04로 정의하고 Phase 16에 배정 (사후 등록)*
*Previously updated: 2026-10-10 — 최종 청사진 결정(독자 공간 확장·3패널 IDE·수동 검토 출시·AI 설정 허브)을 v2/Out of Scope 주석으로 반영, 요구사항 ID는 미배정*
*Previously updated: 2026-10-01 — Phase 7·9·10 요구사항 완료 반영, Phase 6 정산 DB 검증 반영, Phase 15 코드 완료·활성화 보류 표기*
*Previously updated: 2026-09-22 — BUG-01의 Jev 선계획·템플릿 생성·저장 위치 검증 범위를 AIDOC-01~04로 정의하고 Phase 15에 배정*
*Previously updated: 2026-09-16 — v1.1 traceability mapped: PROV/BYOK/COST/MCP 27개 전수를 Phase 8~14에 배정 (roadmapper)*
*Previously updated: 2026-09-08 — PAY-02 amended: author-credit-on-unlock confirmed at 90/10 (provisional, D-10); added PAY-04 (구독제, v2 candidate) per Phase 6 discussion follow-up*
*Previously updated: 2026-08-31 — added KB-03/04/05 (custom folder creation, account-shared folder restructure, 회차 folder tree) for inserted Phase 04.1*
