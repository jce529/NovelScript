---
phase: 23-reader-ranking-list
plan: "01"
subsystem: database
tags: [ranking, snapshot, postgres, rls, pg_cron, mcp-boundary]
requires:
  - "0052 user_is_verified, 0053 reading_completion_config, 0054 work_reading_metrics(정의·패리티), 0056 works.serial_status"
provides:
  - "public.ranking_config / ranking_compute_metrics / ranking_refresh_snapshot / ranking_refresh_all"
  - "public.ranking_snapshot_runs / ranking_snapshot_entries (공개 읽기 + oauth_browser_only)"
  - "23-USER-SETUP.md (공유 DB pg_cron 절차)"
affects: ["23-02 lib/discovery/ranking-list.ts (스냅샷 읽기)", "23-05 DB 게이트", "Phase 22/29 read-boundary 카탈로그 병합"]
tech-stack:
  added: []
  patterns: ["SQL 상수 원본 함수(ranking_config) — 0053 패턴", "set-based 기간 집계 + MATERIALIZED verified CTE", "롤백 트랜잭션 DB fixture"]
key-files:
  created:
    - supabase/migrations/0062_reader_ranking.sql
    - tests/ranking/ranking-migration.test.ts
    - tests/ranking/ranking-refresh.database.test.ts
    - .planning/phases/23-reader-ranking-list/23-USER-SETUP.md
  modified:
    - tests/mcp/read-boundary.database.test.ts
decisions:
  - "ranking_compute_metrics가 비율까지 반환(표본 미달·분모 0이면 null, 0054 DTO 규칙). refresh는 두 비율이 모두 not null인 작품만 저장(D-04/U-01)"
  - "all run은 period_start=epoch 한 행을 제자리 갱신, 계산 창은 [-infinity, 이번 주 월요일 00:00 KST)"
  - "generated_at은 now()(트랜잭션 시각), p_now는 기간·루키 판정에만 사용"
  - "루키는 첫 공개 회차 published_at > p_now - 90일(정확히 90일은 제외), 10화 이상 또는 5만 자 이상(포함)"
  - "statement_timeout은 함수에 두지 않음 — 23-05 일회용 DB 실측 후 결정"
requirements-completed: [RANK-02, RANK-03, RANK-04]
metrics:
  duration: "약 45분"
  completed: 2026-12-14
  tasks: 3
  files: 5
---

# Phase 23 Plan 01: 랭킹 스냅샷 SQL 계약 Summary

0062 한 파일에 `ranking_config()` 상수 원본, 0054 정의를 KST 반열림 기간 창으로 확장한 set-based `ranking_compute_metrics`, 월요일 경계 weekly/monthly/all 스냅샷을 멱등 교체·8/6 보관·advisory lock으로 만드는 `ranking_refresh_snapshot/all`(모두 INVOKER, EXECUTE 전부 회수), 공개 읽기 + `oauth_browser_only` 테이블 2개를 구현했다. pg_cron 등록은 23-USER-SETUP.md의 사용자 절차로 분리했다.

## 완료 Task

| # | Task | Commit | 파일 |
|---|------|--------|------|
| 1 | 기간 집계와 스냅샷 SQL 계약 | 149b9a2 | 0062_reader_ranking.sql, tests/ranking/ranking-migration.test.ts |
| 2 | 일회용 DB 회귀 케이스·MCP 카탈로그 | 4389e2e | tests/ranking/ranking-refresh.database.test.ts, tests/mcp/read-boundary.database.test.ts |
| 3 | 공유 DB 사용자 설정 절차 | ef94e77 | 23-USER-SETUP.md |

## 검증

- `node node_modules/vitest/vitest.mjs run tests/ranking/ranking-migration.test.ts tests/mcp/migration-oauth-boundary.test.ts` → 16/16 통과
- DB 스위트(`ranking-refresh.database.test.ts`, `read-boundary.database.test.ts`)는 게이트로 skip/todo 확인(9 + 20 skipped, 1 todo)
- EXPECTED_PUBLIC_TABLES 정적 확인 명령 통과, `npx tsc --noEmit` 새 파일 오류 없음
- 23-USER-SETUP.md에 `pg_cron`·`ranking_refresh_all`·`0 15 * * 0`·`cron.job`·`0052`·`0056`·`0062`·`opened_at` 모두 존재

**DB 미실행 — 23-05에서 검증.** 이 plan은 어떤 DB에도 접속하지 않았다. 0062 적용 성공, KST 경계, 0054 패리티, 표본·루키 경계, 멱등·보관·부분 실패 롤백, 42501, OAuth 0행은 23-05에서 일회용 DB에 0062 적용 후 `RANKING_DB_TEST=1`로 확인해야 한다. SQL 문법도 아직 실DB로 검증되지 않았다.

## DB 테스트 구성 (23-05 실행용)

- 가드: `RANKING_DB_TEST=1` opt-in → `SUPABASE_DB_URL` 없거나 `ymudwg` 포함이면 모듈 로드 시 throw → beforeAll `assertDisposableRef()`(`MCP_DISPOSABLE_PROJECT_REF` 필요) → 0054·0062 적용 여부 확인.
- 모든 fixture·refresh는 롤백되는 트랜잭션 안에서 실행(prune이 실제 run을 지우지 않도록). auth 사용자 9명만 afterAll에서 삭제.
- 고정 시각 `p_now = 2031-03-10 00:00 KST`(월요일).

## Deviations from Plan

### Auto-fixed / 조정

**1. [Rule 2 - 정확성] 부분 실패 전체 롤백을 DB 테스트에 추가**
- plan의 "세 종류 중 하나 실패 시 전체 롤백"을 증명하려고 롤백 트랜잭션 안에서 `period_kind='all'` insert 시 예외를 내는 임시 트리거를 만들고, savepoint 안의 `ranking_refresh_all` 실패 뒤 weekly/monthly run이 남지 않음을 확인한다.
- 커밋: 4389e2e

**2. [Rule 2] 테이블 보강 소품**
- `ranking_snapshot_runs`에 `check (period_end > period_start)`, `ranking_snapshot_entries(work_id)` 인덱스(works 삭제 cascade용)를 추가했다. RESEARCH §1 스키마에는 없던 항목이다.

**3. TDD 커밋 단위**
- Task 1·2는 `tdd="true"`지만 RED/GREEN을 따로 커밋하지 않았다. Task 1은 정적 테스트와 마이그레이션을 한 커밋(feat)으로, Task 2는 DB 게이트 테스트만 있어 실행 가능한 RED가 없어서 test 커밋 하나로 남겼다.

**4. read-boundary 수치 주석**
- 이 브랜치 기준 47→49(blocked 43→45)로 갱신하고, 주석에 Phase 29(0059/0060, +4) 병합 시 53이 된다고 적었다. Phase 22(0061)는 테이블 추가가 없다. Phase 29 브랜치도 같은 줄(주석·`toHaveLength`·테스트 이름)을 바꾸므로 병합 시 수동 충돌 해결이 필요하다(배열 항목 줄은 서로 다른 줄).

## Known Stubs

없음.

## Threat Flags

없음 — 새 표면(테이블 2개, 함수 4개)은 plan threat_model T-23-01~04 범위 안이다.

## Open Issues

- `statement_timeout`: 함수 단위 설정을 두지 않았다. 23-05에서 일회용 DB 실행 시간 실측 후 필요하면 후속 마이그레이션.
- `reach_reference = 50`은 베타 가정(RESEARCH Open Question 2), 실제 분포 재보정은 출시 후.
- 공유 DB 적용 순서·pg_cron 등록은 사용자 작업(23-USER-SETUP.md).

## Self-Check: PASSED

- FOUND: supabase/migrations/0062_reader_ranking.sql, tests/ranking/ranking-migration.test.ts, tests/ranking/ranking-refresh.database.test.ts, tests/mcp/read-boundary.database.test.ts, .planning/phases/23-reader-ranking-list/23-USER-SETUP.md
- FOUND commits: 149b9a2, 4389e2e, ef94e77
