# Phase 32: 통합 설정 허브 (계정 · AI · 작품) - Context

**Gathered:** 2026-12-15
**Status:** UI-SPEC approved (2026-12-15) → planning
**Requirements:** HUB-07, HUB-08, HUB-09 (HUB-09는 D-12로 범위가 줄었다 — 아래 "요구사항 문구 변경 필요" 참고)

<domain>
## Phase Boundary

`/settings` 아래에 좌 메뉴형 통합 설정 허브를 만든다. 섹션은 **계정**(프로필·로그인 계정/본인 확인·지갑 요약·탈퇴) / **AI**(기존 키 관리·기본 모델·사용량, AI 커넥터 화면을 허브 안으로 옮김) / **작품**(새 작품 기본값 + 내 작품 목록 링크)이다. 작가는 작가 이름·소개를 편집하고, `탈퇴` 문구를 입력해야 탈퇴할 수 있다. 기존 `/account`와 `/studio/settings/*`는 허브로 리다이렉트한다.

이 phase가 만들지 않는 것: 독자 닉네임 변경·자동 결제 방식(Phase 33, RENT-05), 경제 관리 상세·정산 화면(Phase 31), 구독·결제 내역·영수증·환불(Phase 34), 본인 확인 화면 자체(Phase 25), 설정 문서 공개·AI 이미지 표기(Phase 36), 선호작 새 회차 알림 발송(기능 없음).

</domain>

<decisions>
## Implementation Decisions

### 주소 · 기존 화면 통합 (HUB-07)
- **D-01:** 허브는 `/settings`에 새로 만든다. 하위 주소는 섹션별로 나눈다(`/settings/account`, `/settings/wallet`, 작가 전용은 `/settings/writer`, `/settings/writer/ai`, `/settings/writer/ai/connectors`, `/settings/writer/works` — D-14, 32-UI-SPEC 라우트 표). `/settings`는 첫 메뉴(계정 > 프로필)로 보낸다.
- **D-02:** 기존 `/account`는 허브 계정 화면으로 리다이렉트한다. 코드 안의 `/account` 링크(헤더 계정 패널 톱니, 댓글 패널, `app/write/start/actions.ts`·`app/auth/complete-email/actions.ts`의 `redirect('/account')`)는 새 주소로 바꾼다.
- **D-03:** 독자(작가 전환 전 계정)도 같은 허브를 쓴다. 독자에게는 **계정 섹션만** 보이고(로그인 계정·본인 확인·지갑·탈퇴, `글쓰기 시작하기` 링크), AI·작품 메뉴와 작가 프로필(작가 이름·소개) 카드는 숨긴다. AI·작품 하위 주소에 독자가 직접 들어오면 계정 화면으로 돌려보낸다. Phase 33(독자 계정 설정: 닉네임·자동 결제)은 이 허브 계정 섹션에 메뉴를 추가하는 방식으로 붙는다.
- **D-04:** 기존 키 관리(`/studio/settings/ai-providers` — 키·기본 모델·이번 달 사용량)와 AI 커넥터(`/studio/settings/mcp-connections`) 화면을 **허브 안으로 옮긴다**(허브 좌 메뉴 레이아웃 안에서 렌더, 기능·문구는 그대로). 옛 주소는 새 주소로 리다이렉트하고, 코드 안 링크(`KEY_MANAGEMENT_HREF`, `AI_PROVIDER_SETTINGS_HREF`, AiPanel·AiPanelNotice·DefaultFallbackNotice, 리뷰 인박스·큐의 `AI 커넥터 관리`, `lib/ai/chat-request.ts`의 `settingsHref` 리터럴 타입, server action의 `settingsPath` revalidate 경로)를 새 주소로 바꾼다. Phase 16 D-01(“허브가 생기면 링크 대상을 허브 AI 섹션으로 옮긴다”)을 여기서 이행한다 — `/account`의 BYOK 요약 카드는 허브에서는 필요 없다(AI 섹션이 같은 허브에 있음).
- **D-05:** 진입점: 헤더 계정 패널의 톱니(`계정 설정`) → `/settings`. 스튜디오 쪽 진입(에디터 AI 패널의 `설정에서 변경` 등)은 D-04 링크 교체로 허브 AI 섹션에 도착한다. 대시보드(Phase 30)의 설정 진입 링크는 30이 `/settings`를 가리키도록 맞춘다(아래 교차 phase 메모).

### 계정 섹션 (HUB-07·HUB-08)
- **D-06:** 작가 이름(`profiles.pen_name`)은 2~20자, 대소문자 무시 중복 불가(기존 `profiles_pen_name_unique`), **14일에 1번만** 바꿀 수 있다. 기준 시각은 기존 `profiles.pen_name_set_at`을 쓴다(작가 전환 시 이미 기록됨). 제한 중이면 입력을 막고 남은 일수를 보여 준다. 같은 이름으로 저장(변경 없음)은 제한 시각을 갱신하지 않는다. 제한 검사는 서버(DB 쪽 가드 권장 — 현재 authenticated에 `pen_name` 컬럼 update grant가 있어 클라이언트가 직접 바꿀 수 있음)에서 강제한다. 독자 닉네임(`profiles.reader_nickname`)과는 별개이며 허브에서는 읽기 전용으로 보이고 변경은 Phase 33으로 안내한다(33 전에는 안내 문구만).
- **D-07:** 작가 소개(`profiles.pen_name_bio`)는 같은 프로필 카드에서 편집한다(작가 페이지에 표시). 소개는 변경 횟수 제한 없음. 길이 상한은 plan에서 정한다(Claude 재량).
- **D-08:** 로그인 계정 카드: 로그인 방식(이메일/카카오/구글)과 이메일(일부 가림), **본인 확인 상태 행**(`완료` / `미확인`, 판정은 기존 `user_is_verified`(0052) 기준). 미확인이면 `본인 확인하기` 버튼이 Phase 25 화면으로 연결된다. Phase 25 화면이 아직 없으면 상태와 “미확인 계정은 유료 회차 발행·랭킹 집계에서 빠져요” 안내만 보이고 버튼은 숨긴다. 확인 화면·연결 처리 자체는 Phase 25 몫이다.
- **D-09:** 지갑은 **요약 + 링크**만: 잔액·누적 작가 크레딧·이번 달 소모 3개 수치, `토큰 충전`(기존 충전 화면), `토큰 소모 상세`·`정산·수익`(Phase 31 화면 — 31이 병합되기 전에는 링크를 숨김), 최근 결제 3건(Phase 5 `payment_orders` 기준 토큰 충전 결제). `구독 · 결제 내역 보기`(영수증·환불)는 Phase 34 전까지 비활성 `준비 중`. 작가 크레딧 수치는 작가에게만 보인다.
- **D-10:** 탈퇴는 기존 소프트 삭제 정책(`softDeleteAccount`, 연재 중 작품이 있어도 탈퇴 가능)을 그대로 쓰고, 대화상자에 **삭제될 것 요약**(작가: 작품 수·잔액, 독자: 잔액)과 **`탈퇴` 입력란**을 추가해 정확히 일치할 때만 `탈퇴하기`가 켜진다. 기존 안내(되돌릴 수 없음, 결제·토큰 기록은 법적·정산 목적으로 보존)는 유지한다. 서버 action도 확인 문구를 받아 다시 검사한다(Claude 재량: 문구 비교 위치).

### 작품 섹션 (HUB-09)
- **D-11:** 새 작품 기본값은 **실제로 동작하는 것만** 노출한다. 지금은 `댓글 허용` 하나다. 바꾸면 **새로 만드는 작품에만** 적용되고(`works.comments_enabled` 초기값), 기존 작품은 그대로 두며 “기존 작품은 각 작품 설정에서 바꿔요” 안내를 둔다. 선호작 새 회차 알림·설정 문서 기본 공개·AI 이미지 표기는 기능을 만드는 phase(알림 발송 phase, Phase 36)가 같은 기본값 목록에 한 줄씩 추가할 수 있게 목록 구조로 만든다(작품 설정의 `SETTINGS_SECTIONS` 방식).
- **D-12:** **작품별 유료 회차 기본 가격 설정은 만들지 않는다**(사용자 결정 2026-12-15: “플랫폼이 가격 고정”). 에디터 발행 설정의 유료 초기 가격은 지금처럼 플랫폼 고정값 10(`PRICE_TIERS[0]`)이고, 회차마다 10·30·50·100 중 고르는 기존 동작은 유지한다. 따라서 이 phase에서 `works`에 기본 가격 컬럼을 추가하지 않고 에디터 발행 설정도 바꾸지 않는다.
- **D-13:** 작품 섹션에는 내 작품 목록(제목·연재 상태)과 작품마다 `작품 설정`(기존 `/studio/[workId]/settings`) 링크를 둔다. `세계관 공개` 링크는 Phase 36 전까지 두지 않는다. 기존 작품별 설정 페이지는 그대로 유지한다(허브는 링크만).

### 메뉴 구조 (사용자 요청 2026-12-15)
- **D-14:** 메뉴는 **계정(독자·작가 공통: 내 계정·지갑)** / **작가(작가 전용: 작가 프로필·AI 키·AI 커넥터·작품 기본값)** 두 그룹으로 나눈다. AI 키 관리는 작가 그룹에서만 쓰며 독자 화면·독자 메뉴·공통 계정 화면 어디에도 나오지 않는다(기존 `/account`의 BYOK 요약 카드도 없앰). 작가 전용 화면은 `/settings/writer/*` 아래 두고 한 레이아웃에서 작가 여부를 검사한다. 작가 이름·소개는 공통 계정 화면이 아니라 작가 그룹의 `작가 프로필` 화면에 둔다. D-01·D-03·D-04의 주소·그룹 표현은 이 결정으로 대체된다.

### Claude's Discretion
- 모바일에서 좌 메뉴 형태(상단 가로 탭·드롭다운·메뉴 목록→상세 2단), 메뉴 그룹명·문구, 빈 상태(작품 0개) 표현 — UI-SPEC에서 정한다.
- 새 작품 기본값 저장 위치(프로필 컬럼 vs 작가 설정 테이블)와 마이그레이션 형태. 새 테이블·RPC를 만들면 0039 OAuth 경계(`oauth_browser_only` 정책, definer RPC 첫 문장 `mcp_reject_oauth_caller`)와 `tests/mcp/migration-oauth-boundary.test.ts`를 따른다.
- 작가 소개 길이 상한, 저장 성공·실패 피드백 방식.

### 요구사항 문구 변경 필요 (총괄 반영 대상)
- HUB-09: “작품별 유료 회차 기본 가격(10·30·50·100토큰, 이미 발행한 회차는 불변)을 정하고, 에디터 발행 설정에 그 기본값이 미리 선택된다” 부분 삭제(D-12). 남는 범위: 새 작품 기본값(현재는 댓글 허용만, D-11) + 작품 목록 링크.
- HUB-09의 기본값 4종 중 3종(선호작 알림·설정 문서 기본 공개·AI 이미지 표기)은 각 기능 phase로 이관(D-11).
- ROADMAP Phase 32 Goal의 “작품별 유료 회차 기본 가격 포함” 문구 삭제.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### 요구사항·로드맵
- `.planning/REQUIREMENTS.md` — HUB-07·08·09 원문 (HUB-09는 D-11·D-12로 축소)
- `.planning/ROADMAP.md` §Phase 32 (그리고 Phase 25·30·31·33·34 — 링크·메뉴 경계)

### 이전 결정
- `.planning/phases/16-studio-workflow-upload/16-CONTEXT.md` — D-01(`/account` BYOK 요약+링크)과 2026-10 개정 “허브가 생기면 링크 대상을 허브 AI 섹션으로 옮긴다”
- `.planning/phases/10-byok/10-CONTEXT.md`, `10-UI-SPEC.md` — 키 관리 화면 규칙(옮길 때 기능·문구 유지)

### UI 설계
- `.planning/design/UI-DESIGN-BACKLOG.md` — “통합 설정 허브(계정·지갑·작품)” 행(29번 보드), “AI 설정”(4번 보드), “독자 계정 설정”(14·15번 보드)
- `.planning/design/UI-DESIGN-RESUME.md` — 목업 작업·갱신 절차
- `.planning/design/mockups/project/SettingsStudio.dc.html` (29번 보드), `SettingsHub.dc.html` (4번 보드), `AccountSettings.dc.html` (14번 보드) — D-06(14일 제한), D-09(링크 비활성), D-11(기본값 1개), D-12(가격 설정 없음)로 달라진 부분이 있음

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `app/account/page.tsx`, `app/account/DeleteAccountButton.tsx`, `app/account/actions.ts` — 계정 정보·탈퇴(Dialog, 포커스 처리) — 허브 계정 화면으로 옮기고 확인 문구 입력 추가
- `app/studio/settings/ai-providers/*`(page·ByokKeyCards·actions·model-availability-actions), `app/studio/settings/mcp-connections/*` — 허브 AI 섹션으로 이동
- `lib/auth/writer.ts` `upgradeToWriter` — 필명 2~20자 검사, 23505 → “이미 사용 중인 필명입니다.” 메시지 재사용
- `lib/auth/account.ts` `isAccountActive`, `softDeleteAccount`
- `app/studio/[workId]/settings/sections.tsx` `SETTINGS_SECTIONS` — 기본값 목록 구조의 본보기, `components/studio/work-comment-setting.tsx`
- `lib/chapters/price-tiers.ts` `PRICE_TIERS` — 변경 없음(D-12)
- `components/layout/account-panel.tsx` — 톱니 링크(`/account`) 교체 지점
- `lib/payments/orders.ts` (`payment_orders`) — 최근 결제 3건

### Established Patterns
- 서버 컴포넌트에서 `getUser` → `profiles(role, deleted_at)` → `isAccountActive` 확인 후 redirect
- 작가 전용 화면은 `role !== 'writer'`면 redirect
- 0039 이후 모든 새 테이블·definer RPC에 OAuth 경계 적용(정적 검사 테스트 존재)

### Integration Points
- 링크 교체 대상: `components/ai/model-picker.tsx`, `components/proposals/refine-model.ts`, `components/proposals/inbox.tsx`, `components/proposals/proposal-queue.tsx`, `app/studio/[workId]/chapters/[chapterId]/ai-panel/{AiPanel,AiPanelNotice,DefaultFallbackNotice}.tsx`, `lib/ai/chat-request.ts`, `components/reader/comment-panel.tsx`, `app/write/start/actions.ts`, `app/auth/complete-email/actions.ts`
- 새 작품 생성 경로(works insert)에 기본 `comments_enabled` 반영
- 테스트: 기존 경로 문자열을 검사하는 테스트(예: ai-providers·mcp-connections·account 관련)는 새 주소로 갱신

</code_context>

<specifics>
## Specific Ideas

- 좌 메뉴 구조는 29번 보드를 따른다: 계정(프로필 · 지갑) / AI(키 · 모델 · 사용량, AI 커넥터) / 작품(새 작품 기본값 · 내 작품). 29번 보드의 `대여 가격 30%`·작품별 가격 선택·기본값 4종 토글·`세계관 공개` 링크는 이 phase에서 빠진다.
- 탈퇴 대화상자 문구는 29번 보드의 “작품 n개, 설정 문서 n개, 잔액 n토큰이 삭제돼요. 아래에 `탈퇴`를 입력하면 버튼이 켜져요.”를 기준으로 하되, “연재 중 작품이 있으면 먼저 완결·삭제” 문구는 쓰지 않는다(D-10).

</specifics>

<deferred>
## Deferred Ideas

- 선호작 독자에게 새 회차 발행 알림 발송 + 그 기본값 — 알림 기능 phase에서
- 설정 문서 기본 공개 · AI 생성 이미지 표기 기본값, 작품별 `세계관 공개` 링크 — Phase 36(LORE-01·02)
- 독자 닉네임 변경(14일)·자동 결제 방식 — Phase 33(RENT-05), 허브 계정 섹션에 메뉴 추가
- 구독·결제 내역·영수증·환불 — Phase 34 (허브의 `구독 · 결제 내역 보기` 활성화)
- 경제 관리 상세·정산 링크 활성화 — Phase 31 병합 시
- 본인 확인 화면 — Phase 25 (허브 `본인 확인하기` 버튼 활성화)
- 탈퇴 시 연재 중 작품·독자 소장 회차 처리 정책 강화 — 법무 확인 후 별도 논의
- 할 일 매칭 `2026-09-17-phase-07-deferred-browser-checks.md`(키워드 우연 일치, 관리자 영역) — 이 phase와 무관, 편입하지 않음

### 교차 phase 메모 (병렬 discuss 중인 세션과 맞출 것)
- Phase 30: 대시보드의 설정 진입·`BYOK 관리` 링크 → `/settings/writer/ai`(허브 작가 그룹의 AI 키 화면)
- Phase 31: 경제 관리 상세·정산 화면 주소를 정하면 허브 지갑 카드의 두 링크가 그 주소를 쓴다. 지갑 3개 수치(잔액·누적 크레딧·이번 달 소모)는 31의 집계 함수를 재사용할 수 있으면 재사용
- Phase 25: 본인 확인 화면 주소를 정하면 허브 `본인 확인하기` 버튼이 그 주소를 쓴다. 25가 계정 섹션에 별도 메뉴를 원하면 허브 메뉴 목록에 추가
- 마이그레이션 번호: 25·30·31과 동시에 진행되므로 plan 시점에 총괄과 번호를 맞춘다

</deferred>

---

*Phase: 32-settings-hub*
*Context gathered: 2026-12-15*
