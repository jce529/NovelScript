---
phase: 22-reader-library-my-shelf
plan: "01"
subsystem: reader-db
tags: [migration, supabase, rls, mcp-oauth-boundary, reader-library]
requirements: [LIB-02, LIB-04]
requires: [0008 user_can_write, 0019 toggle RPCs, 0039 mcp_reject_oauth_caller, 0057, 0058]
provides:
  - work_subscriptions.notify (not null default true)
  - reading_progress.hidden_at (timestamptz, nullable)
  - toggle_work_subscriptions(uuid) -> boolean (notify flip, row kept)
  - set_reading_progress_hidden(uuid, boolean) -> boolean (row found)
  - reading_progress_unhide_on_progress trigger
affects: [22-02, 22-04, 22-05, 22-07]
key-files:
  created:
    - supabase/migrations/0061_reader_library.sql
    - tests/reader/library-migration.test.ts
    - tests/reader/library.database.test.ts
  modified:
    - tests/mcp/read-boundary.database.test.ts
    - tests/reader/toggle-concurrency-db.test.ts
decisions:
  - "숨김 해제는 BEFORE UPDATE 트리거로 DB가 보장한다: hidden_at을 직접 바꾸지 않고 chapter_id나 updated_at이 바뀌는 진도 저장(upsertReadingProgress·open_chapter_reading)은 hidden_at을 null로 만든다."
  - "set_reading_progress_hidden은 대상 행 존재 여부를 boolean으로 돌려준다(타인·없는 행은 false). 숨김 재호출은 기존 hidden_at을 유지한다."
  - "toggle_work_subscriptions는 0019와 같은 advisory lock 키를 쓰고 search_path=''로 고정, EXECUTE는 authenticated만."
metrics:
  completed: 2026-12-13
  tasks: 2
  commits: 2
---

# Phase 22 Plan 01: 0061 내서재 저장 계약 Summary

0061 한 파일로 작품 알림을 행 유지 notify 플래그로 바꾸고(D-02), 이어 읽기 숨김용 `hidden_at` + 소유자 전용 RPC + 진도 저장 시 자동 해제 트리거를 추가했다(D-06). 두 RPC 모두 `mcp_reject_oauth_caller` → 인증 → `user_can_write` 순서다.

## Tasks

| # | 내용 | 커밋 |
|---|------|------|
| 1 | 정적 SQL 계약 테스트 + 일회용 DB 테스트(RED) | f0fa90f |
| 2 | 0061 마이그레이션, read-boundary 카탈로그 등록 | 478b816 |

## 검증

- `tests/reader/library-migration.test.ts` + `tests/mcp/migration-oauth-boundary.test.ts`: 15/15 통과(0061 작성 전에는 10/10 실패 확인).
- 일회용 DB(ref 검사 통과 후) 0061 적용 완료. 공유 DB에는 적용하지 않음.
- `tests/reader/library.database.test.ts`: 12/12 통과(skip 0). 기존 행 notify=true(0061 재적용 롤백 검증), 동일 PK·created_at 유지, 동시 토글, 숨김/취소 시 진도·완독 보존, 다음 upsert 시 해제, 타인·익명·정지·OAuth 거부.
- `tests/reader/toggle-concurrency-db.test.ts`: 12/12 통과(아래 편차 수정 후).
- `tests/author/author-subscriptions.database.test.ts`(회귀 확인): 13/13 통과.
- `tests/mcp/read-boundary.database.test.ts`: 18/20. 실패 2건은 카탈로그 비교로, 일회용 DB에 동시에 적용된 Phase 29 댓글 객체(`comments`·`comment_likes` 테이블, `*_comment*` RPC 6개)와 `handle_new_user()` 노출 상태 차이 때문이다. 0061의 `set_reading_progress_hidden(uuid,boolean)`은 차이 목록에 없으며 OAuth 42501 검사도 통과했다.

## Deviations from Plan

**1. [Rule 1 - Bug] toggle-concurrency-db.test.ts 작품 구독 기대값**
- 발견: Task 2 후 일회용 DB 실행에서 "빈 상태에서 동시 토글 2번 → 행 0개" 1건 실패(행 유지 계약상 정상 동작).
- 수정: `work_subscriptions`는 `notify=true` 행만 켜짐으로 센다. 좋아요·선호작은 그대로.
- 파일: tests/reader/toggle-concurrency-db.test.ts (PLAN files 밖) / 커밋 478b816

**2. [Rule 2] 진도 저장 시 숨김 해제를 DB 트리거로 보장**
- PLAN behavior("다음 진도 upsert는 hidden_at=null")를 JS payload(22-02)에만 맡기면 `open_chapter_reading`의 SQL upsert 경로에서 숨김이 남는다. 0061에 invoker 트리거를 추가했다(SECURITY DEFINER 아님, EXECUTE 회수).

**3. 실행 환경**
- 워크트리에 `.env.disposable`이 없어 메인 체크아웃의 파일을 `--env-file`로 썼다(값은 읽지·출력하지 않음). 이 파일에는 `MCP_DISPOSABLE_PROJECT_REF`가 없고 `TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF`만 있어, library.database 테스트는 둘 중 하나를 ref로 받고 read-boundary는 실행 시 같은 값을 넘겼다.

## Open Issues

- read-boundary 카탈로그 2건: Phase 29(0059/0060) 병합 시 `EXPECTED_PUBLIC_TABLES`·`EXPOSED_DEFINER_RPCS`에 댓글 객체를 등록해야 하고, 일회용 DB의 `handle_new_user()` 노출 차이는 별도 확인이 필요하다(0061과 무관).
- 22-04가 `lib/reader/subscriptions.ts`를 notify 기준으로 바꿀 때까지 `getSubscriptionState`는 행 존재로 판정하므로, 꺼진 구독이 상세에서 켜짐으로 보인다(22-04 범위).

## Self-Check: PASSED
