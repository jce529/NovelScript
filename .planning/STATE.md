---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: Overview
status: executing
stopped_at: Phase 14 master 병합·공유 DB 0045·0046 적용(2026-12-13) — 0051 보류(0052가 `user_is_verified`를 자체 정의해 0052~0055는 기술적으로 독립, 단 0052도 이메일 전용 가입자를 완독 집계에서 뺌), 21·26·28 수동 확인 대기, 29 실행 기록 없음, 22·23 plan 전
last_updated: "2026-12-12T00:00:00.000Z"
last_activity: 2026-12-13
progress:
  total_phases: 38
  completed_phases: 10
  total_plans: 206
  completed_plans: 189
  percent: 21
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-08-25)

**Core value:** 작가가 이 IDE로 실제로 반복해서 집필하고, 독자가 그 결과물에 몰입해서 완독·연독한다 — 창작과 소비 양쪽 루프가 동시에 성립해야 의미가 있다.
**Current focus:** 공개 출시 범위 독자·작가 화면(Phase 21~29) 실행 + 코드 완료 phase들의 수동 확인 정리

## Current Position

Phase: 21~29 (공개 출시 범위 독자·작가 화면) — 병렬 진행
Plan: 21·26·28 코드 완료(수동 확인 대기), 27 코드 완료·사용자 검증 끝·master 병합(2026-12-13), 29 Planned(실행 기록 없음), 22·23 Discussed+UI-SPEC(plan 전)
Status: Executing — 코드 완료 phase 13개가 사람 확인 대기
**2026-12-12 상태 정리(원격 동기화 직후, HEAD `220a4df`):** 로컬 master가 원격보다 26커밋 뒤처져 있던 것을 fast-forward로 받았다. 미병합 브랜치는 로컬·원격 모두 0개. 2026-11-13~18 사이 반영분: Phase 21 연재 목록(0056)·Phase 26 읽기 진도·완독 데이터(0053~0055)·Phase 28 작가 페이지·구독(0057)이 코드 완료·master 병합(공유 DB는 셋 다 미적용, 0056·0053~0055·0057은 일회용 DB만), Phase 22 내서재(LIB-01~05, 0061 배정)·23 랭킹(RANK-01~04, 0062 배정)은 discuss·UI-SPEC 완료, Phase 27 검색(0058)·29 댓글(0059·0060)은 PLAN 작성 완료. **Phase 29는 ROADMAP에 "실행 중(2026-11-18 phase-29 세션)"으로 적혀 있었으나 로컬·원격 어느 ref에도 29의 코드 커밋이 없다** — 다른 기기에서 push하지 않은 작업이 있는지 확인 전까지 Planned로 본다. Phase 27의 선행(21·28)은 모두 병합돼 실행 가능하다. 정리 후보: 병합 완료 워크트리 8개, 빈 폴더 `.claude/worktrees/agent-a6c9f766aa95d18f3`, 원격의 잘못 올라간 브랜치 `origin/origin`.
**2026-12-13 Phase 14 수동 인수 끝(브랜치 미병합) · Phase 12 완료:** `phase14-accept` 세션이 사용자 "반영해"로 보고. 브랜치 `refs/heads/claude/phase14-accept-90de66`(HEAD `a9130b6`), 13/13 plan(PLAN·SUMMARY 13개), MCP-05·06·07. 실제 Claude 커넥터 4.1~4.9·5.1~5.18, 375px·키보드·Dialog·role PASS(사용자가 에이전트 관찰 PASS를 최종 인정). 12-06 #7·#8·#9 PASS → Phase 12 6/6 완료(MCP-01·08 Complete). 버그 5건 수정 `fixed/14-01~05`(상태별 라벨·배지 즉시 갱신·preview 안내·`whoami` 필명 0045·되돌리면 검토 대기 복귀 0046, 일회용 DB만). **→ 2026-12-13 master 병합(`0d4f60e`, 사용자 지시)**: 충돌 없음, tsc 0·unit 3779/3779·일회용 DB read-boundary 20/20. 병합 조건이었던 ① 공유 DB 0045·0046 → 공유 DB 0045·0046 적용 끝(2026-12-13), 사후 점검 통과 ② 0051~0058 경계 회귀 수정 후 `tests/mcp/read-boundary.database.test.ts` 재실행(현재 3건 FAIL → 14-09 Task 1·VALIDATION Sign-Off pending). 남은 것: 스크린리더는 접근성 트리·포커스·낭독 영역 기준 PASS(실제 음성 미청취, `a9130b6`; 관찰 3건 기록만: 체크박스 상태 이중 낭독·되돌리기 응답 대기 약 1초 포커스 body·앱 전체 문서 제목 "Create Next App"), 사이드 채팅 6회 상한·`empty_answer`·BYOK 경로 미확인, 5.14 열려 있던 에디터 탭 저장 덮어쓰기 → 2026-12-14 BUG 14-06으로 수정·master 병합.
**2026-12-13 차단: MCP OAuth 경계 회귀(0051~0058) — 공유 DB 적용 전 필수 수정.** Phase 14 인수 세션이 일회용 DB read-boundary 테스트 3건 실패로 발견했다(총괄이 파일 집계로 재확인). 새 테이블 6개(`author_subscriptions`·`search_*`·`work_tags`)에 `oauth_browser_only` 정책 없음, 새 SECURITY DEFINER RPC 23개에 `mcp_reject_oauth_caller` 가드 없음(`toggle_author_subscriptions`·`replace_work_tags` 등 쓰기 포함), 0051이 `increment_chapter_view`를 가드 없이 재정의. 원인 phase: 21(0056)·24(0051)·26(0054·0055)·27(0058)·28(0057). 0051~0058은 모두 공유 DB 미적용이라 운영 영향은 없다. **→ 해소(2026-12-13, master 병합 `a441aa1`):** 0051·0054·0055·0057·0058을 번호 그대로 제자리 수정(0039 방식, 정책 6·가드 25, 0058 함수 10개는 변수 초기값을 가드 뒤로 이동), 일회용 DB read-boundary 20/20·unit 3770/3770·tsc 0. 재발 방지 정적 검사 `tests/mcp/migration-oauth-boundary.test.ts`(0040 이후 테이블 정책·definer 첫 문장 가드 검사, `mcp_whoami` 예외 선반영). 0052·0053·0056은 변경 없음. Phase 14 브랜치 병합 시 read-boundary 카탈로그의 `'mcp_whoami()': 'guard'` 1줄이 충돌하며 Phase 14 쪽 줄을 받으면 된다.
**2026-12-14 Phase 29 검증 끝 → master 병합(`97fd7b2`, 사용자 지시 "완료된 세션들은 병합해"):** `phase29-comments` 세션이 사용자 "검증 끝" 후 보고(세션 기록으로 확인). 9/9 plan, CMT-01~06, 0059·0060 일회용 DB만. 병합 충돌은 read-boundary 카탈로그 1곳(22·23·29 합쳐 공개 테이블 53, 차단 49로 해소) → 일회용 DB read-boundary 20/20. **병합 후 unit 1건 실패:** Phase 29의 새 검사 `tests/admin/server-client-boundary.test.ts`가 Phase 22의 `app/library/library-content.tsx`가 'use client' 모듈 `components/reader/library-owned-list`의 `buildOwnedLoadMoreHref`를 import하는 것을 잡음(29 BUG-01과 같은 유형, 소장함 24개 초과 `더보기` 경로 위험) → Phase 22 세션이 BUG 22-01로 재현·수정(`lib/reader/library-owned-href.ts` 공용 모듈, 수정 전 소장 24개 초과 시 `/library/owned` 500 → 수정 후 28개 계정으로 2페이지까지 200)해 master 재병합, tsc 0·unit 4157/4157. 사용자 브라우저 확인 후 bug-complete(`fixed/22-01`) 병합. 같은 때 Phase 29 영구 정지 화면(댓글·계정) 브라우저 UAT 통과(`6bf6f91`) 병합, 29 목업 Artifact는 2026-11-13 발행본 있음 — 남은 미검증은 실제 스크린리더 낭독뿐. **BUG 21-01 병합(사용자 지시 "네, 병합해줘"):** 연재 목록(`lib/discovery/work-list.ts`)의 `profiles(pen_name)` 임베드가 works↔profiles 관계 5개로 PGRST201(→ `/series` 전체 오류)이고 FK를 지정해도 profiles RLS로 남의 필명이 null → `owner_id`만 받아 `ranking_public_pen_names`(0062)를 100개씩 호출(`fixed/21-01`). 병합 후 tsc 0·unit 4161/4161. `/series` 브라우저 화면은 미확인. **0062가 없는 공유 DB에서는 연재 목록이 여전히 오류** — 0003부터의 구조라 공유 DB도 수정 전에 이미 같은 오류일 가능성이 높음(미확인). 공유 DB 0062 적용(0052~0056 뒤)으로 해소.

**2026-12-14 병합 3건(사용자 지시 "네, 순서대로 병합"):** ① Phase 22 — 병합 후 전체 unit 2건 실패(브랜치에서도 재현, 0061 이후 구독 상태를 `notify`로 읽는데 테스트 fake 행에 필드 없음, 코드 계약은 유지) → phase 세션이 테스트 데이터 수정(`22c0fae`) 후 재병합. ② Phase 23(`fb8d999`) — `lib/reader/navigation.ts`·`reader-header-frame.tsx`·`tests/reader/navigation.test.ts`·`reader-header.test.ts` 충돌을 양쪽 합쳐 수동 해소(랭킹 `/ranking`·내서재 `/library` 둘 다 활성). ③ 출시 전 수정(`prelaunch-fixes`, 충돌 없음) — `KRW_PER_WALLET_TOKEN` 10→7(충전 묶음 불변, AI 차감 약 1.43배), BUG 14-06(`fixed/14-06`, 회차·설정집 저장 시 기준 본문 비교·`updated_at` 조건 저장·충돌 대화상자, `saveChapterContentAction`·`saveNodeContentAction`에 `base` 인자 필수, `PRICE_TIERS`를 `lib/chapters/price-tiers.ts`로 이동). 병합 후 tsc 0·unit 3961/3961. 일회용 DB read-boundary 18/20 — 남은 2건은 미병합 Phase 29 객체(댓글 테이블 4·RPC 10)와 0059의 `handle_new_user()` EXECUTE 회수뿐, 29 병합 때 카탈로그에 반영. `.planning/business/토큰단가-산정.md` 8-10의 '아직 변경하지 않았고' 문구는 사용자 미추적 파일이라 미수정.

**2026-12-14 Phase 22 검증 끝 → master 병합:** `phase22-library` 세션이 사용자 "검증 끝, 보고해" 후 보고(세션 기록으로 확인). master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14), 7/7 plan, LIB-01~05. 0061 일회용 DB만(unit 132, DB 22/22, tsc 0, webpack 빌드, UAT 10/11). 후속 후보: 소장함 대여 만료 표시(Phase 33), 작가 알림 스위치가 구독자 수 조회 실패 시 화면만 되돌아감(Phase 28 `toggleAuthorSubscription` 버그 후보), 전체 lint의 Phase 28 테스트 경고 1건, 일회용 DB `handle_new_user()`와 read-boundary 카탈로그 불일치(출처 미확인). 병합 시 `lib/reader/navigation.ts`(23과 같은 파일)와 read-boundary 카탈로그(22·23·29) 충돌을 하나씩 푼다.

**2026-12-14 Phase 23 검증 끝 → master 병합:** `phase23-ranking` 세션이 사용자 "검증 끝" 후 보고(세션 기록으로 확인). master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소), 6/6 plan, RANK-01~04. 0062 일회용 DB만(랭킹 DB 9/9, unit 467, tsc 0, 정적 경계 검사 통과). read-boundary는 일회용 DB에 함께 있는 Phase 22·29 객체 때문에 2건 실패(23 객체는 카탈로그에 있음) — 22·23·29가 같은 일회용 DB를 쓰므로 병합은 하나씩, 매번 카탈로그를 합쳐 재실행한다. 공유 DB 적용 순서는 0052~0056 뒤 0062, 이어 사용자가 pg_cron 등록. **새 버그 후보:** Phase 21 연재 목록(`lib/discovery/work-list.ts`)의 `profiles(pen_name)` 임베드가 profiles RLS 때문에 비로그인·타인에게 필명을 못 보여 주고, 일회용 DB에서는 관계 모호 오류를 낸다(bug-plan 필요).

**2026-12-13 Phase 27 후속 병합(`08cc34a`, 사용자 지시):** phase 세션이 남은 이슈 4건을 처리한 커밋 8개(브랜치 HEAD `0ed8eb7`)를 병합했다. 검색어 운영 링크를 `components/admin/admin-nav.tsx`로 옮겨 `app/admin/page.tsx`는 Phase 27 이전 상태(Phase 29 병합 충돌 해소), UI-SPEC 차이 3건 해소(작가 대표작 미표시만 남음), 0058을 번호 그대로 제자리 수정해 후보 작품만 인기 점수 계산(합성 3000작품 기준 search 135→~28ms, 공개 조건 인라인·불일치 감지 테스트), Codex `gpt-6-sol` 재검토 BLOCKER 0. 360px 관리자·스튜디오·태그 저장 실패를 로그인 브라우저로 확인. 병합 후 unit 3765/3765·tsc 0. 남은 것: 공유 DB 0058 미적용, 검색어 남용 속도 제한 없음, 점수 최댓값 집계는 호출마다 공개 회차 전체 스캔, 키보드·스크린리더 세부·20개 초과 더보기 미확인, 오류 화면 헤더는 구조로만 확인.
**2026-12-13 Phase 5 완료·Phase 14 인수 세션:** 사용자가 Toss 테스트 키와 05-07 샌드박스 흐름 확인을 마쳐 Phase 5를 8/8 완료로 반영했다(PAY-01·03 Complete). Phase 14는 남은 14-09(수동 인수)를 `phase14-accept` worktree 세션으로 dispatch했고, 11-13 관찰 4건도 그 세션에서 bug 절차로 처리한다(11-13 인수 기록은 `90e3958`로 커밋).
**2026-12-12 Phase 27 독자 검색 검증 끝(2026-12-13 사용자 지시로 master 병합 `f03c55f`, 충돌 없음, 병합 후 unit 3757 통과·실패 6은 아래 기존 Phase 28 mock 건·tsc 0):** phase 세션이 `refs/heads/claude/phase27-search-443e26`(HEAD `5511d62`, 9f02443 이후 38커밋)에서 27-01~06을 실행했다. SEARCH-01~04 충족, SUMMARY 6개, `27-VERIFICATION.md`에 로그인·비로그인 브라우저 확인 반영. 결정 D-05(숨김 검색어 `search_hidden_terms`) 채택. 0058은 일회용 DB(`anzafn…`)에만 적용·DB 테스트 10/10, 전체 unit 3750 통과·tsc 0. Codex `gpt-6-sol` 교차 검증 블로커 4건 수정, 버그 2건은 `.planning/fixed/27-01`·`27-02`로 이관. 남은 것: 공유 DB 0058 미적용, `search_public_works`가 호출마다 전체 인기 점수 계산(캐시 필요), `record_search_query` 속도 제한 없음(같은 검색어 3회로 인기어 진입), UI-SPEC 차이 4건(작가 행 대표작·데스크톱 빈 화면 입력 중복·모바일 태그 필터 입력창·error.tsx가 헤더 대체), `app/admin/page.tsx` 링크 3곳이라 Phase 29 병합 시 충돌 가능, 360px 관리자·스튜디오 미확인. **master의 기존 실패 6건**(`tests/reader/work-detail-shell.test.ts` 4, `tests/world-tree/entrypoints.test.ts` 2)은 Phase 28이 `getPublicWorkAuthor`를 추가하고 mock을 갱신하지 않아 생긴 것이다. → 2026-12-13 두 테스트의 `@/lib/works/actions` mock에 `getPublicWorkAuthor`를 추가해 해소(unit 3763/3763 통과). 일회용 DB에 uat 데이터(태그·운영 선정어·숨김어·`featured_slots=1`·검색 로그, 사용자 계정 필명 `uat27작가`와 초안 작품)가 남았고 임시 관리자 행 3개는 모두 회수됐다.
**2026-11-01 병합:** Phase 12(12-01~05 완료, 12-06 Task 2 수동 대기)와 Phase 17(17-01~07 코드 완료, 수동 UAT 대기)을 master에 병합·push했다. 두 phase 모두 사람 검증 전이라 완료로 올리지 않았다. 남은 수동 항목은 `12-06-SUMMARY.md`·`17-UAT.md`의 '수동 확인 필요' 절. Phase 19(작가용 작품 홈 디자인)는 ROADMAP에만 등록, discuss 전.
**2026-11-10 Phase 14 두 갈래 병합(master 병합·푸시 완료, 14-13 포함 `da5011c`·`7f9fe65`):** 데스크탑이 `14-mcp/`(12 plan, 0051)로 새로 시작한 Phase 14와 로컬 `14-mcp-write-review/`(0041·0042, 14-01~14-08 완료)를 하나로 합쳤다. 로컬 구현을 뼈대로 쓰고 데스크탑 결정 일부(다중 초안, 작품당 30·작가당 100건 상한, 제어 문자 정규화, 전역 인박스·헤더 진입·트리 배지)를 14-10(0043)·14-11로 얹었다. `0051`·데스크탑 plan 12개는 채택하지 않고 설계 문서만 `_superseded/`에 보관. 남은 일은 14-09 수동 인수(일회용 DB + 터널 + 실제 Claude, 로그인 화면 대조, 12-06 #7~#9 포함)와 BUG-02(0050) 검증이다.
**2026-11-10 14-13 패치 형식·master 병합·공유 DB 적용:** 설정집 수정안과 회차 초안을 `edits[]`(`replace`/`replace_range`/`replaceAll`)로 제안할 수 있게 했다(0044, 읽기 도구 `contentHash`, 제안 RPC 안에서 원자 적용, 오래된 해시는 최신 해시를 돌려주며 거절). Codex `gpt-6-sol` 교차 검증에서 블로커 1·경고 2를 고쳤다. 단위 3396/3396, `patch-edits` DB 26/26. `claude/phase14-patch`를 master에 병합하고 푸시했으며 **공유 DB에 0041→0042→0043→0044를 파일 단위로 적용**했다(백업 없음, 사후 점검 통과). 0050은 미적용. 토큰 절감 효과는 측정 전이다.

**2026-11-11 BUG-02 완료(공유 DB 0050 적용):** 비로그인 홈 피드 statement timeout(500)을 0050으로 고쳤다. 일회용 DB 테스트 29/29, 격리 스키마 EXPLAIN 225ms→22ms, 공유 DB 적용 후 비로그인 홈 HTTP 200. `.planning/fixed/18-02 비로그인 홈 피드 타임아웃 수정.md`로 이관.

**2026-11-03 Phase 13 완료·master 병합(6d69b29):** 6/6 plan(9커밋)이 master에 `--no-ff`로 병합됐다(push 안 함). 일회용 DB(`anzafn…`)+터널+`next start`로 실제 Claude 커스텀 커넥터를 인수했다 — 연결, 읽기 전용 그룹 인식, "항상 허용" 후 읽기 도구 6개 무확인 실행, 본인 데이터만 반환(타인 작품 미노출), 해제 후 같은 연결 호출 차단 통과(12-06 Task 2 #3~#6·#10에 해당). 성공 기준 4는 사용자 판정으로 충족(메모: 기본 승인 카드는 Claude 클라이언트 정책). 12-06 #7·#8·#9는 pending이라 Phase 12는 완료로 올리지 않았다. 병합 후 `tests/mcp`+`tests/ai` 1339개 통과, 22개 실패는 모두 DB 연동 테스트(`tests/ai/chat`·`ai-service-settlement.database`·`ai-usage-db`, 환경 없이 postgres 접속 불가)이며 병합 전과 같은 수, tsc 오류 0건. 남은 것: 0037·0038·0039는 공유 DB 미적용(별도 승인, 이 순서로 적용), 일회용 DB의 임시 작가·작품 "전은재 개패기"는 0023 보호로 삭제 불가(live MCP grant 0), 일회용 Supabase Site URL은 원래 값 이력이 없어 `http://localhost:3100`으로 복구(원래 값 미확인), 터널 터미널 종료는 사용자 몫. 응답 프로토콜 기본 제외는 사용자 확정 기록 없이 계획대로 진행. 워크트리 `.env.disposable` 사본은 삭제했다.

Last activity: 2026-11-09

**Phase 2:** 2026-10-19 완료(검증 포함). 일회용 DB(0001~0023)와 브라우저 UAT 통과, BUG-02·03 수정. 실제 터치 기기·AI 응답 진행 중 접기는 수용(미검증) 항목. 근거는 `02-13-SUMMARY.md`·`02-VERIFICATION.md`.

**마이그레이션(일회용 DB 적용·DB suite 통과, 2026-10-19):** 0024·0025(Phase 3), 0026(4), 0027(5), 0029(7), 0030(11), 0032~0036(18)을 일회용 Supabase 프로젝트(`.env.disposable`, 공유 프로젝트와 ref 다름 확인)에 적용했다. 03-19·07-15·18-12의 실DB suite를 `READING_STATE_DB_TEST=1 COMPLETION_DB_TEST=1 WTREE_BRANCH_RACE_SCHEMA_COMMIT=1`로 skipped 0 실행해 통과(테스트 결함 3건 수정: timeline 픽스처 uuid 추론·`::text::jsonb`·단일 트랜잭션 deferred 복원, branching 상속 구간 위치·소유자 롤 soft delete). ~~**공유 프로젝트에는 아직 미적용 — 적용 금지.**~~ **2026-11-03 사용자가 금지를 해제했다.** 단, 공유 DB 적용은 별도 리허설을 통과한 뒤 파일·정지점마다 사용자 승인으로만 한다(현재 공유 DB는 0001~0021·0028만 적용, 계획 `.planning/gaps/2026-11-03-shared-db-catchup-plan.md`). 브라우저 UAT는 일부 수행(결함 3건 수정, 범위·pending은 `.planning/gaps/2026-10-19-disposable-uat-results.md`) — 03-19 Task 2·07-15 15-02·18-12 Task 2는 pending 항목이 남아 승인 대기, Toss 키 gate(05-07)는 대기. 0028·0031은 의도적 결번. 0011은 UTF-8 BOM으로 시작해 `apply-migration.mjs` 단독 실행 시 구문 오류 가능.

**수동 게이트 기능 점검(2026-10-23, 일회용 DB + 3100):** 에이전트가 03-19·07-15·18-12·04-12·16-03의 기능 항목을 브라우저·DB로 점검했다 — 결과·pending·관찰은 `.planning/gaps/2026-10-23-manual-gate-results.md`. **사람 승인이 아니므로 각 plan의 상태·체크박스는 바꾸지 않았다.** 요약: 07-15(블라인드 중복 제출·재검토→해제·선호작 공개 알림·URL 보존)·03-19(마지막 화 구독·게스트 저장 0·뷰어 설정 쿠키·충전 모달 단일 host)·18-12(자격 미충족 차단·확장 가지 확정·원본 수정 알림·삭제 보호·비공개 root/중간/연속 부모·연표 저장)·04-12/16-03(프리셋·작품 시스템 지시·서비스 모델 실호출 원장 일치·설정 문서 대화·모바일 탭 상태 유지·Jev 자동 분류 승인/취소)의 기능 항목 통과. **미실행:** 10-10·11-08 Task 2·11-12 Task 2(BYOK 실제 키 입력 필요), 03-20. **차단:** 05-07 — `NEXT_PUBLIC_TOSS_CLIENT_KEY`가 결제위젯용 `test_gck_`인데 코드는 결제창용 `payment()`를 써서 SDK가 `NOT_SUPPORTED_WIDGET_KEY`로 거부한다. API 개별 연동 키(`test_ck_`/`test_sk_`) 한 쌍으로 `.env.local`을 바꾼 뒤 서버 재시작이 필요하다(2026-10-23 시점 `.env.local`은 아직 위젯 키). 03-19의 충전 후 잔액 갱신도 이 결과에 걸린다.

**전체 vitest(2026-10-23, 일회용 DB, 게이트 3개 on):** 3,027개 중 12개 실패 — 이 중 4건(CRLF 정규식·`after()` mock·예약어 픽스처 이름·Toss 목 DONE 전환)은 테스트 코드만 고쳐 통과시켰다(미커밋). 남은 8건은 정리 스크립트(`scripts/lib/report-fixture-cleanup.mjs:44`)가 0023의 `locked_node_immutable`/`world_branch_confirmed_immutable`에 막히는 7건과 마이그레이션 번호 0022 중복(`0022_account_deletion_purge`·`0022_template_readonly_backfill`) 1건으로, 정리 방식·번호 결정 대기. 실패한 정리가 일회용 DB에 `테스트 작품`/`cleanup fixture` 신고를 남겼다.

**실행 시 주의(이번 세션 발견):** vitest `--mode disposable`만으로는 공유 `.env.local` 값이 섞일 수 있다 → 실DB suite는 프로세스 환경변수로 일회용 DB를 고정하고 ref를 먼저 확인한다. `.env*` 읽기는 `.claude/settings.json`의 deny 규칙으로 막혀 있고, 키 존재 확인은 `node scripts/check-env.mjs`만 쓴다.

**출시 게이트(법무):** ROADMAP "Launch Gate" 절·REQUIREMENTS LEGAL-01~04 — 변호사 자문·법령 원문 대조·AI기본법 고지·BYOK 국외 이전 고지. 공개 출시 전 조건 (Not started).

**세계수(Phase 18):** 설계 확정(2026-10-12) — 규칙 21개는 `.planning/design/WORLD-TREE.md`, 요구사항 WTREE-01~13(Phase 18에 01~08·10 배정, 09·11~13 보류). 18-01~11·13·14 코드 완료(2026-10-19), 18-12(실DB·브라우저) 대기(2026-10-23 기능 점검 통과분은 `gaps/2026-10-23-manual-gate-results.md`, 승인·성능·접근성·관리자 전체 보기 경로는 pending). 알려진 공백: `create_purchase_order`에 가지 초안 검사 없음, 로그아웃 상태 작가의 자기 조회는 조회수에 계속 집계.

**청사진 재판정(2026-10-12):** Phase 2·3·4·6·7·10·16 완료 취소(Reopened, 5·11은 기존 미완료). 완료 유지: 1·04.1·8·9·15. 근거·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`. 어느 phase에도 속하지 않는 청사진 영역(댓글·완독 데이터·독자 공간 화면 등)은 ROADMAP "미배정 청사진 영역"에 모았다.

**부족한 부분·다음 할 일 점검:** `.planning/gaps/2026-10-04-gap-analysis.md` (우선순위·공백·법무 게이트 정리)

병행 대기: Phase 15 15-09 Task 2 브라우저 UAT(활성화 차단), Phase 5 05-07(Toss 샌드박스 키 대기), Phase 6 브라우저 E2E. 미시작: Phase 12·13·14(MCP, discuss부터), Phase 17(CONTEXT만 있음, plan 전).

> **progress 카운터 기준 (2026-10-19 실측 정정):** `completed_phases`는 ROADMAP에서 `[x]`인 6개(1, 2, 04.1, 8, 9, 15; 2026-10-12 청사진 재판정으로 2,3,4,6,7,10,16 완료 취소 후 Phase 2는 2026-10-19 검증 통과로 복구), `completed_plans`는 SUMMARY.md가 있는 GSD plan 135/145다(`find .planning/phases -name '[0-9]*-[0-9]*-SUMMARY.md'`). Phase 6은 GSD 밖에서 구현돼 plan 카운트에 없고, Phase 16은 16-01·02가 GSD로 실행됐다. `[x]`는 "코드 완료"일 수 있고 검증 상태는 ROADMAP Progress 표 Status 열에 따로 적는다 (Phase 15는 활성화 차단, Phase 6·16은 live 검증 대기).

**v1.1 리서치 (완료 2026-09-16):** `.planning/research/` 5종 — FEATURES(기능 지형)·ARCHITECTURE(어댑터/BYOK 신뢰경계/MCP 배치)·STACK(호출 계층·암호화·MCP 구현체)·PITFALLS(키 유출·과금 경계·MCP 보안)·SUMMARY(합본). v1.0 리서치는 `.planning/research/v1.0/`로 아카이브됨.

**v1.1 페이즈 구조:**

| Phase | 목표 | Requirements |
|-------|------|--------------|
| 8 | 프로바이더 어댑터 기반 · 멱등 차감 수정 | PROV-01, COST-01 |
| 9 | OpenAI · Anthropic 어댑터 + 제공자별 단가 | PROV-02, PROV-03, PROV-04, PROV-07 |
| 10 | BYOK 키 등록 · 검증 · 관리 + 모델 피커 배지 | BYOK-01~04, PROV-05 |
| 11 | BYOK 호출 경로 · 사용 기록 · 실패 UX | BYOK-05~09, PROV-06, COST-02 |
| — | **하드 경계** (1단계 안정화 전 2단계 시작 금지) | — |
| 12 | MCP OAuth 기반 · 연결/해제 | MCP-01, MCP-08 |
| 13 | MCP 읽기 도구 + 집필 컨텍스트 번들 | MCP-02, MCP-03, MCP-04, MCP-09 |
| 14 | MCP 쓰기 도구 + 스튜디오 리뷰 큐 | MCP-05, MCP-06, MCP-07 |
| 15 | Jev 선계획 기반 AI 문서 생성 · 저장 위치 선택 | AIDOC-01~04 |
| 16 | 스튜디오 작업 흐름 확장 (GSD 밖 구현) | STUDIO-01~04 |
| 17 | 버그 수정 통합 (계획 전) | BUGFIX-01~05 |

**v1.0 잔여 (별도 트랙, v1.1 로드맵에 포함하지 않음):**

- Phase 5 Real Payment Integration — Complete (2026-12-13, 05-07 Toss 테스트 키 사용자 확인)
- Phase 6 작가 90:10 정산 — 구현 완료 (2026-10-01, 0017_author_settlement.sql; 2026-10-01 실DB 마이그레이션 적용·DB 테스트 통과(commerce 33 + payments 11), 브라우저 E2E·독립 세션 동시성은 미검증)
- Phase 7 Admin Moderation Surface — **완료(2026-09-17), 7/7**. 실제 DB·동시성·브라우저 UAT 통과. ⚠️ 미확인 2건(경고 확인 유지, 정지 사용자 화면) + 사소한 이슈(F-2 자기제재 문구, F-3 테스트 신고 잔여물)는 `.planning/todos/pending/2026-09-17-phase-07-deferred-browser-checks.md`에서 반드시 확인.
- Phase 4 라이브 GEMINI_API_KEY UAT — 미완. 2026-09-29 Phase 9 라이브 점검에서 `gemini-3.5-flash`가 429 RESOURCE_EXHAUSTED(키/쿼터 문제, 코드 무관) — 키·결제 상태 확인 필요

## Performance Metrics

집계는 각 phase의 `*-SUMMARY.md` frontmatter(duration·tasks·files)에 있다. 이전의 수동 누적 표는 갱신이 끊겨 실제와 어긋나 삭제했다 (2026-10-04).

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- Research phase: LLM vendor = Google Gemini (confirmed, feeds Phase 4)
- Research phase: PG = Toss Payments direct integration, no abstraction layer (confirmed, feeds Phase 5)
- Roadmap: Wallet/ledger proven with fake credits (Phase 1) before AI spend (Phase 4) or real payments (Phase 5) touch it — strongest cross-cutting signal from research, not to be re-ordered for convenience
- [Phase 01]: isAccountActive wired into app/account/page.tsx to satisfy D-08's 'soft-deleted accounts treated as inactive on next request' requirement; not yet wired into a global route gate since no general DAL/middleware layer exists in Phase 1
- [Phase 02]: Phase 02 Plan 01: works/kb_nodes/chapters schema + RLS + create_work/ensure_account_template_root/reorder_chapters functions live; lib/kb/templates.ts tested; dnd-kit + shadcn UI toolkit + indigo accent installed
- [Phase 02]: Phase 02 Plan 02: lib/works/actions.ts (createWork/listWorks/getWork) + /studio writer-role gate/작품 목록/새 작품 만들기 live; seedTemplateFiles retyped to real SupabaseClient (was ad-hoc duck type, caused TS2589)
- [Phase 02]: Plan 02-03: KB tree query + full node CRUD (createNode/renameNode/deleteNode/saveNodeContent) live in lib/kb/actions.ts; D-10 create-time template picker (listTemplateOptions) and defense-in-depth ownership/locked-folder guards proven at the Server-Action layer, independent of UI
- [Phase 02]: Plan 02-04: chapters ownership-scoped business logic (createChapter/saveChapterContent/publishChapter/unpublishChapter/reorderChapters/listChapters) live and tested; fixed 10/30/50/100 price tiers enforced at zod layer before DB CHECK; D-21/D-22 and reorder deferred-constraint behavior proven
- [Phase 02]: Plan 02-05: base-ui Tooltip/Select use render prop not asChild (this Next.js/base-ui version has no Radix asChild support); KB tree sidebar + create/rename/delete dialogs + D-10 template picker + D-12 single-textarea editor + D-14 pinned chapters nav link all wired end-to-end via Server Actions onto Plan 02-03's tested lib/kb/actions.ts
- [Phase 02]: Plan 02-06: chapter list/new-form/editor UI wired to lib/chapters/actions.ts (dnd-kit drag-reorder, shadcn Select price-tier dropdown, non-destructive unpublish confirm) — CONT-01/02/03 fully realized end-to-end, no new business logic or deviations
- [Phase 03]: Plan 03-01: reader schema migration (0003_reader.sql) live — works_public_read/chapters_public_read additive RLS fixes the reader-facing gap, chapters.view_count + increment_chapter_view SECURITY DEFINER RPC, and work_likes/reading_progress/reports/work_subscriptions/work_bookmarks tables with owner-scoped RLS; anonClient() test helper proves non-owner reads work
- [Phase 03]: Plan 03-02: lib/discovery/actions.ts listFeed + computeTrendingScores (batched work_likes .in() query, defensive normalize against non-finite inputs) and lib/chapters+works getPublicChapter/listPublicChapters/getPublicWork content-leak guards live; fixed a staged.totalViews/viewCount property mismatch from the plan's own reference code that silently zeroed the views component of trendingScore
- [Phase 03]: Plan 03-03: lib/reader/views.ts (incrementChapterView, D-09 anonymous-safe view-count RPC wrapper) and lib/reader/progress.ts (upsertReadingProgress/getReadingProgress/listRecentlyRead, D-14/D-15) live and tested; listRecentlyRead exposes chapterOrderIndex (0-based) for UI-SPEC's exact 'N화 읽는 중' copy contract
- [Phase 03]: Plan 03-04: likes/subscriptions/bookmarks share an identical select-then-insert-or-delete toggle keyed on (work_id, user_id); reports.ts exports REPORT_CATEGORIES as single source of truth matching the DB check constraint verbatim
- [Phase 03]: Plan 03-05: discovery feed home screen (app/page.tsx, FeedCard/FeedFilters/PromoBanner/RecentlyReadSection) live, sourced entirely from tested listFeed/listRecentlyRead; fixed base-ui Select onValueChange null-vs-undefined typing
- [Phase 03]: Plan 03-06: work detail page (3-tab 소개/작품설정/회차) live with 알림/선호작 header icons distinct from lower-page 좋아요/신고 controls; ReportDialog built as a shared component with onSubmit callback prop for Plan 03-07's viewer to reuse without duplication
- [Phase 03]: Plan 03-07: reading progress upsert gated behind if (!locked) in trackChapterOpenAction — a D-06 locked-chapter open never overwrites the reader's 이어보기 resume point; view_count still increments unconditionally per D-09
- [Phase 04]: Plan 04-01: lib/ai/cost.ts fixes wallet-token to Gemini-token exchange rate (Open Q1) and debits actual post-call usage not pre-call estimate (Open Q2); lib/ai/gemini.ts GeminiClient is fully mockable; server-only aliased to a no-op stub in vitest.config.ts to unblock unit tests
- [Phase 04]: Plan 04-02: lib/ai/mentions.ts (searchMentionNodes/quickAddMentionNode/getMentionedNodesContent) live and tested; reuses Phase 2's createNode for quick-add, never resolves inert [[ ]] wiki-link syntax in mentioned content per D-13; searchMentionsAction/quickAddMentionAction wired on the chapter editor route
- [Phase 04]: Plan 04-03: lib/ai/prompt.ts pure prompt-composition module live and tested (composeSystemInstruction/assembleUserContent) — D-14 baseline always included regardless of preset, D-15 4-style library with concise-hemingway default, D-08rev 3-level AI-지시 프리셋 with safe freeform fallback, D-10rev regeneration feedback folded additively; ready for Plan 04-04's generate/estimate actions to call
- [Phase 04]: Plan 04-04: lib/ai/generate.ts (generate/estimateCost) live and tested; wallet reads/writes route through createAdminClient() to fix the Wallet RLS Gap (0001_init.sql grants SELECT-only wallet policies, apply_wallet_delta not security definer) following app/account/actions.ts's precedent; D-13 cap-before-call/debit-after-call proven with a mocked GeminiClient
- [Phase 04]: Plan 04-05: AiPanel/GenerationPreview live — self-contained controlled AI panel wired to Plan 04-04's estimateCostAction/generateAction; genre Select onValueChange wrapped in null-coalescing callback (base-ui pattern) matching existing page.tsx convention
- [Phase 04]: Plan 04-06: MentionAutocomplete/QuickAddDialog live, page.tsx wires Textarea+AiPanel side-by-side (D-01) with cursor-position text insertion; found+fixed a page-breaking bug during live checkpoint verification — a client component importing KB_CATEGORIES (value, not type) from lib/kb/templates.ts pulled that module's node:fs/promises import into the browser bundle, panicking Turbopack on every chapter editor load; fixed by extracting KbCategory/KB_CATEGORIES into fs-free lib/kb/categories.ts. All 6 Phase 4 plans complete; live Gemini generation (cost estimate accuracy, real API round-trip, wallet debit against a real balance) still untested pending user-supplied GEMINI_API_KEY — do not treat EDIT-04/EDIT-05 as fully verified until that happens.

- [Phase 04.1]: Plan 04.1-01: schema migration (0004_kb_custom_folders.sql) live - kb_nodes.category widened to 회차/custom, Phase 2 lock regression fixed (all 7 structural folders locked), 회차 seeded+backfilled (D-06), chapters.folder_id added (D-05), guard trigger blocks KB files under 회차 (D-04), soft_delete_kb_node cascade-safe
- [Phase 04.1]: Plan 04.1-02: getWorkKbNodes/getAccountSharedNodes split + createFolder (server-derived category, root=custom/nested=inherited) live in lib/kb/actions.ts; fixed getKbTree-removal breakage in the live studio sidebar layout.tsx and document-crud.test.ts as blocking-issue deviations
- [Phase 04.1]: Plan 04.1-03: chapters.folder_id validated write path (assertChapterFolder, D-05) + groupChaptersByFolder pure UI-merge helper landed; /chapters/new accepts optional folderId. Executed in parallel with 04.1-02 in an isolated worktree that predated createFolder's merge, so its test used lib/kb/actions.ts's pre-existing createNode export instead — createFolder now exists on master post-merge and is unaffected.
- [Phase 04.1]: Plan 04.1-04: lib/ai/mentions.ts searchMentionNodes/getMentionedNodesContent made cross-scope-aware (work-scoped + account_template-scoped, two-query-then-merge, owner_id-scoped one-directional per D-10); MentionAutocomplete.tsx shows '계정 공유'/'사용자 폴더' trailing text per UI-SPEC Copywriting Contract, never the raw category sentinel; live-verified end-to-end against a real Gemini call — confirmed the mention picker is wired to the main manuscript Textarea (not the AiPanel chat input), and getMentionedNodesContent's fix correctly surfaces account-shared doc content in chat replies
- [Phase 04.1-kb]: Plan 04.1-05: two-section KB sidebar (작품 폴더/계정 공유 폴더) with folder-creation at both roots and every folder row; 회차 folded into the tree as a Link with chapter leaves via chaptersByFolderId; standalone ChaptersNavLink removed

- [Phase 06]: Implemented outside the GSD plan flow (commits 57e1c8e/fc8a4a5, report at docs/commerce-entitlements.md) — 0005_commerce.sql adds orders/order_items/entitlements + RLS + purchase RPC; lib/commerce/actions.ts, lib/access/actions.ts, lib/chapters/actions.ts, components/reader/viewer-shell.tsx wire purchase→immediate view; idempotency via orders(user_id, idempotency_key) UNIQUE. Built directly on the Phase 1 token wallet with NO real top-up path, inverting the roadmap's intended 5→6 order — real-currency charging was explicitly out of scope per its own report. No PLAN/SUMMARY/VERIFICATION artifacts exist for this phase.
- [Phase 07]: Plan 07-01: admin_users membership granted only via privileged SQL grant_admin/revoke_admin (not executable by service_role); apply_user_sanction is the single cache write path and requires a matching admin_actions row; cache = permanent dominates, else max timed expiry since last lift; warnings never touch cache
- [Phase 07]: 07-02: Stale = reviewed report not open or target version changed; late reports stay open
- [Phase 07]: 07-02: Operative actions need internal + public reason; resolve/dismiss note optional
- [Phase 07]: 07-02: lib/admin exports authorize before validating; actor always session-derived
- [Phase 07]: 07-04: blind precedence over free/entitled in SQL; entitlement reported separately; purchases raise content_blinded before debit
- [Phase 07]: Warning notices use session client + own-row RLS; AccountNotices loads after hydration so failures never block render/login
- [Phase 07]: purchaseChapterAction rechecks access state: blinded refused before order, owned retry returns ok without charge
- [Phase 02]: Plan 02-07: 기본 템플릿 5종 읽기 전용 — 0022(수정본 '{카테고리} 사본' 보존·원본 복원·잠금, private catalog/provenance)·0023(영역 owner+work btrim(name) 유일, 잠금 해제·위장 seed·예약 이름·영역 위장 차단 trigger guard); canonical seed는 CR 제거·BOM 유지. 실DB 적용·integration은 02-13 게이트

### Roadmap Evolution

- Phase 04.1 inserted after Phase 4: 사용자 정의 폴더 기능 (KB 커스텀 폴더 + 회차 폴더 트리) (URGENT)
- Phase 6 executed ahead of Phase 5 and outside GSD (2026-09-15 discovery) — roadmap order 5→6 no longer reflects build order; Phase 5 now layers real top-up onto an already-shipped unlock flow
- v1.1 milestone planned for multi-provider AI + BYOK (branch `codex/multi-provider-byok`, goals in `docs/ai-integration-roadmap.md`) — deliberately NOT folded into Phase 4, whose EDIT-01~05 success criteria are Gemini-single-provider
- 2026-09-16: v1.1 로드맵 추가 — Phase 8~14 (7개), v1.1 요구사항 27개 전수 매핑. v1.0 잔여 Phase 5/6/7은 별도 트랙으로 그대로 남아 있으며 v1.1 범위가 아니다
- 2026-09-22: Phase 4 BUG-01의 수정 범위가 Jev 평가·선계획, Gemini 템플릿 생성, 폴더/템플릿 선택 UI와 저장 권한 검증까지 확장되어 단일 버그 수정 단위를 초과함. v1.1 마지막 Phase 15로 승격하고 AIDOC-01~04를 배정함
- 로드맵 순서 고정 제약(편의로 재배열하지 않을 것): (1) 로컬 토큰 추정이 어댑터 시그니처의 선행 조건(원격 countTokens는 Gemini 전용), (2) 어댑터+Gemini 이관(P8) 이 OpenAI/Anthropic(P9)보다 먼저 회귀 증명돼야 함, (3) 멱등 차감(COST-01, P8)이 재시도/백오프 로직(P11)보다 먼저, (4) BYOK 키 검증과 모델 피커 배지는 같은 페이즈(P10), (5) MCP OAuth는 BYOK와 코드를 공유하지 않으므로 합치지 않음, (6) MCP 리뷰 큐 UI는 실제 스코프(축소 금지)
- 2026-11-01: Phase 20 추가 — 최종 모바일 실기기 확인 (Phase 17 UAT 이월: M8 파일 선택, M9 터치 이동, A4 실기기). 데스크탑 웹 완료 후 마지막에 진행
- 2026-11-11: Phase 21~23 추가 — 독자 공간 화면을 연재 목록(21) → 내서재(22) → 랭킹 목록(23) 순으로 배정. 헤더 서브 행이 `href: null`로 비활성인 원인이 화면 부재였기 때문이다. 요구사항 ID는 아직 없다(discuss에서 정한다). 검색·작가 페이지는 계속 미배정.
- 2026-11-13: Phase 26~37 추가 — 미배정 청사진 영역 전부 배정(사용자 결정: 공개 출시 범위 = 최소 플랫폼형 + 작가 허브). v1.1 확장: 26 완독 데이터 → 27 검색 → 28 작가 페이지 → 29 댓글 → 30 작가 대시보드 → 31 경제·정산 → 32 설정 허브. v1.2 후보: 33 대여·정주행, 34 구독·결제 내역, 35 관리자 확장, 36 Lore 위키·세계관 공개 설정, 37 에셋 스토어. 요구사항 46개 신규 정의(REQUIREMENTS). 근거 `.planning/gaps/2026-11-13-unassigned-areas-scope.md`. 코드 구현 없음(문서만).
- 2026-11-17: Phase 21(0056)·26(0053~0055) 구현을 master에 로컬 병합(729cf50·86e40fb)하고 일회용 DB에 적용했다(agy `gemini-4-argon-high`가 파일 편집, Claude가 테스트·검수 — Codex 사용량 한도로 구현만 agy 대체). 단위 3538/3538·tsc 통과, Phase 26 DB 테스트 3건은 픽스처·반올림 문제로 수정 중. 28·27·29 구현은 28(사용자의 세션 내 직접 승인 필요) → 27·29 순. 공유 DB 적용 없음.
- 2026-11-16: Phase 26 추가 — 설정 동기화 큐(원격 병합 시 번호가 겹쳐 2026-11-18 Phase 38로 변경) (문서 링크 그래프 · 회차 저장 시 변경 감지 · 연결 문서 수정 제안 인박스). AI 자동 수정이 아니라 Phase 14 리뷰 큐에 제안을 올리는 방식이며, 회차 요약 추출을 같은 호출로 묶는다. 출발점은 ROADMAP Phase 38 Notes, `/gsd:discuss-phase 38`부터.
- 2026-11-18: GSD manager가 Phase 28·29(execute)와 22·23(discuss)을 각자 worktree 세션으로 dispatch. Phase 22 discuss·UI-SPEC 사용자 검증 끝 → LIB-01~05 정의, 마이그레이션 0061 배정(0053~0060은 26~29 예약). 22 실행은 Phase 28 병합 뒤. 산출물 브랜치 `claude/phase22-my-shelf-161f84`(미병합). Phase 23 discuss 사용자 반영 승인 → RANK-01~04 정의, 마이그레이션 0062 배정, 순위·배지를 Phase 26 완독 데이터로 전환(ROADMAP 문구 변경). 산출물 브랜치 `claude/phase23-ranking-eed36d`(미병합). 이후 23 UI-SPEC checker 통과(`64e5a4b`). 사용자 지시로 discuss 세션은 UI-SPEC까지 끝나면 종료하며, 22·23 세션을 보관했다(브랜치는 유지, plan은 새 세션에서). 22·23 문서 브랜치는 사용자 지시로 master에 병합(`bcb4428`·`671b54e`).
- 2026-11-18 문서 동기화: 리서치·plan이 끝났는데 ROADMAP에 'Not planned/0 plans'로 남아 있던 Phase 21·26·27·28·29의 Plans 목록·Progress 표·REQUIREMENTS 추적 표·SSOT를 실제 PLAN/SUMMARY 기준으로 맞췄다. Phase 26 DB 테스트는 26/26 통과(7746349)로 정정. 마이그레이션 예약: 0053~0055(26)·0056(21)·0057(28)·0058(27)·0059·0060(29)·0061(22)·0062(23).
- 2026-11-18 Phase 28 보고(사용자 지시 '미검증으로 보고'): 4/4 plan 코드 완료, 단위 63/63·DB 16/16(일회용 DB `anzafn…`, 0057 일회용만)·익명 브라우저 UAT 통과, 로그인 상태 UAT 미검증. 브랜치 `claude/phase28-author-page-fdeb9c`는 사용자 지시로 master 병합(`19e4627`)·푸시, 공유 DB 0057 미적용(승인 후 파일 단위). DB 테스트는 원격 풀러 왕복 ~1초라 파일별로 따로 실행해야 안정적. 이 병합으로 Phase 22 실행·27-04·29-07의 선행 조건이 풀렸다.
- 2026-10-02: Phase 17 추가 — 버그 수정 통합 (Phase 16 UAT 갭 4건 + Phase 4·8·15 미해결 버그). 범위·분류는 `.planning/phases/17-bugfix-consolidation/17-CONTEXT.md`.

### Pending Todos

- ~~**[v1.1 Phase 8 병행 착수]** OpenAI Organization Verification(정부 신분증 기반) + Anthropic 빌링·rate-limit tier 신청을 Phase 8 킥오프와 동시에 시작한다 — v1.0 Phase 5의 PG 심사와 구조적으로 동일한 외부 큐라서 늦게 시작하면 Phase 9가 통째로 대기한다.~~ — DONE: Phase 9 라이브 키 점검 통과 (2026-09-29).
- ~~**[v1.1 Phase 10 계획 시점 결정]** BYOK 키 암호화 방식(Supabase Vault vs 앱 레벨 AES-256-GCM)을 페이즈 **계획 시점에** 확정한다 — 구현 중 미루면 데이터 마이그레이션이 된다. (PROJECT.md Key Decisions의 Pending 항목)~~ — DONE: Phase 10 완료 (`10-VAULT-PROBE.md` 참조). PROJECT.md Key Decisions의 Pending 표기가 남아 있으면 확인해 정리한다.
- **[v1.1 Phase 12 선행 스파이크]** 실제 Claude 커스텀 커넥터로 discovery → 등록 → 토큰 교환 왕복을 먼저 성공시켜 authorization server를 확정(Supabase Auth OAuth 2.1 Server vs WorkOS AuthKit). 실패하면 페이즈 내용 자체가 바뀜다. `/gsd:research-phase` 필수.
- **[v1.1 정리]** 워크트리의 `mcpres/`(수동 다운로드한 tarball + 추출 디렉터리)는 커밋 대상이 아니다 — 채택 시 npm registry에서 정식 설치하고 `mcpres/`는 삭제한다.
- ~~**[v1.1 Phase 15 계획 전]** BUG-01 문서의 해결 설계를 입력으로 `/gsd:discuss-phase 15`와 `/gsd:research-phase 15`를 수행한다. Jev 데이터 처리 정책과 평가 기준이 확정되기 전에는 실제 작품 본문을 프로덕션 Jev 호출에 보내지 않는다.~~ — DONE: Phase 15 코드 완료.
- **[Phase 15 활성화 절차 — 코드 수정 없음]** ① 실제 키로 `npm run eval:jev` → holdout 증거 기록(먼저 migrations 0010/0011을 실제 Supabase 프로젝트에 적용) ② golden-set hash·JEV_ACTIVATION_THRESHOLDS를 검토하고 ai_doc_activation_approvals에 policy_review 행 insert(service role SQL) ③ `AI_DOC_PLANNING_MODE=shadow`로 배포해 그림자 표본 축적 ④ 조건 충족 확인 후 `AI_DOC_PLANNING_MODE=active`. 조건이 하나라도 빠지면 resolver가 자동으로 shadow/off로 강등한다.
- **[Phase 15 / 0011 마이그레이션 적용됨 (2026-10-09)]** `0011_ai_doc_planning.sql`이 원격 DB에 한 번도 적용되지 않았던 것을 확인했다(활성화 근거·그림자 로그 4개 테이블과 `purge_ai_doc_plan_logs` 없음, 다른 마이그레이션은 모두 적용). 파일 앞의 UTF-8 BOM 때문에 `scripts/apply-migration.mjs`가 구문 오류로 실패했던 것으로 보이며, 스크립트가 BOM을 제거하도록 고쳐 적용했다. 이제 `getAiDocPlanningMode()`는 `active` 요청 시 `shadow`+`policy_approval_missing`으로 내려간다(이전엔 `activation_query_failed`로 `off`). 활성화에 아직 필요한 것: 정책 검토 승인 행, 실제 벤더 holdout 증거, 그림자 표본 200건·오류율·P95, `AI_DOC_PLANNING_MODE`.
- **[Phase 15 브라우저 UAT 승인 대기]** Plan 15-09 Task 2 시나리오 A1~A6·B7·B8을 2026-10-09에 브라우저로 수행했다(결과는 `15-VERIFICATION.md`, 이 과정에서 BUG-08을 찾아 수정 `fixed/15-07`). 승인(`approved`) 기록과, 미확인으로 남은 항목(QuickAdd 카테고리 빠른 전환, 재생성 일반 실패 배너·요청 몰림 문구, 서비스 키 재생성 시 토큰 차감)만 남아 있다.

- **[Phase 7, 열림]** 경고 확인 유지·정지 사용자 화면 브라우저 검수 2건 — `.planning/todos/pending/2026-09-17-phase-07-deferred-browser-checks.md` (F-2 문구·F-3 잔여물·병렬 DB·lint는 `fixed/07-04~07-07`로 해결됨).
- Supply GEMINI_API_KEY and re-verify live generation flow (cost estimate, generate, accept/regenerate, low-balance banner) before treating Phase 4's EDIT-04/EDIT-05 as fully verified end-to-end. (Phase 4 is marked Complete on the roadmap; this is the one outstanding human UAT item — see 04-VERIFICATION.md `human_verification`.)
- ~~**[Phase 06, v1.0 residual]** Implement the author 90/10 credit split with the 10% platform fee behind a single adjustable constant (ROADMAP Phase 6 success criterion 3, provisional per 06-CONTEXT.md D-10). Confirmed absent from lib/commerce/actions.ts and 0005_commerce.sql on 2026-09-15. Decision: keep in v1.0, handle alongside Phase 5 when the Toss keys arrive.~~ — DONE 2026-10-01 (56b0031), live-DB verification pending.
- **[Phase 06, v1.0 residual]** Complete runtime verification against ROADMAP criteria when the environment is available. 06-VERIFICATION.md now records a source audit with gaps_found; it does not claim a gsd-verifier agent run or SQL/RLS/E2E success. Keep the user's DB-test deferral in effect.

### Blockers/Concerns

- **[공유 DB 따라잡기 — 완료 (2026-11-05, 백업 없이 적용)]** 공유 DB(`ymudwg…`)에 0010·0022~0027·0029·0030·0032~0036·0040·0037~0039를 파일 단위로 사용자 승인 후 적용했다(Phase 13 세션이 사용자 터미널 실행을 이끌었고 이 세션은 읽기 전용 점검만 했다). 모든 파일 성공, 오류 0, 롤백 0. 최종 점검: 0001~0040 전부 n/n, public 테이블 40개·SECURITY DEFINER 함수 95개·함수 123개, RLS 꺼진 테이블 없음, `oauth_browser_only` 36개 테이블, `mcp_reject_oauth_caller` 가드가 들어간 SECURITY DEFINER 함수 28개, `soft_delete_kb_node`는 `write_access_denied`와 OAuth 가드 둘 다 있음. 0022 전후: kb_nodes 25,275→34,796(+9,521), 템플릿 파일 994→10,515, 잠금 템플릿 파일 135→10,165, 사본 14→86, 중복 이름 그룹 21→0, 삭제 0. 충전 단계 4개(100/1000·300/2850·550/5000·1000/9000)와 payment_orders 0행 확인. **남은 것:** 배포된 앱과의 RPC 호환·브라우저 스모크(독자 화면·세계수·충전 모달·관리자)는 앱 연결 후 필요, 공유 지문과 리허설 지문의 diff는 Phase 14가 일회용 DB를 쓰는 동안 보류, 롤백 근거였던 적용 전 함수 스냅샷은 점검 스크립트가 같은 파일명으로 덮어써 사라졌다(백업 없는 결정과 같은 이유로 수용), Claude 커넥터를 공유 환경에서 쓰려면 공개 HTTPS 배포·`MCP_PUBLIC_ORIGIN`·공유 Supabase OAuth 서버 설정이 별도로 필요하다. **공유 DB 스모크 (2026-11-05, 로컬 앱 `next dev` + `.env.local`):** 로그인 화면 정상, 사용자 본인이 구글·카카오로 로그인 성공. 로그인 후 홈 피드·스튜디오 작품 목록·작품 페이지·설정집 트리(기본 템플릿 5개 잠금, "사본 만들어 수정" 표시)·AI 커넥터 설정 화면(`/studio/settings/mcp-connections`)이 정상이고 새 콘솔 오류 없음. **결함 발견:** 비로그인(anon)으로 홈 `/`을 열면 `listFeed`가 `canceling statement due to statement timeout`으로 500. 로그인 상태(authenticated)에서는 같은 피드가 렌더된다. 공유 DB에서 anon 권한으로 같은 쿼리를 `EXPLAIN ANALYZE`(읽기 전용)하니 works 511개·chapters 625개가 보이고 1.44초, 공개 읽기 정책의 `world_work_public_meta_visible(work_id)`가 회차 행마다 평가돼 buffers 36,421. PostgREST 경로에서는 anon 제한시간(기본 3초)을 넘는 것으로 보인다. 작품 수에 비례해 느려지므로 공개 출시 규모에서도 재현될 수 있고, 마이그레이션 0033·0036이 공개 읽기 정책에 세계수 공개 여부 함수를 넣은 뒤 처음 드러났다(원인 phase: 18). 공유 DB 작품 대부분이 테스트 계정의 합성 데이터다. 버그 문서(bug-plan)로 기록해 정책 함수 평가 비용을 줄이는 방안을 검토한다. 아래는 적용 전 결정 기록이다. - **[(기록) 공유 DB 따라잡기 — 백업 없이 진행 결정 (2026-11-05)]** 공유 DB(`ymudwg…`)는 0001~0021·0028만 적용돼 master보다 뒤처져 있고(0010·0022~0027·0029·0030·0032~0036 + MCP 0037~0039 + 신규 0040), 적용 순서·리허설(빈 DB, 합성 데이터 작품 1,200개)은 끝났다(`.planning/gaps/2026-11-03-shared-db-catchup-plan.md`). 백업은 하지 않기로 했다: Supabase Free는 대시보드 백업이 없고 사용자가 Pro를 결제하지 않으며, 읽기 전용 분류 점검(2026-11-05)에서 사용자 2,864명 중 테스트 도메인 2,859명이고 나머지 5명(gmail·kakao 각 1, 이메일 없는 3)은 모두 사용자 본인의 확인용 테스트 계정이다. 결제 주문 0건(실제 돈 없음), 그 외 사용자 작품 3개·회차 6개·설정집 노드 62개·지갑 5개(합계 10,957 토큰, 가상)·BYOK 키 1개(본인 테스트). 즉 잃어도 다시 만들 수 있는 데이터다. 파일 단위 트랜잭션과 리허설 통과가 안전장치이고, 함수 정의 스냅샷(`shared-functions-snapshot.sql`)이 있다. **공개 출시 전에는 실제 사용자·결제가 생기므로 백업(Pro 또는 자체 내보내기)을 다시 결정한다.** 공유 DB의 `soft_delete_kb_node`는 0008의 소유자·쓰기 권한 확인이 없는 이전 정의였고 `0040_restore_soft_delete_kb_node_guard.sql`(0039 이전에 적용, 이미 보호가 있는 DB에서는 건너뜀)로 복구한다.
- **[v1.1 Phase 15] Code complete / Activation blocked.** Jev 추천의 Production active는 lib/ai/decision/activation.ts getAiDocPlanningMode()가 다음을 모두 확인할 때만 성립한다: (1) 데이터 처리 정책 검토 승인 행(ai_doc_activation_approvals — 검토 주체: 작가 본인, D-10) (2) pinned JEV_MODEL_VERSION (3) 같은 모델·golden-set hash·EVALUATOR_VERSION의 실제 벤더 holdout 평가 통과 증거(ai_doc_activation_evidence) (4) 최근 30일 그림자 표본 ≥ 200·오류율 ≤ 5%·P95 ≤ 800ms. 그 전에는 실제 작품 본문을 프로덕션 Jev 호출에 보내지 않는다(D-08). Jev 계정: live verified — 인증 `Authorization: Bearer <key>`, 요청 `{state, model, questions:{<id>:{type,instructions,criteria}}}`, 응답 `{model, answers:{<id>:{choice,probabilities,confidence}}}`, 고정 버전 태그 `jev-1.13.0`(semver, alias는 `jev-latest`/`jev-preview`). 갱신일: 2026-09-27. Phase 5 Toss 심사와 동일한 외부 대기열로 취급.
- **[v1.1] 벤더 온보딩 리드타임이 Phase 9의 잠재 차단요인이다.** OpenAI Organization Verification과 초기 rate-limit tier는 코드로 해결할 수 없는 외부 큐다. Phase 8 착수와 동시에 신청하고 여기서 상태를 추적한다.
- ~~**[v1.1] Phase 9 선행:** BUG-04(Gemini 사고 토큰 차감 누락)를 Phase 9 착수 전에 `/gsd:quick`으로 수정한다(09-CONTEXT D-13). Gemini 고성능 슬롯을 실제 Pro 모델로 바꾸려면 Google 프로젝트 결제 활성화가 필요하다(09-CONTEXT D-04, 외부 작업).~~ — RESOLVED: BUG-04 차감 누락은 `fixed/08-04`로 수정됨 (남은 출력 잘림 문제는 `phases/08-.../bugs/BUG-04` 보류). 고성능 슬롯용 Google 결제는 별개 외부 작업.
- ~~**[v1.1] 현존하는 정합성 버그:** `lib/ai/chat.ts`가 `p_reference_id`에 매 호출 새 `crypto.randomUUID()`를 넘겨 원장의 중복 방지 제약을 무력화하고 있다(COST-01, Phase 8). 재시도 로직을 먼저 넣으면 429 재시도가 이중 차감을 만든다.~~ — RESOLVED: COST-01 Phase 8에서 안정 reference_id로 수정됨.
- **[v1.1] BYOK 키는 응답 본문이 아니라 Error 객체의 request config(`Authorization` 헤더)를 통해 새난다.** 관찰성 목적의 `console.error(err)` 한 줄이면 끝이고 로그는 회수 불가능하다. 스크러밍 choke point를 어댑터 인터페이스와 **같이** 출하한다(Phase 8).
- **[v1.1] MCP 도구가 `createAdminClient()` 관행을 복사하면 confused deputy가 된다.** Server Action에서 옆았던 패턴이 bearer 토큰 호출에서는 교차 사용자 읽기/쓰기를 열어준다(Phase 13/14).
- **[v1.1] "연결 해제 후 즉시 차단"은 stateless JWT 검증으로 구조적으로 달성 불가능하다.** 매 호출 grant introspection을 Phase 12 설계에 처음부터 넣어야 하며 나중에 붙일 수 없다.
- **[v1.1 Phase 15] 마이그레이션 0010(kb_category_root_unique)/0011(ai_doc_planning)이 실제 Supabase 프로젝트에 적용됐는지 이 문서로는 확인되지 않는다(2026-09-27 시점엔 미적용). 적용 여부를 먼저 확인할 것.** 2026-09-27 `npm run eval:jev` 실제 벤더 실행에서 `ai_doc_activation_evidence` 테이블이 없어(`PGRST205`) `recorded: false`로 실패(exit 1, 의도된 동작). Phase 15 배포 전 두 마이그레이션을 적용해야 활성화 증거 기록과 폴더 유일성 제약이 실제로 걸린다. 같은 실행에서 확인된 실제 Jev 성능: taskAccuracy≈0.60~0.62, folderTemplateAccuracy≈0.53 — AIDOC-04 임계값(0.85/0.80) 미달로 활성화는 정상적으로 차단됨.

- **Toss Payments merchant keys are now the active blocker on Phase 5.** Confirmed 2026-09-15: no Toss client, widget, or webhook handler exists anywhere in the repo. Phase 5's CONTEXT/RESEARCH/UI-SPEC/VALIDATION are all complete and ready for /gsd:plan-phase — only the keys are missing. Pitfalls research flagged the merchant application + 사업자등록 (~2+ week external review) as the likely real critical path to launch.
- 선불전자지급수단 (prepaid payment instrument) regulatory classification not yet confirmed by a PG compliance team or lawyer — current no-cash-out, single-merchant design appears to qualify for exemption but this is unverified. Not blocking v1, but must be revisited before ever scoping cash-out or an asset store.
- Phase 4 (AI Gateway) and Phase 5 (Real Payment Integration) were flagged by research as needing a dedicated research-phase pass before detailed planning (Gemini rate-limit/pricing/context-window specifics; Toss webhook payload verification against live docs).
- (Resolved 2026-08-28) Kakao login was blocked by KOE205: Supabase's Kakao provider requests `account_email profile_image profile_nickname` as a fixed scope set, but only `account_email` was enabled as a consent item in Kakao Developers console. Fixed by enabling all three consent items. Any future Kakao/OAuth provider work should check ALL requested scopes against console config, not just the one business logic cares about.
- ~~SUPABASE_DB_URL unreachable (tenant/user not found) - Phase 7 DB suites verified only on local PGlite; real Supabase apply + rerun required before 07-07~~ — RESOLVED: Phase 7 DB 검증이 실제 DB로 통과 (07-07). 현재 환경 접속 가능 여부는 별도.

## Session Continuity

Last session: 2026-12-12
Stopped at: 원격 동기화·STATE 정리(Phase 28 병합 이후 상태 반영)
Next (2026-12-14: Phase 22·23·29·출시 전 수정 master 병합 — 공개 범위 남은 것 25·30~32·Phase 6 재개분; Phase 22 경계 버그 수정 대기; 2026-12-13 출시 로드맵 갱신 `.planning/gaps/2026-11-05-launch-roadmap.md`): **Stage 1 진행 중** — 세션 `phase22-library`(22 plan→실행)·`phase23-ranking`(23 plan→실행)·`phase29-comments`(29 실행, 다른 기기 미푸시 작업 없음을 사용자가 확인)·`prelaunch-fixes`(토큰 환산값 10→7·5.14 덮어쓰기). 법무 자문·Toss 가맹 심사는 사용자가 나중으로 미룸. 다음: 25 본인 확인(0051 보류 해제 전제)·30~32 작가 허브, 공유 DB 0056~0060, 배포 환경·운영 안정성, 사람 검증 일괄. 이전 Next(2026-10-04 정정): 열린 일은 `.planning/gaps/2026-10-04-gap-analysis.md` §0 우선순위를 따른다.

  - **v1.1:** Phase 11 코드 완료(11-01~07), 11-08 Task 2 브라우저 UAT 6건 대기(`11-VERIFICATION.md`). Phase 8 BUG-04(사고·본문 몫 분리) 정책은 2026-10-08 결정 완료(후보 4, Gemini만·BYOK 제외, `T` 기본값은 관측 후)라 실행을 막지 않는다. Phase 12는 research-phase 필수. Phase 17은 `/gsd:plan-phase 17`.
  - **v1.0 잔여:** Phase 5 05-03~07 (Toss 키 대기), Phase 6·7·15·16 브라우저 UAT.

Resume file: None

- **[v1.1 Phase 9] Complete (2026-09-29).** OpenAI(Responses API)·Anthropic(Messages API) 어댑터, 제공자별 단가표, 계정 기본 제공자·모델 설정(`/studio/settings/ai-providers`, `profiles.default_provider/default_model`)이 들어갔다. 라이브 호출(gpt-4o-mini, gpt-5.6-terra, claude-haiku-4-5, claude-sonnet-5 성공)과 브라우저 UAT 통과. 마이그레이션은 0010 충돌로 `0013_ai_provider_defaults.sql`이며 테스트 프로젝트에 적용됨. 실행은 Codex CLI `gpt-6-sol`(plan별 순차), 검증은 gsd-verifier(sonnet). 교훈: 모킹 테스트가 못 잡은 결함 3건(추론 모델 `temperature` 400, `profiles` 컬럼 단위 UPDATE grant 누락, 선택기 raw 값 표시)은 라이브/브라우저 검증에서만 드러났다 — `profiles`에 컬럼을 추가하는 마이그레이션은 0006의 컬럼 단위 grant도 함께 갱신해야 한다. UAT용 일회용 계정(`test-…@novelscript.test`)이 원장 FK 때문에 삭제되지 않고 남아 있다.
