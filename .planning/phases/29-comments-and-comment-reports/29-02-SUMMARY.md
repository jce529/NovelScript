---
phase: 29-comments-and-comment-reports
plan: "02"
subsystem: database
tags: [comments, moderation, sanctions, security-definer, mcp-oauth-boundary, idempotency, concurrency]
requirements: [CMT-04, CMT-05]
requires:
  - "0059 comments / comment_write_blocker / comment_chapter_available"
  - "0006 user_sanctions, admin_actions, apply_user_sanction, guard_profile_sanction_cache, refresh_sanction_cache"
  - "0007 moderation_lock_actor"
  - "0008 user_can_write, 0052 user_is_verified, 0039 mcp_reject_oauth_caller"
provides:
  - "public.comment_reports / public.comment_moderation_notices"
  - "user_sanctions.kind comment_suspension / comment_permanent_suspension, profiles.comment_sanction_kind / comment_sanctioned_until"
  - "admin_actions.target_comment_id + action_type comment_hide / comment_report_dismiss / user_comment_suspend / user_comment_permanent_suspend"
  - "report_comment / get_my_comment_restriction / list_my_comment_notices / acknowledge_comment_notice (authenticated)"
  - "list_comment_report_groups / get_comment_report_detail / moderate_comment_reports (service_role)"
  - "user_can_comment(uuid) — comment_write_blocker가 'comment_suspended'를 낸다"
affects: [29-03, 29-04, 29-05, 29-06, 29-08, "Phase 35 제재 이력·조기 해제"]
key-files:
  created:
    - supabase/migrations/0060_comment_moderation.sql
    - tests/comments/moderation.database.test.ts
  modified:
    - tests/mcp/read-boundary.database.test.ts
decisions:
  - "댓글 신고는 reports를 확장하지 않고 별도 comment_reports로 둔다(D-09). Phase 7 reports·큐 RPC는 손대지 않았다."
  - "댓글 조치 감사 행은 admin_actions.target_comment_id만 채우고 target_work_id/target_chapter_id는 비운다 — 작품·회차 큐의 moderation_target_version과 작가 이력 쿼리에 섞이지 않는다(테스트로 확인)."
  - "경고·계정 정지는 기존 감사 타입(user_warn/user_suspend/user_permanent_suspend)을 target_comment_id와 함께 재사용한다. 댓글 정지만 새 타입 user_comment_suspend / user_comment_permanent_suspend."
  - "정지 종료 시각은 클라이언트가 보내지 않는다. p_duration_days(댓글 1|7|30, 계정 7|30)로 DB가 now()+기간을 계산해 결과 ends_at으로 돌려준다."
  - "댓글 정지 캐시는 영구 우선, 아니면 가장 늦은 종료 시각. 계정 'lift'는 댓글 정지에 영향이 없다(댓글 정지 해제는 Phase 35)."
  - "plan의 '0059 작성·수정 RPC create or replace' 대신 comment_write_blocker만 재정의했다(29-01 계약)."
metrics:
  duration: "약 50분"
  completed: 2026-12-13
---

# Phase 29 Plan 02: 댓글 신고·관리자 조치 DB Summary

확정 마이그레이션 번호 **0060** (`0060_comment_moderation.sql`). 댓글·답글 신고를 작품·회차 신고와 분리된 `comment_reports`에 쌓고(사유 4종 CHECK, 신고자당 1건), 댓글 정지(`comment_suspension`/`comment_permanent_suspension`)를 `user_sanctions`와 `profiles` 캐시에 더했다. 관리자 조치 7종(숨김·경고·댓글 정지 1/7/30일·영구·계정 정지 7/30일·영구·기각)은 service_role 전용 RPC 한 번으로 숨김·감사·제재·알림·신고 상태를 한 트랜잭션에서 바꾸고, 행 잠금·기대 버전·멱등 키로 재시도와 동시 처리를 막는다.

## 실행한 task

| Task | 내용 | 커밋 |
| ---- | ---- | ---- |
| RED (02-01 + 02-02) | 실DB 테스트 15개, 미적용 상태에서 실패 확인 | `526d457` |
| GREEN (02-01 + 02-02) | 0060 전체 + 테스트 순서·타임아웃 수정 | `61c8f56` |
| 경계 카탈로그 | read-boundary 테이블 51개·RPC 4개 'block' | `a01384f` |

29-01과 같은 이유로 두 task의 GREEN을 한 커밋으로 묶었다 — 같은 마이그레이션·테스트 파일을 공유하고, 02-02 조치 RPC가 아니면 02-01의 댓글 정지를 실제 경로(apply_user_sanction)로 만들 수 없다.

## 다음 plan이 쓸 계약

### 오류 형식
모두 `raise exception '<코드>'`(SQLSTATE P0001). OAuth bearer는 42501 `browser session required`, EXECUTE 없는 역할은 `permission denied for function`.

### 사용자 RPC (authenticated, SECURITY DEFINER, read-boundary 'block') — 29-03/29-04/29-08

| 시그니처 | 반환 | 오류 |
| --- | --- | --- |
| `report_comment(p_comment_id uuid, p_reason_category text)` | `{id, created_at}` | `auth_required`, `write_suspended`(계정 정지), `invalid_report_reason`, `comment_not_found`, `own_comment`, `comment_unavailable`(삭제·숨김 글), `chapter_unavailable`, `comments_closed`, `already_reported` |
| `get_my_comment_restriction()` | `{kind: 'none'\|'comment_suspension'\|'comment_permanent_suspension', ends_at: timestamptz\|null}` (만료는 DB now()) | `auth_required` |
| `list_my_comment_notices()` | 확인 안 한 본인 알림 배열(최신순) `[{id, kind: 'comment_hidden'\|'comment_suspension'\|'comment_permanent_suspension', public_reason, ends_at, created_at}]` | `authentication_required` |
| `acknowledge_comment_notice(p_notice_id uuid)` | `true` (이미 확인했어도 true, 멱등) | `authentication_required`, `notice_not_found`(남의 알림·없는 알림) |

- 신고 사유 값(DB CHECK, UI 라디오와 같은 문자열): `욕설·비하·혐오`, `스포일러`, `광고·도배`, `기타`. 상세 입력란은 없다. 작품·회차용 `REPORT_CATEGORIES`와 문자열이 다르다 — 대응은 욕설·비하·혐오 ≈ 혐오·유해 콘텐츠, 광고·도배 ≈ 스팸/광고, 기타 = 기타, **스포일러는 대응 없음**(표절로 저장하지 않는다). 29-03은 `COMMENT_REPORT_CATEGORIES`를 이 네 문자열로 export하면 된다.
- 신고는 본인 확인을 요구하지 않고 댓글 정지 중에도 된다. 계정 정지(`user_can_write` false)·닫힌 작품·열람 불가 회차는 거부.
- 알림·확인 RPC는 계정 정지 중에도 동작한다(acknowledge_warning과 같은 계정 제어 예외). 경고는 이 알림에 없고 기존 `user_sanctions`(kind 'warning') + `acknowledge_warning`을 그대로 쓴다(29-08). `user_sanctions_read_own`으로 본인이 comment_* 행도 읽을 수 있으므로, 기존 경고 조회처럼 `kind = 'warning'`으로 거르는 코드는 영향이 없다.
- 0059 RPC 변화: `create_comment`·`edit_comment`가 댓글 정지면 **`comment_suspended`**, `get_chapter_comments.viewer_blocker`도 `'comment_suspended'`. 판정 순서: `auth_required` → `write_suspended` → `comment_suspended` → `verification_required` → `comments_closed`. 좋아요·삭제·신고는 댓글 정지와 무관하다. UI 문구의 종료 일시는 `get_my_comment_restriction().ends_at`.

### 관리자 RPC (service_role 전용, 첫 인자 `p_actor_id`로 매 호출 관리자 자격 재확인 → `actor_not_admin`) — 29-05

**`list_comment_report_groups(p_actor_id uuid, p_status text, p_limit integer, p_offset integer)`** → `setof` 행
- `p_status`: `open` | `resolved` | `dismissed` | `all` (그 밖은 `invalid_status`). `p_limit` 1~101, `p_offset` ≥ 0 (아니면 `invalid_page`). 25건 페이지는 limit 26으로 다음 페이지 유무를 보면 된다.
- 댓글 하나가 한 묶음. 정렬: `oldest_reported_at` 오름차순, 동점 `comment_id`. 상태 필터면 그 상태의 신고만 센다, `all`은 전부.
- 열: `comment_id, work_id, chapter_id, work_title, chapter_title, chapter_order_index integer, is_reply boolean, comment_state ('visible'|'deleted'|'hidden'), body_excerpt (앞 120자), author_id, author_name (writer+pen_name이면 pen_name, 아니면 reader_nickname), author_role ('writer'|'reader'), report_count integer, categories text[], statuses text[], oldest_reported_at, anchor_report_id uuid, total_groups integer`.

**`get_comment_report_detail(p_actor_id uuid, p_anchor_report_id uuid)`** → `jsonb | null` (앵커 = 그 댓글의 아무 신고 ID, 없으면 null)
```
{ comment: {id, work_id, chapter_id, work_title, chapter_title, chapter_order_index, body, state, is_reply,
            created_at, edited_at, author_id, author_name, author_role},
  parent: null | {id, body, state, author_name, created_at},          -- 답글이면 원 댓글
  reason_counts: [{reason_category, count, open_count}],               -- 사유 오름차순
  report_count, open_report_count, first_reported_at,
  reviewed_report_ids: [uuid...],                                      -- 현재 open 신고, id 오름차순 → 조치에 그대로
  target_version: text,                                                -- 조치의 p_expected_version
  author_history: {warnings, comment_suspensions, account_suspensions},  -- user_sanctions 횟수(영구 포함)
  author_current: {account_kind: none|suspension|permanent_suspension, account_until,
                   comment_kind: none|comment_suspension|comment_permanent_suspension, comment_until},
  actions: [{id, action_type, command, reason, public_reason, ends_at, created_at}] }  -- 이 댓글의 조치, 최신순
```
신고자 ID·닉네임은 목록·상세 어디에도 없다(테스트가 JSON 전체에서 신고자 uuid와 `reporter` 문자열 부재를 확인). 관리자에게는 삭제·숨김 글의 원문 body도 보인다.

**`moderate_comment_reports(p_actor_id uuid, p_idempotency_key uuid, p_comment_id uuid, p_report_ids uuid[], p_expected_version text, p_action text, p_reason text, p_public_reason text, p_duration_days integer)`** → `jsonb`

| p_action | p_duration_days | 감사 action_type | 효과 |
| --- | --- | --- | --- |
| `hide` | null | `comment_hide` | `comments.admin_hidden=true, admin_hidden_at=now()` + 작성자 알림 `comment_hidden` |
| `warn` | null | `user_warn` | `apply_user_sanction(...,'warning')` (기존 경고 알림 경로) |
| `comment_suspend` | 1 \| 7 \| 30 | `user_comment_suspend` | `comment_suspension`, ends_at = now()+기간, 알림 |
| `comment_permanent_suspend` | null | `user_comment_permanent_suspend` | `comment_permanent_suspension`, 알림 |
| `account_suspend` | 7 \| 30 | `user_suspend` | 기존 `suspension` |
| `account_permanent_suspend` | null | `user_permanent_suspend` | 기존 `permanent_suspension` |
| `dismiss` | null | `comment_report_dismiss` | 신고만 `dismissed` |

- 반환: `{action_id, action_type, command, comment_id, report_ids (정렬), status: 'resolved'|'dismissed', ends_at: timestamptz|null}`. 같은 `(actor, key)`로 같은 명령을 다시 보내면 **같은 JSON**(ids 순서 무관), 다른 명령(조치·대상·ids·기간·사유 중 하나라도 다름)은 `idempotency_conflict`.
- 사유: 기각 외에는 내부 trim 1~2000·공개 trim 1~500 필수(`reason_required`, 초과 `reason_too_long`). 기각은 메모(내부 2000자 이내) 선택, 공개 사유는 무시하고 null로 저장.
- 오류 전체: `invalid_arguments`(key·comment null), `invalid_action`, `invalid_report_ids`(빈 배열·null 원소·중복·500 초과), `invalid_duration`, `reason_required`, `reason_too_long`, `actor_not_admin`, `idempotency_conflict`, `target_not_found`, `self_sanction_forbidden`(경고·정지 대상이 본인), `profile_not_found`, `report_target_mismatch`(다른 댓글의 신고 ID), `stale_target`(검토한 신고가 이미 처리됨·버전 변경·이미 숨김).
- 신고 상태: 조치는 `resolved`, 기각은 `dismissed`. `resolution_note` = 내부 사유/메모, `resolved_by` = actor. 검토 뒤 들어온 신고는 open으로 남는다.
- 경합: 다른 관리자 둘이 같은 신고를 동시에 처리하면 한쪽만 성공하고 다른 쪽은 `stale_target`(실제 동시 트랜잭션으로 확인).

### 스키마 요약
- `comment_reports(id, comment_id → comments, reporter_id → profiles, reason_category, status open|resolved|dismissed, resolution_note, resolved_by, resolved_at, created_at)`, unique `(comment_id, reporter_id)`. API 역할 권한 전부 회수 + `oauth_browser_only`.
- `comment_moderation_notices(id, user_id, kind, public_reason, ends_at, comment_id, admin_action_id, sanction_id, created_at, acknowledged_at)`. 내용 수정·삭제는 트리거가 `comment_moderation_notices_append_only`로 거부하고 `acknowledged_at` null→값 한 번만 허용. 권한·정책은 위와 같다.
- `profiles.comment_sanction_kind ('none'|'comment_suspension'|'comment_permanent_suspension')`, `comment_sanctioned_until` — 본인 SELECT만(기존 sanction_kind와 같은 노출), 쓰기는 apply 경로뿐(`sanction_cache_protected`).
- `admin_actions.target_comment_id → comments`, CHECK `admin_actions_comment_target_shape`(댓글 대상이면 작품·회차·재검토 대상 없음, 숨김·기각은 댓글 대상 필수).
- 내부 헬퍼(EXECUTE 없음, SECURITY INVOKER): `user_can_comment(uuid)`, `refresh_comment_sanction_cache(uuid)`, `comment_moderation_assert_admin(uuid)`, `comment_moderation_version(uuid)`, `comment_moderation_outcome(admin_actions)`, 트리거 `guard_comment_moderation_notices()`.

## 재정의 근거 (human-check 대상)
- `grep -n` 결과: `guard_profile_sanction_cache`·`apply_user_sanction`·`refresh_sanction_cache`는 0006이 유일한 정의다. 0007·0029는 호출만 하고, 0039는 service_role 전용/EXECUTE 없는 함수라 가드를 주입하지 않았으며, 0051·0052는 이 함수들을 재정의하지 않는다(0051·0052가 바꾼 것은 `user_is_verified`·`complete_chapter`·유료 회차 트리거).
- `guard_profile_sanction_cache` = 0006 본문 + 댓글 캐시 두 컬럼(같은 `app.sanction_cache_writer` 플래그).
- `apply_user_sanction` = 0006 본문 + 첫 문장 `perform public.mcp_reject_oauth_caller();` + 두 종류(감사 타입 대응·기간 정지 종료 시각 검사·댓글 캐시 재계산). 경고는 여전히 캐시를 건드리지 않고, 계정 정지·lift는 그대로 `refresh_sanction_cache`. 시그니처·EXECUTE(service_role만) 유지 — 테스트가 확인.
- `admin_actions_action_type_check`·`user_sanctions_kind_check`·`user_sanctions_check`는 일회용 DB에서 이름·정의를 조회한 뒤 같은 이름으로 기존 값을 모두 포함해 다시 만들었다.
- 미인증 가드 무회귀: 테스트가 `chapters_verified_paid_gate` 트리거 존재, `user_is_verified` EXECUTE 비노출, 미인증 계정 작성 `verification_required`를 확인한다. `user_can_write`(0008)·`user_is_verified`(0052)는 건드리지 않았다.

## 검증 (실제 명령·결과)
- RED: `node --env-file=../../../.env.disposable <scratchpad>/dbrun.mjs node node_modules/vitest/vitest.mjs run tests/comments/moderation.database.test.ts --project db` → beforeAll "0060 … is not applied" 실패(15 skipped as failed suite).
- 적용: `… dbrun.mjs node scripts/apply-migration.mjs 0060_comment_moderation.sql` → applied (일회용 DB `anzafn…`, 0059까지 적용된 상태). 재적용 없이 한 번에 적용됐다 — **일회용 DB에는 커밋된 0060이 적용돼 있다.**
- GREEN 첫 실행: 13 passed / 2 failed — 테스트 결함 둘(영구 댓글 정지 뒤에 같은 작성자로 새 댓글을 만들던 순서, 30초 기본 타임아웃). 테스트만 고쳤다.
- GREEN: 같은 명령 → **15 passed, 0 skipped, 0 failed** (195s).
- 정적 경계: `node node_modules/vitest/vitest.mjs run tests/mcp/migration-oauth-boundary.test.ts --project unit` → 5 passed.
- 마이그레이션 관련 unit 7파일(`tests/migrations/numbering.test.ts` 등) → 98 passed.
- 회귀(일회용 DB): `… vitest.mjs run tests/mcp/read-boundary.database.test.ts tests/comments/foundation.database.test.ts tests/admin/operations.database.test.ts tests/admin/concurrency.database.test.ts tests/admin/sanctions.database.test.ts tests/admin/foundation.database.test.ts --project db` → **6 files, 74 passed / 2 failed, 0 skipped**. admin 4개 파일은 전부 통과(이 파일들은 0006/0007 등을 격리 스키마에 다시 적용해 쓰므로 0060의 직접 영향은 없다 — 무회귀 확인 용도).
  - 실패 1: `comments/foundation` 정렬·커서 테스트가 30초 기본 타임아웃(6개 파일 병렬 실행 중 네트워크 지연). 단독 재실행에서 통과.
  - 실패 2: `read-boundary` RPC 분류 테스트가 **이 브랜치에 없는** `set_reading_progress_hidden(uuid,boolean)`을 발견 — 병렬 진행 중인 Phase 22(내서재) 0061이 같은 일회용 DB에 적용돼 있다(`git log --all -S`로 22-01/22-02 커밋 확인). DB의 노출 definer RPC 목록과 카탈로그를 diff하면 차이는 이 한 줄뿐이고 0060의 4개 RPC는 일치했다.
  - 재실행: 카탈로그에 그 한 줄을 **커밋하지 않는 임시 항목**으로 넣고 `… run tests/mcp/read-boundary.database.test.ts tests/comments/foundation.database.test.ts --project db --no-file-parallelism` → **2 files, 33 passed, 0 skipped**. 임시 항목은 지운 뒤 카탈로그를 커밋했다. Phase 22 브랜치와 병합할 때 그 항목은 Phase 22 쪽 카탈로그 변경이 넣는다.
- 타입: `npx tsc --noEmit` → 오류 없음.
- 공유 DB(`ymudwg…`)에는 아무것도 하지 않았다.

## Deviations from Plan

### 재정의 방식
**1. [계약 대체] 0059 작성·수정 RPC 대신 comment_write_blocker만 재정의**
- plan은 "0059 댓글 작성·수정 RPC를 CREATE OR REPLACE 하여 user_can_comment를 호출"하라고 했지만, 29-01이 권한 판정을 `comment_write_blocker(p_user, p_work_id)` 한 곳에 모았으므로 이 함수만 재정의해 `write_suspended` 다음에 `comment_suspended`(user_can_comment)를 넣었다. 작성·수정·뷰어 상태가 같은 판정을 따른다(테스트: 작성·답글·수정 거부, viewer_blocker).

### 설계 선택(plan 재량 범위)
- **종료 시각 계약:** 클라이언트 종료 시각 대신 `p_duration_days`를 받고 DB가 계산한다("종료 시각은 DB에서 검증"을 계산으로 강화). UI-SPEC의 "프리뷰와 전송값 일치"는 프리뷰를 now()+기간 추정으로 보여주고, 확정값은 결과 `ends_at`으로 받으면 된다(29-05/29-06 참고).
- **감사 대상 분리:** 댓글 조치 감사 행에 `target_work_id/target_chapter_id`를 넣지 않았다 — 넣으면 같은 회차의 작품·회차 신고 검토 버전(`moderation_target_version`)이 바뀌어 Phase 7 큐가 stale 오류를 낸다. 작품·회차 id는 `metadata.work_id/chapter_id`에 있다. 테스트가 댓글 숨김 전후 회차 버전이 같음을 확인.
- **관리자 읽기 RPC에 `p_actor_id`:** Phase 7 읽기 RPC는 actor를 받지 않지만 T-29-05에 따라 읽기도 DB에서 관리자 자격을 재확인한다.
- **알림 RPC 방식:** publication_notifications처럼 테이블 SELECT를 열지 않고 RPC(`list_my_comment_notices`)로만 읽게 했다(0059 댓글 테이블과 같은 잠금 방식).
- **스포일러 신고 문자열은 별도 CHECK:** `reports.reason_category`는 그대로다.

### Auto-fixed Issues
없음(테스트 결함 2건은 GREEN 첫 실행에서 테스트 쪽만 수정, 위 검증 참고).

### 공용 파일 변경
- `tests/mcp/read-boundary.database.test.ts`: `EXPECTED_PUBLIC_TABLES`에 `comment_moderation_notices`, `comment_reports`(49→51), 차단 테이블 수 45→47, `EXPOSED_DEFINER_RPCS`에 `acknowledge_comment_notice(uuid)`·`get_my_comment_restriction()`·`list_my_comment_notices()`·`report_comment(uuid,text)` 'block'. 다른 phase가 0060 뒤 마이그레이션을 더하면 이 카탈로그에 이어서 더해야 한다.
- `tests/mcp/migration-oauth-boundary.test.ts`: 변경 없음(새 definer 함수 9개 모두 첫 문장 가드, 'private' 예외 추가 없음).

## Known Stubs
없음.

## Threat Flags
없음 — 새 표면(사용자 RPC 4개, service_role RPC 3개, 테이블 2개)은 plan threat model T-29-04~07 안이며 read-boundary 카탈로그에 등록했다.

## 남은 이슈 / 후속 plan 참고
- **Phase 7 관리자 화면 영향(TS):** `user_sanctions.kind`에 comment_* 두 값, `admin_actions.action_type`에 네 값이 생겼다. `lib/admin/types.ts`의 `SANCTION_KINDS`·`AdminActionType`, `components/admin/sanction-history.tsx` 등 제재 이력 화면은 이 값을 모른다 — 댓글 정지만 받은 사용자가 `list_sanction_users`에 effective_kind 'none'으로 나오고 이력 행의 종류 라벨이 없을 수 있다. 29-05/29-06 또는 Phase 35에서 라벨을 더해야 한다.
- 댓글 정지 조기 해제·기간 변경(전용 lift 종류)은 Phase 35. 지금은 계정 `lift`/`adjust_user_sanction`이 댓글 정지를 바꾸지 않는다.
- `comment_reports`는 신고자 프로필 삭제(계정 삭제 purge, 0028) 경로를 고려하지 않았다 — FK가 profiles를 참조하므로 purge가 프로필 행을 지운다면 막힌다. 0028은 soft delete(`deleted_at`)라 현재는 문제 없음.
- 공유 DB 적용은 이 plan 범위 밖(수동 게이트).

## Self-Check: PASSED
- FOUND: supabase/migrations/0060_comment_moderation.sql, tests/comments/moderation.database.test.ts, tests/mcp/read-boundary.database.test.ts
- FOUND commits: 526d457, 61c8f56, a01384f (삭제된 추적 파일 없음)
- STATE.md·ROADMAP.md·REQUIREMENTS.md·SSOT·graphify-out은 공통 지침대로 건드리지 않았다.

## 교차 검증 (2026-12-14, 오케스트레이터)
- 검증자: Codex `gpt-6-sol`(effort medium, 수정 금지; agy는 headless 명령 권한 거부로 폴백). 로그 `model: gpt-6-sol` 일치. **BLOCKER 0, WARNING 1.**
- W1 `report_comment`가 잠금 없이 숨김 여부를 읽어, 관리자 숨김과 경합하면 숨겨진 댓글에 open 신고가 남을 수 있음 → 댓글 행을 `for share`로 읽도록 수정(관리자 조치는 `for update`, 잠금 순서 충돌 없음). 일회용 DB에 함수만 재적용 후 `moderation.database.test.ts` 15/15, 정적 경계 5/5.
