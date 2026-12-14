---
phase: 29-comments-and-comment-reports
plan: "01"
subsystem: database
tags: [comments, rls, security-definer, mcp-oauth-boundary, rate-limit, nickname]
requirements: [CMT-01, CMT-02, CMT-03, CMT-06]
requires:
  - "0008 user_can_write(uuid)"
  - "0052 user_is_verified(uuid)"
  - "0039 mcp_reject_oauth_caller(), can_view(uuid,uuid)"
provides:
  - "public.comments / public.comment_likes"
  - "works.comments_enabled, profiles.reader_nickname"
  - "create_comment / edit_comment / delete_comment / toggle_comment_like / get_chapter_comments / get_comment_replies"
  - "comment_write_blocker(uuid, uuid) — 29-02 재정의 지점"
affects: [29-02, 29-03, 29-04, 29-07, 29-09, "Phase 33 RENT-05"]
key-files:
  created:
    - supabase/migrations/0059_comments_foundation.sql
    - tests/comments/foundation.database.test.ts
  modified:
    - tests/mcp/migration-oauth-boundary.test.ts
    - tests/mcp/read-boundary.database.test.ts
decisions:
  - "댓글 테이블은 API 역할(anon/authenticated/service_role) 권한을 모두 회수하고 definer RPC만 쓴다. 원본 body는 RPC 밖에서 읽히지 않는다."
  - "작성·수정 권한은 comment_write_blocker(p_user, p_work_id) 한 함수가 오류 코드 문자열로 답한다. 29-02는 이 함수만 create or replace 하면 작성·수정·뷰어 상태가 함께 바뀐다."
  - "페이지 커서는 id 기반(답글은 id, 최상위는 id + likes 정렬일 때 like_count). created_at은 DB가 커서 행에서 읽는다."
  - "handle_new_user는 트리거 전용으로 EXECUTE를 회수하고 정적 경계 테스트에 'private'로 분류했다(read-boundary 'keep'에서 제외)."
  - "reader_nickname은 컬럼 기본값 next_reader_nickname()(4자리, 30번 연속 충돌 시 자리수 증가) + handle_new_user의 unique_violation 재시도."
metrics:
  duration: "약 45분"
  completed: 2026-12-13
---

# Phase 29 Plan 01: 댓글 DB 기반 Summary

확정 마이그레이션 번호 **0059** (`0059_comments_foundation.sql`). 회차 댓글·1단 답글·좋아요를 RLS로 잠근 테이블과 SECURITY DEFINER RPC로 만들었고, 본인 확인·계정 정지·작품 닫힘·1분 5건(사용자 단위 advisory lock)·trim 1~800자를 DB가 판정한다. `works.comments_enabled`(기본 true)와 유일한 `profiles.reader_nickname`(백필 포함)을 추가했다.

## 실행한 task

| Task | 내용 | 커밋 |
| ---- | ---- | ---- |
| RED | 두 task의 실DB 테스트 13개 작성, 미적용 상태에서 실패 확인 | `8dd0198` |
| 01-01 + 01-02 GREEN | 0059 마이그레이션 전체(댓글·좋아요·조회 RPC, comments_enabled, reader_nickname, handle_new_user) | `272020c` |
| 경계 카탈로그 | 정적 OAuth 경계 예외 + read-boundary 카탈로그 갱신 | `aa04035` |

두 task가 같은 마이그레이션·테스트 파일을 공유하고 01-01 RPC가 01-02 컬럼(`comments_enabled`, `reader_nickname`)을 참조해서, GREEN을 한 커밋으로 묶었다(편차 3).

## 다음 plan이 쓸 계약

### 테이블
- `public.comments(id, work_id, chapter_id, author_id, parent_id, body, like_count, edited_at, deleted_at, admin_hidden boolean, admin_hidden_at, created_at)`
  - FK `(chapter_id, work_id) → chapters(id, work_id)`, `(parent_id, chapter_id) → comments(id, chapter_id)`, `author_id → profiles`.
  - CHECK `comments_body_shape`(앞뒤 공백 없는 1~800자), `comments_admin_hidden_shape`(`admin_hidden = (admin_hidden_at is not null)`).
  - **29-02 숨김 조치는 `admin_hidden = true, admin_hidden_at = now()`를 함께 세팅해야 한다.**
  - 권한: public/anon/authenticated/service_role 전부 회수, RLS on, 정책은 `oauth_browser_only`(restrictive)뿐. 테이블 소유자(definer)만 접근.
- `public.comment_likes(comment_id, user_id, created_at)`, PK `(comment_id, user_id)`. 권한은 위와 같다.
- `works.comments_enabled boolean not null default true` — authenticated에 `UPDATE (comments_enabled)` 컬럼 권한. 소유자 판정은 기존 `works_owner_all` + `works_write_access_update`(계정 정지) 정책.
- `profiles.reader_nickname text not null default public.next_reader_nickname()`, `unique (lower(reader_nickname))`, CHECK 1~30자. 브라우저 UPDATE 권한 없음(Phase 33이 RPC로 변경 경로를 만든다).

### 권한 판정 헬퍼 (29-02 재정의 지점)
```sql
public.comment_write_blocker(p_user uuid, p_work_id uuid) returns text  -- plpgsql stable, SECURITY INVOKER, search_path ''
-- null = 작성 가능. 순서: 'auth_required' → 'write_suspended'(user_can_write) → 'verification_required'(user_is_verified)
--        → 'comments_closed'(works.comments_enabled). EXECUTE: 아무 역할에도 없음(definer 본문에서만 호출).
```
- 이 함수를 부르는 곳: `create_comment`, `edit_comment`, `get_chapter_comments`(응답의 `viewer_blocker`). **29-02는 이 함수만 create or replace 해서 `'write_suspended'` 다음에 `'comment_suspended'`(user_can_comment)를 넣으면 작성·수정·뷰어 상태가 함께 바뀐다.** 작성·수정 RPC 본문은 다시 만들 필요가 없다(plan 29-02가 RPC 재정의를 요구하면 이 방식으로 대체했다고 적으면 된다).
- `create_comment`는 `comments_closed`를 회차 확인 뒤에 낸다(닫힌 작품의 존재하지 않는 회차는 `chapter_unavailable`).
- 기타 private 헬퍼(EXECUTE 없음, SECURITY INVOKER): `comment_chapter_available(uuid,uuid,uuid)`, `comment_normalize_body(text)`, `comment_public_item(public.comments, uuid)`. `next_reader_nickname()`는 service_role만 EXECUTE(컬럼 기본값용).

### RPC (모두 SECURITY DEFINER, 첫 문장 `perform public.mcp_reject_oauth_caller();`, read-boundary 'block')
| 시그니처 | EXECUTE | 반환 |
| --- | --- | --- |
| `create_comment(p_work_id uuid, p_chapter_id uuid, p_body text, p_parent_id uuid default null)` | authenticated | `{id, parent_id, chapter_id, created_at}` — 답글의 답글이면 `parent_id`가 최상위로 정규화됨 |
| `edit_comment(p_comment_id uuid, p_body text)` | authenticated | `{id, edited_at}` |
| `delete_comment(p_comment_id uuid)` | authenticated | `{id, deleted_at}` (이미 지웠으면 처음 시각 그대로, 멱등) |
| `toggle_comment_like(p_comment_id uuid)` | authenticated | `{liked, like_count}` |
| `get_chapter_comments(p_work_id uuid, p_chapter_id uuid, p_sort text default 'latest', p_limit integer default 20, p_cursor_id uuid default null, p_cursor_like_count integer default null)` | anon, authenticated | `{total, comments_enabled, viewer_blocker, items[], next_cursor: {id, created_at, like_count} \| null}` |
| `get_comment_replies(p_parent_id uuid, p_limit integer default 20, p_cursor_id uuid default null)` | anon, authenticated | `{items[], next_cursor: {id, created_at} \| null}` |

- `items[]`(최상위): `{id, parent_id, state: 'visible'|'deleted'|'hidden', body, author_name, author_role: 'writer'|'reader'|null, is_work_author, is_mine, like_count, liked, edited, created_at, reply_count, replies[] (첫 3개, 오래된 순)}`. 답글 항목은 `reply_count`/`replies`가 없다.
  - `deleted`/`hidden`이면 `body`, `author_name`, `author_role`, `like_count`가 null이고 `is_mine`/`liked`/`edited`가 false(D-06). `admin_hidden`이 삭제보다 우선.
  - `author_name`: `role = 'writer'`이고 `pen_name`이 있으면 pen_name + `author_role 'writer'`, 아니면 현재 `reader_nickname`(조회 시 조인 → 닉네임 변경이 이전 댓글에 반영, CMT-06).
  - `total`: 삭제·숨김을 뺀 회차의 댓글+답글 수. `viewer_blocker`: 호출자에 대한 `comment_write_blocker` 결과(익명이면 `auth_required`).
  - 정렬: `latest` = `created_at desc, id desc`, `likes` = `like_count desc, created_at desc, id desc`. `p_limit`은 1~50으로 자른다.
  - 커서: 다음 페이지는 직전 `next_cursor.id`(likes면 `next_cursor.like_count`도)를 넘긴다. **timestamp를 넘기지 않는다** — JS 클라이언트가 Date로 바꾸면 마이크로초가 잘려 경계 행이 중복되므로 DB가 커서 행의 created_at을 읽는다.
- 좋아요는 본인 확인을 요구하지 않는다(로그인 + user_can_write + 작품 허용 + 회차 열람 가능, 본인 글 허용).
- 삭제는 작성자 본인 + user_can_write만 요구(본인 확인·작품 닫힘과 무관).
- 회차 가용성: 같은 작품의 게시·미삭제·미블라인드 회차이고 `can_view(work, chapter)`이거나 호출자가 작품 소유자.

### 오류 코드 (`raise exception '<코드>'`, SQLSTATE P0001; OAuth는 42501 `browser session required`; 익명의 쓰기 RPC 호출은 `permission denied for function`)
`auth_required`, `write_suspended`, `verification_required`, `comments_closed`, `chapter_unavailable`, `parent_unavailable`(없는·다른 회차·삭제/숨김 부모), `invalid_comment_body`, `comment_rate_limited`, `comment_not_found`, `not_comment_author`, `comment_unavailable`(삭제·숨김 글의 수정·좋아요), `invalid_sort`, `invalid_cursor`, `reader_nickname_exhausted`(이론상).

### 스팸 제한
`create_comment`가 `pg_advisory_xact_lock(hashtextextended('comment_rate:' || uid, 0))`로 사용자 단위 직렬화한 뒤 `created_at > now() - 60s`인 본인 댓글(소프트 삭제 포함)을 센다. 5건 이상이면 `comment_rate_limited`.

## handle_new_user 재정의 근거 (human-check 대상)
- `grep -n handle_new_user supabase/migrations/*.sql`: 정의는 0001 하나뿐. 0003은 주석, 0039는 'keep(trigger only)' 분류로 가드를 주입하지 않았고, 0051·0052는 재정의하지 않는다.
- 0059 본문 = 0001 본문(`insert into profiles (id) ... on conflict (id) do nothing`, `insert into wallets ...`, `security definer set search_path = public`) + 프로필 insert를 unique_violation 최대 20회 재시도로 감쌌다. 닉네임은 컬럼 기본값이 채운다.
- `guard_profile_sanction_cache`, `apply_user_sanction`, `user_can_write`, `user_is_verified`는 재정의하지 않았다. 테스트가 `chapters_verified_paid_gate` 트리거와 `user_is_verified` EXECUTE 비노출이 그대로인지 확인한다.

## 검증 (실제 명령·결과)
- RED: `node --env-file=../../../.env.disposable <scratchpad>/dbrun.mjs node node_modules/vitest/vitest.mjs run tests/comments/foundation.database.test.ts --project db` → beforeAll에서 "0059 … is not applied" 실패(13 skipped as failed suite).
- 적용: `… dbrun.mjs node scripts/apply-migration.mjs 0059_comments_foundation.sql` → applied (일회용 DB `anzafn…`, 0058까지 적용된 상태). 개발 중 커서 수정 뒤 스크래치 revert SQL로 0059 객체를 지우고 커밋본을 다시 적용했다. **일회용 DB에는 현재 커밋된 0059가 적용돼 있다.**
- GREEN: 같은 명령 → **13 passed, 0 skipped, 0 failed** (115s).
- 정적 경계: `node node_modules/vitest/vitest.mjs run tests/mcp/migration-oauth-boundary.test.ts --project unit` → 5 passed.
- 회귀: `… vitest.mjs run tests/mcp/read-boundary.database.test.ts tests/admin/foundation.database.test.ts --project db` → **2 files, 29 passed, 0 skipped**.
- 타입: `npx tsc --noEmit` → 오류 없음.
- 공유 DB(`ymudwg…`)에는 아무것도 하지 않았다.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] 타임스탬프 커서가 JS 클라이언트에서 경계 행을 중복**
- **Found during:** GREEN 첫 실행(답글 페이지 테스트)
- **Issue:** postgres.js(그리고 Date를 거치는 모든 JS 코드)가 timestamptz 파라미터를 밀리초로 잘라, `(created_at, id) > cursor` 비교가 커서 행 자신을 다시 포함했다.
- **Fix:** 조회 RPC 시그니처에서 `p_cursor_created_at`을 빼고 id 기반 커서로 바꿨다. DB가 커서 행의 정확한 created_at을 읽고, 커서 행이 다른 회차·부모면 `invalid_cursor`.
- **Files modified:** 0059, foundation.database.test.ts
- **Commit:** `272020c`

**2. [Rule 3 - Blocking] handle_new_user 재정의가 정적 OAuth 경계 테스트에 걸림**
- **Issue:** 0039 이후 정의되는 모든 SECURITY DEFINER 함수는 가드 또는 분류가 필요하다. 트리거 함수에 `mcp_reject_oauth_caller()`를 넣으면 GoTrue 가입 경로에 불필요한 의존이 생긴다.
- **Fix:** brief 규칙대로 'private'(트리거 전용)로 분류하고 0059에서 EXECUTE를 public/anon/authenticated/service_role에서 회수(트리거 발화는 EXECUTE를 확인하지 않음 — 실 Auth 가입으로 프로필·지갑·닉네임 생성 확인). read-boundary의 `'handle_new_user()': 'keep'`을 제거했다.
- **Files modified:** tests/mcp/migration-oauth-boundary.test.ts, tests/mcp/read-boundary.database.test.ts (공용 파일 — 다른 phase가 0059 뒤 마이그레이션을 추가하면 이 카탈로그에 이어서 더해야 한다)
- **Commit:** `aa04035`

**3. [커밋 단위] 두 task의 GREEN을 한 커밋으로**
- 01-01 RPC가 01-02 컬럼을 참조하고 같은 파일을 공유해 마이그레이션을 반쪽으로 나눠 적용·검증할 수 없었다. RED 1커밋(두 task 테스트) → GREEN 1커밋 → 경계 카탈로그 1커밋.

### 설계 선택(plan 재량 범위)
- 테스트의 실DB 실행 방식: 실제 Auth 사용자(handle_new_user 경유) + 직접 Postgres 연결에서 `set local role authenticated/anon`과 PostgREST식 JWT claims. 6건 동시 작성은 별도 연결 6개의 실제 동시 트랜잭션이다.
- 삭제된 부모·숨김 부모에는 새 답글을 달 수 없다(`parent_unavailable`) — 자리표시에는 액션 줄이 없다(UI-SPEC).

## Known Stubs
없음.

## Threat Flags
없음 — 새 표면(댓글 RPC 6개, 테이블 2개)은 모두 plan threat model(T-29-01~03)과 D-17 경계 안에서 처리했고 read-boundary 카탈로그에 'block'으로 등록했다.

## 남은 이슈
- `like_count`는 비정규화 카운터다(좋아요순 정렬·커서용). 29-02 이후 관리자 경로가 comment_likes를 직접 지우면 카운터를 함께 맞춰야 한다.
- `reader_nickname`의 형식 규칙(길이 1~30 외)과 변경 경로는 Phase 33(RENT-05) 몫.
- 공유 DB 적용은 이 plan 범위 밖(수동 게이트).

## Self-Check: PASSED
- FOUND: supabase/migrations/0059_comments_foundation.sql, tests/comments/foundation.database.test.ts
- FOUND commits: 8dd0198, 272020c, aa04035

## 교차 검증 (2026-12-13, 오케스트레이터)
- 검증자: agy `gemini-4-neon-medium`(plan 모드)은 headless에서 명령 권한이 자동 거부돼 출력 없음 → 규칙대로 같은 티어 Codex `gpt-6-sol`(effort medium, 수정 금지)로 폴백. 로그 `model: gpt-6-sol` 일치. 결과 **BLOCKER 0, WARNING 2**.
- W1 `comments.author_id`·`comment_likes.user_id` FK에 삭제 동작 없음 → 계정 삭제는 `purge_account_data` + Auth soft delete(`lib/auth/account.ts`)라 profiles 행이 남아 막히지 않는다. 기존 append-only 테이블과 같은 설계라 유지. 하드 삭제(테스트 정리)는 댓글 행이 있으면 막힌다 — 테스트는 자기 픽스처를 먼저 지워야 한다.
- W2 좋아요순 커서는 페이지 사이에 좋아요 수가 바뀌면 중복·누락이 생길 수 있다 → 실시간 집계 정렬의 알려진 한계로 수용(최신순은 영향 없음). UI는 "더 보기" 시 id 중복을 걸러 표시한다(29-03/04에 전달).
