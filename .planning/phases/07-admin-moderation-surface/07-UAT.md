---
phase: 07
plan: 07-07
type: uat
status: accepted-with-deferred   # Phase 7 완료 처리(사용자 결정 2026-09-17), §4 2건은 todo로 추적
date: 2026-09-17
---

# Phase 7 UAT — browser acceptance (07-07 task 3)

## Setup

| Item | Value |
|------|-------|
| App | `next dev` via `.claude/launch.json` (`next-dev`), http://localhost:3000 |
| Browser | Claude desktop in-app browser pane; viewports 1440x900 and 390x844 (emulated), light + dark (`.dark` class) |
| DB | Test Supabase project (see `docs/admin-moderation.md` §1) |
| Admin account | User's own Kakao OAuth account (pen name 노벨스크립트데모), logged in by the user. Admin granted via `grant_admin` per `docs/admin-bootstrap.md` (operator label `claude-code (07-07 UAT)`); temporarily revoked and re-granted for the non-admin check; **currently active** |
| Fixtures | Test users created through the service-role admin API (`uat-0707-*@novelscript.test`): writer "UAT검수작가", readers ×3. Work "[UAT] 운영 검수용 작품 — 아주 긴 제목…" with free chapter 1 (long Korean body) and paid chapter 2 (10 tokens). 5 reports on it (3 on ch1 incl. a long detail, 1 work-wide, 1 on ch2) + 1 report on the user's own "달빛 아래 검객" ch1. 50 test tokens granted to the admin account's wallet (`UAT_GRANT`, ref `07-07-uat`) |

Evidence is DOM text/network state captured through the browser tools plus DB queries; screenshots were viewed in-session (the pane tool does not write image files), so evidence below is recorded as observed values.

## Results

| # | Journey | Result | Evidence |
|---|---------|--------|----------|
| 1 | Anonymous `/admin`, `/admin/reports`, `/admin/reviews` | PASS | HTTP 404, Next 404 page |
| 2 | Logged-in **non-admin** (admin revoked) `/admin`, `?tab=reviews`, report detail, review detail | PASS | All 4 → 404; response HTML contains no fixture names or internal reasons |
| 3 | Non-existent report id as admin | PASS | 404 |
| 4 | Grouped queue (desktop 1440) | PASS | ch1 group = "3건 · 기타, 스팸/광고, 혐오·유해 콘텐츠 · 신고자 3명"; work-wide and ch2 as separate groups; oldest-first; no horizontal overflow; long title wraps |
| 5 | Queue at 390x844 | PASS | Table hidden, `dl` label/value rows (5), `scrollWidth == 390`; pagination buttons visible |
| 6 | Status filter (처리 완료) | PASS | `?status=resolved` lists resolved groups with 블라인드됨 badge where applicable |
| 7 | Report detail | PASS | All 3 reports with reporter/time/long detail (wraps), chapter body as plain text, author history ("다른 신고", "과거 조치"), action form scoped to "검토한 미처리 신고 3건" |
| 8 | Reason validation | PASS | Blind with empty reasons: submit blocked, `moderation-reason`/`moderation-reason-public` invalid, no dialog |
| 9 | Confirmation dialog keyboard | PASS | Blind/suspend dialog shows target + effect + public reason; initial focus on 취소; Escape closes without any DB change (verified: 0 new actions/sanctions after Escape) |
| 10 | Chapter blind on purchased paid chapter | PASS | 1 `chapter_blind` action, report resolved, `admin_blinded=true` |
| 11 | Reader view of blinded purchased chapter (390x844) | PASS | "검토 중인 콘텐츠입니다 / 공개 사유 / 이미 소장한 회차예요…" ; body text absent from DOM **and** from a fresh SSR/RSC fetch; internal reason absent |
| 12 | Timed suspension (7 days, KST input 2026-09-24 17:00) | PASS | `user_suspend` action; `user_sanctions` suspension `ends_at=2026-09-24T08:00Z` (correct Asia/Seoul conversion); profile cache `suspension` |
| 13 | Warning while suspended (second tab) | PASS | `user_warn` recorded; profile cache stays `suspension` |
| 14 | Stale conflict | PASS | Tab A (old version) submits 기각 after tab B warned → "다른 관리자가 이 항목을 변경했습니다. 새로고침 후 확인해 주세요." + 새로고침; after refresh "미처리 신고가 없습니다"; no extra action |
| 15 | Self-sanction guard | PASS (UX note) | Warn on own work rejected server-side (`self_sanction_forbidden` → `validation_failed`); UI shows generic "입력 내용을 확인해 주세요." — see finding F-2 |
| 16 | Writer blind notice in studio (own chapter) | PASS after fix | Notice with public reason + "재검토 요청"; copy bug F-1 fixed |
| 17 | Writer re-review request | PASS | Button → "검토 요청됨" (disabled); request appears in admin 재검토 요청 tab |
| 18 | Admin resolves review → 블라인드 해제 | PASS | `review_unblind` action, request `unblinded`, chapter unblinded, detail shows "처리된 요청입니다" |
| 19 | Admin direct unblind of purchased ch2 | PASS | `chapter_unblind` action |
| 20 | Purchased reader restoration + wallet | PASS | Body "유료 본문 — …" readable again without purchase prompt; wallet 40 (50 grant − 10 once); ledger exactly 2 rows; order PAID; 1 entitlement |
| 21 | Dark mode (queue, 390) | PASS | bg lab(2.7) / text lab(98); badges legible |
| 22 | Home feed hydration | PASS after fix | Hydration mismatch on trending badge fixed in 23ffc54; no hydration error after reload |

Final DB snapshot after UAT: 0 open UAT reports, 0 blinded UAT targets, writer "UAT검수작가" suspension until 2026-09-24T08:00Z + 1 warning, 1 review request `unblinded`.

Note: two earlier actions in the audit log (07:34 `report_dismiss` and `work_blind` with reason "ㅁㄴㅇㄹ" on a leftover "테스트 작품") were performed manually by the user in the pane, not by the UAT script.

## Findings

| ID | Severity | Finding | Status |
|----|----------|---------|--------|
| F-1 | Low (copy) | `components/moderation/review-request.tsx` rendered "이 회차은" | Fixed e605d3a |
| F-2 | Low (UX) | Self-sanction attempt shows generic validation copy instead of a specific message | Open — not blocking |
| F-3 | Low (hygiene) | Existing reader DB tests leave "테스트 작품" reports in the shared test DB (12 open reports appeared from today's runs) | Open — pre-Phase-7 test hygiene |

## 4. Deferred manual acceptance (사용자 결정으로 완료 처리 — 반드시 추후 확인)

Tracked in `.planning/todos/pending/2026-09-17-phase-07-deferred-browser-checks.md`.

Both require logging in as the *sanctioned* user, which the single OAuth admin account cannot be (self-sanction is forbidden by design). Automated coverage exists (`tests/admin/user-flows.test.ts`, `sanctions*.test.ts`), but browser acceptance is not yet observed:

> 2026-10-08 진행 기록: 두 번째 계정(Google "새작가")이 브라우저에 로그인된 상태에서 영구 정지 부분을 확인했다(항목 2의 일부). 제재는 관리자 UI 대신 DB에서 admin_actions 행 + apply_user_sanction으로 부여했고(관리자 계정은 Kakao라 같은 브라우저 세션 불가), 해제도 같은 경로의 `user_sanction_lift`로 했다.
> - PASS 작품 생성, 회차 저장(토스트), 작품 좋아요, 작품 신고, 유료 회차 구매 모두 "계정 이용이 제한되어 이 작업을 할 수 없어요. 기존 작품과 구매한 회차는 계속 볼 수 있어요." 문구로 차단, DB에 신고·작품 생성 0건.
> - PASS 이미 구매한 유료 회차(2화 유료 회차)와 무료 회차 열람은 그대로 됨. 프로필 캐시 sanction_kind=permanent_suspension(ends 없음).
> - PASS 해제 후 sanction_kind=none, 회차 저장이 다시 "저장했어요."로 동작.
> - 미확인: 경고 확인 흐름(1번), 지갑 잔액 표시 화면, 기간 정지 만료 자동 복구.

> 2026-12-22 진행 기록(총괄 세션, 공유 DB): p25 테스트 계정(`ded56b8a-…`)에 관리자(Kakao) 명의 admin_actions 행 + `apply_user_sanction`으로 부여, 브라우저는 p25 임시 세션으로 확인했다. 남은 미확인 3건 모두 PASS.
> - PASS 경고 확인 흐름: 하이드레이션 후 `운영 알림`에 공개 사유 표시 → `확인했습니다` → 알림 사라짐, `warning_acknowledgements` 1행, 새로고침 후 다시 뜨지 않음.
> - PASS 기간 정지(4분) 중: 좋아요·선호작·알림 받기·유료 회차 구매가 정지 안내 문구로 차단, 작가 구독은 `계정이 정지되어 알림 구독을 바꿀 수 없어요…`(Phase 28 정지 계정 항목), DB에 좋아요·구독·소장 0건. 헤더 지갑 잔액(994) 표시와 무료 회차 열람은 그대로.
> - PASS 만료 자동 복구: 종료 시각이 지난 뒤 새로고침만으로 좋아요가 다시 동작(시험 좋아요는 취소). 프로필 캐시 `sanction_kind`는 `suspension`으로 남지만 판정은 DB `now()` 기준이라 정상.

1. **Warning acknowledgement survives reload** — log in with a second account, have the admin warn it, confirm the notice appears, acknowledge, reload, confirm it stays acknowledged.
2. **Suspended user UI** — same second account suspended: write actions (studio save, like, report, purchase) show the suspension copy; purchased chapters and wallet balance remain visible.

## 5. 07-15 체크포인트 결과 (2026-12-22, 사용자 승인 전)

`07-15-PLAN.md`의 남은 항목을 기존 기록(§Results 22건, §4)과 대조해 확인했다. **판정은 모두 사용자 승인 대기이며 07-15 SUMMARY는 만들지 않았다.** 코드는 브랜치 `claude/phase07-15-uat-f5353b`(`b293f65`), 앱은 공유 DB에 연결된 `next dev` 3000, 계정은 관리자(Kakao)다. 1차 확인은 공유 DB를 읽기만 했고, 사용자 지시로 한 2차 확인만 테스트 계정·작품에 썼다.

판정: PASS = 이번이나 이전에 직접 관찰, PASS(DB)·PASS(단위) = 브라우저가 아니라 테스트로만 확인, 미확인 = 근거가 모자람.

### 15-01 실DB — PASS (78/78, 실패 0, skip 0, 762초)

일회용 DB에서 계획이 지정한 8개 파일을 직렬로 한 번 실행했다(재실행 없음).

| 파일 (`tests/admin/*.database.test.ts`) | 통과 | 확인한 것 |
|---|---|---|
| blueprint-queries | 7 | 브라우저 역할 거부, 상태 혼합 대상 한 그룹, 25건 페이지, 독자·작가·경고만 있는 사용자 |
| sanction-adjustment | 12 | 30→1일, 1→7일, 영구→기간, 해제, rollback, 같은 키 재시도, stale, 신규 정지와 2세션 경쟁 |
| unblind-notifications | 7 | 선호작 독자에게만 1회, 유지·숨김·계정 해제는 없음, 비공개·개별 블라인드 제외, 본인만 조회·확인 |
| foundation | 9 | 역할·자기 권한 부여 거부, 캐시 보호, 경고 확인 |
| operations | 15 | 신고 처리·기각, stale, rollback, 재검토 |
| sanctions | 11 | 정지 중 쓰기 차단, 구매 회차·지갑 읽기 유지 |
| blinding | 9 | 구매권 보존·해제 후 복구, 이중 차감 없음 |
| concurrency | 8 | 실제 2세션 lock 대기 경쟁, 결제와 블라인드 순서 |

공유 DB의 0029는 카탈로그 SELECT로만 대조했다. PASS: 관리자 RPC 4개는 PUBLIC·anon·authenticated 실행 불가(service_role만), 알림 확인 함수는 authenticated만, `publication_notifications`는 세 API 역할 모두 테이블 쓰기 권한이 없고 본인 행 조회 정책과 fanout 트리거가 있다.

### 15-02 자동 검사

| 검사 | 결과 |
|---|---|
| unit `tests/admin` 전체 + `tests/commerce/actions.test.ts` | PASS — 19파일 548/548 |
| `tsc --noEmit` | PASS — `next typegen` 뒤 오류 0(새 워크트리에는 생성 타입이 없어 첫 실행은 `LayoutProps` 1건 실패) |
| ESLint `--max-warnings=0` (`app components lib tests`) | **FAIL** — 오류 2·경고 1. `components/moderation/suspension-notice.tsx:65,118`(`react-hooks/set-state-in-effect`), `tests/author/subscriptions.test.ts:30`(미사용 변수). 07-08~07-13 산출물이 아니라서 여기서 고치지 않았다 |

### 15-02 브라우저

| 계획 항목 | 세부 | 판정 | 근거 |
|---|---|---|---|
| 1 | 프로필 메뉴 `관리자` → `/admin`, 작가 메뉴 유지 | PASS | 메뉴에 `작품 관리하기`·`대시보드`와 `관리자`가 함께 보이고 클릭 시 `/admin` |
| 1 | 비로그인 `/admin`·제재 탭·신고 상세 | PASS | 쿠키 없는 요청 3건 모두 404, 내부 사유·작가 이름 없음 |
| 1 | 비관리자 `/admin` 404 | PASS | 2026-09-17 §Results 2 |
| 1 | 비관리자에게 메뉴 링크 숨김, 권한 회수 후 action 거부 | PASS(단위) | `admin-menu`, `action-boundary`. 브라우저는 다른 계정이 필요해 미관찰 |
| 1 | 1440x900·390x844, light/dark | PASS, 표시 문제 1건 | 신고 목록·신고 상세·제재 이력을 두 폭에서 확인, 390에서 `scrollWidth` 390. dark는 `.dark` 클래스로 목록(390)·상세와 제재 이력(1440)을 확인. 탭 이름 줄바꿈은 BUG-10 |
| 1 | 200% zoom | PASS(대체) | 1440의 200%에 해당하는 720x450 뷰포트에서 신고 목록 가로 넘침 없음. 브라우저 확대 기능 자체는 쓰지 않음 |
| 1 | 키보드 | PASS | Tab 순서대로 메뉴·탭·필터·신고 링크에 포커스 표시, 화살표 키로 필터 변경, 계정 메뉴 Enter 열기·Esc 닫기 후 포커스 복귀 |
| 2 | 세 탭(+Phase 29 댓글 신고 탭) | PASS | 작품·회차 신고, 작가 재검토, 제재 이력 화면을 열어 확인. 재검토 요청은 0건이라 빈 상태만 봄 |
| 2 | 필터 미처리·처리 완료·기각·전체 | PASS | 각각 0·1·1·2 그룹, URL과 제목 일치 |
| 2 | 신고 묶음 | PASS | 같은 작품 신고 2건이 한 행("2건 · 신고자 1명") |
| 2 | 한 대상에 여러 상태가 섞인 묶음 | PASS | 전체 필터에서 `[UAT] 변방의 기사`가 한 행, 2건, `미처리`와 `처리 완료` 배지 함께 표시(2차 확인) |
| 2 | 상세 → 목록 복귀 URL | PASS | `?status=all&page=2` 상세에서 `신고 목록` 클릭 시 같은 URL |
| 2 | 데이터가 있는 2페이지 이동 | PASS(DB) | 25건 페이지 테스트. 공유 DB는 한 페이지 분량이라 빈 2페이지와 이전 링크만 봄 |
| 3 | 과거 타임라인: 경고·기간 정지·영구 정지·해제, 만료 | PASS | 사용자 3명. 만료된 정지는 `현재 제재 없음`이고 해제·변경 버튼 0개. 표시 시각과 ISO 일치(예: 08:17Z = 오후 5:17 GMT+9) |
| 3 | 목록에 없는 사용자 URL | PASS | "선택한 사용자가 현재 목록 페이지에 없습니다…" 안내 |
| 3 | 현재 정지 중 행 | PASS | `기간 정지 중`과 종료 시각, 해제·변경 버튼 표시. 해제 후 버튼 0개(2차 확인) |
| 3 | 독자 행, 경고만 있는 사용자 | PASS(DB·단위) | `blueprint-queries`, `blueprint-ui`. 공유 DB에 해당 사용자 없음 |
| 3 | 프리셋 1·7·30일 계산과 DB 종료 시각 | PASS | 정지 폼의 미리보기가 각각 1·7·30일 뒤. 30일 정지와 1일 변경은 저장값이 미리보기와 밀리초까지 일치, 7일 변경은 화면과 DB의 종료 시각 일치(2차 확인) |
| 3 | 해제·기간 변경 대화상자: 빈 사유 첫 포커스, Esc, 처리 중 중복 차단, 오류 시 입력 유지, stale 안내 | PASS | 아래 "2차 확인" |
| 4 | 30→1일, 7일 연장, 해제가 이력에 쌓임 | PASS, 표시 문제 1건 | 관리자 화면에서 차례로 실행. 이력에 `기간 변경` 2건(이전 → 새 종료 시각)과 `제재 해제`가 쌓이고 DB seq 10~15와 일치. 사유 중복 표시는 BUG-11 |
| 4 | 정지 중 쓰기 차단·만료 복구·구매 회차 열람·잔액·경고 확인 유지 | PASS | §4의 2026-10-08·2026-12-22 기록 |
| 5 | 선호작 독자에게 공개 알림, 블라인드·계정 해제에는 없음 | PASS | 선호작에 담은 계정이 블라인드 직접 해제 뒤에만 알림 1건을 받음(2차 확인) |
| 5 | 구독만 한 독자·재검토 유지는 알림 없음, 재검토 해제는 알림 있음 | PASS(DB) | `unblind-notifications`. 화면은 미관찰 |
| 5 | 확인 실패 시 유지·재시도, 확인 후 새로고침 유지, 내부 사유 비노출 | PASS | 아래 "2차 확인" |
| 6 | 신고 처리·기각, 재검토 → 해제, 구매 회차 블라인드 후 복구 | PASS | 2026-09-17 §Results 10~20. 이번에는 DB 스위트로만 회귀 확인 |

### 2차 확인 — 테스트 계정으로 제재·공개 알림 실행 (2026-12-22, 사용자 지시)

사용자가 테스트 계정으로 직접 확인하라고 지시해, 1차에서 미확인이던 화면을 공유 DB에서 실행했다. 대상은 `UAT검수작가`와 그 작품 `[UAT] 변방의 기사`(시작 때 신고·선호작 0건)뿐이고, 모두 화면 조작으로 했다. 로그인은 바꾸지 않았다. 관리자 계정이 신고자와 선호작 독자 역할을 겸했으므로, **관리자가 아닌 독자 계정의 화면은 본 것이 아니다.**

| 확인 | 결과 |
|---|---|
| 빈 사유 제출 | 기간·내부 사유·공개 사유 오류 표시, 첫 포커스가 내부 사유 칸 |
| Esc | 창이 닫히고 포커스가 `기간 변경` 버튼으로 복귀, DB 변경 없음, 다시 열면 입력 유지 |
| 전송 실패(브라우저에서 요청 1회 차단) | "처리하지 못했습니다. 다시 시도해 주세요.", 사유·기간 유지, 재시도는 같은 키 사용 |
| 빠른 두 번 클릭 | 요청 1회, 처리 중 버튼 비활성, 기간 변경 1건만 기록 |
| 다른 탭에서 먼저 바뀐 뒤 제출 | "다른 관리자가 이 항목을 변경했습니다…" 안내, 입력 유지. `새로고침` 뒤 현재 값이 갱신되고 그대로 해제 성공 |
| 블라인드 중 독자 화면 | 본문 대신 "검토 중인 콘텐츠입니다"와 공개 사유, 알림 0건 |
| 블라인드 해제 후 | "[UAT] 변방의 기사 공개" 알림 1건, 링크는 작품 주소. 화면 HTML과 알림 응답에 내부 사유 표식 없음 |
| 알림 확인 실패 → 재시도 → 새로고침 | 실패 시 알림과 오류 문구 유지·DB 미확인 상태, 재시도 후 사라짐, 새로고침해도 다시 뜨지 않음 |

되돌린 상태: 계정 `제재 없음`, 작품 블라인드 해제, 선호작 0건, 열린 신고 0건. 처리 완료 신고 2건, 제재 이력, 감사 기록, 확인된 알림 1건은 기록으로 남는다.

### 발견

| ID | 심각도 | 내용 | 상태 |
|---|---|---|---|
| BUG-10 | low | 390px에서 관리자 탭 이름이 "댓글 신/고"처럼 단어 중간에 꺾임 | open, `bugs/BUG-10-admin-tab-label-wrap.md`. 코드 수정됨, 병합 뒤 화면 확인 대기 |
| BUG-11 | low | 제재 이력의 기간 변경 항목에 같은 사유가 두 번 표시됨 | open, `bugs/BUG-11-duration-change-duplicate-reasons.md`. 코드 수정됨, 병합 뒤 화면 확인 대기 |
| 관찰 | — | 충돌 안내의 `새로고침`을 누르면 값은 갱신되지만 안내 문구가 창에 그대로 남음 | 기록만 |
| 관찰 | — | 관리자가 없는 신고·재검토 ID를 요청하면 HTTP 상태가 200이다(신고 쪽 화면은 404로 표시, §Results 3에는 404로 기록). `app/admin/loading.tsx` 때문에 응답이 먼저 시작돼서로 보인다(원인 미검증). 비로그인은 404 | 기록만 |

### 사용자가 할 것

1. **07-15 승인** — 승인하면 SUMMARY를 만든다. 테스트로만 확인한 항목은 위 표의 PASS(DB)·PASS(단위) 행이다.
2. **BUG-10·BUG-11 화면 확인** — 코드는 고쳤다(BUG-10은 B안). 이 브랜치를 병합한 뒤 `/admin` 탭과 `UAT검수작가` 제재 이력을 확인하면 버그 문서를 닫는다.
