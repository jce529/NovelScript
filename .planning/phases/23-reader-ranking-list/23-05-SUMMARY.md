---
phase: 23-reader-ranking-list
plan: "05"
subsystem: database
tags: [supabase, disposable-db, ranking, rls, mcp-boundary]
requires: [23-01, 23-02, 23-03, 23-04]
requirements-completed: [RANK-01, RANK-02, RANK-03, RANK-04]
completed: 2026-12-14
---

# 23-05 SUMMARY — 일회용 DB 적용·실DB 검증·교차 검토 반영

## 적용
- `node scripts/apply-pending-migrations.mjs --env-file <본 체크아웃>/.env.disposable --expect-ref anzafn --from 0062 --to 0062 --execute` — dry-run 후 적용 ✓(1463ms). 교차 검토 수정 뒤 같은 명령으로 재적용 ✓(1320ms, 멱등). 공유 DB(ymudwg)에는 아무것도 적용하지 않았다. 0051은 선행 조건으로 요구하지 않았다(U-03).
- 일회용 DB는 Phase 22(0061)·29(0059·0060)와 함께 쓰는 환경이라 public 테이블 53·함수 212.

## 실DB 검증 (일회용 DB, process env 고정, `.env*` 미열람)
- `tests/ranking/ranking-refresh.database.test.ts` (RANKING_DB_TEST=1): **9/9 통과, skip 0·todo 0** — KST 반열린 기간 창, 0054 패리티, 제외 규칙, 루키·완결 플래그, 멱등·보관 정리·부분 실패 롤백, 역할 거부.
  - 테스트 결함 1건 수정: `'-infinity'`를 timestamptz 파라미터로 넘기면 postgres.js가 Date로 직렬화하다 `Invalid time value` → text로 넘겨 SQL에서 캐스팅(`64fab9b`).
  - `MCP_DISPOSABLE_PROJECT_REF`가 `.env.disposable`에 없어 API URL 호스트에서 ref를 유도하는 실행 래퍼(scratchpad, 값 미출력)로 넘겼다.
- `tests/mcp/read-boundary.database.test.ts`: 27 통과 / 2 실패. 실패 2건은 카탈로그 집합 비교로, 차이는 모두 다른 phase 객체다 — Phase 29 `comments`·`comment_likes`·`comment_reports`·`comment_moderation_notices` 테이블과 댓글 RPC 10개, Phase 22 `set_reading_progress_hidden`. Phase 23 객체(테이블 2·`ranking_public_pen_names`)는 모두 분류돼 있다. 병합 순서에 따라 카탈로그를 합치면 해소된다.
- 정적·단위: `tests/ranking tests/reader tests/mcp/migration-oauth-boundary.test.ts` 467 통과(DB 파일 7개는 env 없이 수집 실패 — 기존과 같음), `npx tsc --noEmit` 0.
- 비로그인(anon) 실호출: 스냅샷 두 테이블 조회 가능, `ranking_public_pen_names` 실행 가능.
- `ranking_refresh_all(now())` 실행: 주간 창 2026-12-07~12-13 KST, 월간 2026-11-01~ KST 확인. 일회용 DB에 읽기 기록이 없어 세 스냅샷 모두 0건(정상).

## 교차 검토 (작성 Claude → 검토 GPT `gpt-6-sol`, agy는 headless 명령 권한 거부로 폴백)
- BLOCKER: 스냅샷 항목 공개 정책이 `using (true)`라 스냅샷 뒤 삭제·블라인드된 작품 지표가 직접 조회로 노출 → 정책에서 works PK 인라인 검사(삭제·가지 초안·블라인드 제외, 행당 함수 호출 없음).
- WARNING: `profiles` RLS가 본인 행만 열어 비로그인·다른 독자에게 작가 필명이 안 보임. 게다가 현재 DB에서 `works`↔`profiles` 관계가 여럿이라 `profiles(pen_name)` 임베드가 **모호성 오류**를 낸다(실DB 확인) → 0062에 `ranking_public_pen_names(uuid[])`(가드·최대 100명·0057과 같은 공개 기준) 추가, 조회를 두 단계로 교체, read-boundary 카탈로그에 `block`으로 등록.
- WARNING: 스냅샷이 없을 때 필터·서브 빈 상태가 먼저 나옴 → `emptyKind='snapshot-missing'` 우선(b3b192e).
- WARNING: 데스크톱에서 연독률 배지가 "75%"로만 읽힘 → 모든 폭에서 sr-only `연독률 N%`(b3b192e).

## 브라우저(에이전트 확인, 사람 확인은 23-06)
- 이 worktree 코드를 포트 3123 + 일회용 DB로 띄워 `/ranking` 데스크톱·375px, `sub=completed`(완결만 잠금·빈 상태), `sub=hall`(셸) 확인, 콘솔 오류 0. 카드 화면 확인용으로 이번 주 weekly 스냅샷에 공개 작품 30개 표시용 행을 넣었다(다음 `ranking_refresh_all` 실행 시 덮어씀).

## 남은 것
- Phase 21 연재 목록(`lib/discovery/work-list.ts`)도 같은 `profiles(pen_name)` 임베드를 쓴다 — 현재 DB에서 모호성 오류/필명 미노출 가능. Phase 21 버그로 별도 처리 필요(이 phase 범위 밖).
- read-boundary 카탈로그는 Phase 22·29 병합 때 합쳐야 한다.
- 공유 DB: 0052~0056 적용 후 0062, 이어 `23-USER-SETUP.md`의 pg_cron 설정(사용자).
