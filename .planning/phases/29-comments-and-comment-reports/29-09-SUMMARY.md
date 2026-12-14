---
phase: 29-comments-and-comment-reports
plan: "09"
requirements: [CMT-01, CMT-02, CMT-03, CMT-04, CMT-05, CMT-06]
key-files:
  created:
    - tests/comments/phase29-integration.database.test.ts
    - tests/admin/server-client-boundary.test.ts
    - lib/admin/display-labels.ts
    - .planning/phases/29-comments-and-comment-reports/29-UAT.md
    - .planning/phases/29-comments-and-comment-reports/bugs/BUG-01-admin-comment-detail-client-import.md
  modified:
    - app/admin/comments/[reportId]/page.tsx
    - components/admin/comment-queue.tsx
    - components/admin/report-queue.tsx
---

# Phase 29 Plan 09: 종단 통합 · UAT Summary

Task 09-01(실DB 통합·회귀)과 09-02(브라우저 UAT)를 마쳤다. UAT에서 관리자 댓글 신고 상세가 렌더링되지 않는 결함(BUG-01)을 찾아 고쳤다. 브라우저 결과와 미검증 항목은 `29-UAT.md`에 있다.

## Task 09-02 요약
- 독자(데스크톱·375px), 관리자 큐·상세·숨김·확인 대화상자, 작성자 운영 알림, 숨김 자리표시, 작가 댓글 닫기, 다크 모드: 모두 통과
- BUG-01 `2b9e205`: 서버 페이지가 `'use client'` 모듈의 값을 가져오던 문제를 `lib/admin/display-labels.ts`로 분리했다. `tests/admin/server-client-boundary.test.ts`가 `app/` 전체를 검사한다.
- 수정 후 전체 unit **3974 passed**, tsc·eslint 0
- 추가 확인: 390px, 200% 확대, 브라우저 두 탭 stale, 댓글·계정 정지 화면 통과. 관찰 4건(O1~O4)은 29-UAT.md. 미검증: 실제 스크린리더, 영구 정지 화면
- 편차: plan은 `graphify update .`과 요구사항 연결 스크립트를 요구한다. 이 phase 세션 규칙에 따라 총괄 세션 몫으로 넘겼다.


## Task 09-01 결과 (실DB 통합·회귀)

확정 마이그레이션 번호 **0059·0060**. 일회용 DB(`anzafn…`)에서만 실행했고, 마이그레이션과 공유 DB는 건드리지 않았다.

### 커밋
- `7920e7f` test(29-09): Phase 29 댓글 종단 실DB 통합 테스트 — `tests/comments/phase29-integration.database.test.ts` (13 tests)

### 통합 테스트가 다루는 것 (순서대로 상태를 공유하는 한 흐름)
계정 8개(작가 A·B, 독자 3, 미인증 1, 관리자 2, 실제 Auth 가입 → handle_new_user 경유), 작품 2개(A: 무료·유료 회차, B: 무료 회차). 호출은 직접 Postgres 트랜잭션에서 `anon`/`authenticated`/`service_role` + PostgREST식 JWT claims.

1. **0059·0060 재정의 무회귀**: handle_new_user(트리거 1개, 프로필·지갑·닉네임 생성, EXECUTE 비노출), guard_profile_sanction_cache(기존 `sanction_kind`와 새 댓글 캐시 둘 다 직접 변경 거부), apply_user_sanction(service_role만 EXECUTE, definer, OAuth 가드, `audit_action_mismatch` 유지), admin_actions CHECK(기존 14종 + 새 4종, 기존 행 위반 0), user_sanctions kind CHECK(기존 4종 유지), `chapters_verified_paid_gate`(미인증 작가 유료 발행 `verification_required_for_paid`), `user_is_verified` EXECUTE 비노출, 미인증 댓글 `verification_required`·읽기 허용.
2. 작성→답글(작가 답글 `is_work_author`·필명 표시, 답글의 답글은 최상위로 정규화)→좋아요 토글(미인증 허용, anon 거부)→anon DTO에 사용자 uuid·`author_id` 없음, OAuth 거부.
3. 신고: 미인증 1회 가능·중복 `already_reported`·본인 `own_comment`·anon 거부, `reports`(Phase 7 큐) 행 수 불변, 기존 작품 신고 경로 동작(롤백 프로브).
4. 숨김: 원 댓글 `hidden`, body·작성자·좋아요 null, 답글 3개 보존, 페이지 JSON에 원문·공개 사유 없음, 숨김 부모 답글·좋아요·수정·신고 거부, 관리자 상세엔 원문·신고자 uuid 없음, resolved 묶음, 작성자 알림(공개 사유만)·남의 ack `notice_not_found`·멱등 ack.
5. 작성자 삭제: 자리표시 `deleted`, 답글 보존, 원문 비노출, 멱등 삭제.
6. 경고: `user_warn` + `acknowledge_warning`, 댓글 알림 없음, 작성 계속 가능.
7. **관리자 두 세션 경합**(같은 버전, 다른 키, 둘 다 댓글 정지 7일): 정확히 하나 성공·하나 `stale_target`, 승자 키 재시도는 같은 JSON(ids 순서 무관), 패자 키 재시도 `stale_target`, 감사 1행·제재 1행.
8. **댓글 정지(D-12)**: 작성·답글 `comment_suspended`(내 작품 포함), viewer_blocker, restriction ends_at = 조치 ends_at. 보존: 댓글 좋아요·댓글 신고, `get_write_access.can_write`, 집필(새 작품·새 회차·작품 수정·댓글 토글), 무료 읽기, 유료 구매→결제→읽기, 작품 신고(구매·집필·작품 신고는 롤백 트랜잭션). 알림 `comment_suspension` 확인.
9. **계정 정지**: 댓글 작성·수정·좋아요·신고 `write_suspended`, 읽기·알림 목록 유지. 기존 `lift`(0006 경로)로 해제 → 작성 가능, 계정 lift는 댓글 정지를 풀지 않음.
10. 기각: 댓글·작성자 그대로, 알림 없음, dismissed 묶음, 회차 `moderation_target_version` 불변, 댓글 감사 행에 work/chapter 대상 0건.
11. 닉네임·필명 변경(소유자 직접, Phase 33 경로 없음) 뒤 이전 댓글에 새 이름, 대소문자 무시 유일성.
12. 작품 닫기/재열기: 소유자만(비소유자 0행, anon permission denied), 닫힘 중 작성·답글·수정·좋아요·신고 `comments_closed`, 목록 조회 유지(`comments_enabled false`), 본인 삭제 허용, 다른 작품 영향 없음, 재열기 후 작성 가능.
13. 관리자 상세 작성자 이력이 흐름과 일치.

RED 단계: 기능(0059·0060)이 이미 적용돼 있어 처음부터 GREEN 대상이다. 첫 실행 1건 실패는 테스트 결함 — `on_auth_user_created` 트리거가 다른 테스트의 남은 격리 스키마(`admin_race_…test_users`)에도 있어 2개로 셌다 → `auth.users` + `public.handle_new_user()`로 좁혔다.

### 실행 결과
| 명령 | 결과 |
| --- | --- |
| `… dbrun.mjs node node_modules/vitest/vitest.mjs run tests/comments/phase29-integration.database.test.ts --project db` | **13 passed, 0 skipped** (137s) |
| 회귀 `… run tests/admin/operations.database.test.ts tests/admin/concurrency.database.test.ts tests/comments/foundation.database.test.ts tests/comments/moderation.database.test.ts tests/mcp/read-boundary.database.test.ts tests/comments/phase29-integration.database.test.ts --project db --no-file-parallelism` | 6 files, **82 passed / 2 failed, 0 skipped** — 실패 2건은 모두 read-boundary 카탈로그(아래) |
| read-boundary 재실행(커밋하지 않는 임시 항목) + `tests/reader/reports.test.ts` `--project db --no-file-parallelism` | 2 files, **27 passed, 0 skipped** (read-boundary 20 + reports 7) |
| 전체 unit `node node_modules/vitest/vitest.mjs run --project unit` | **233 files, 3972 passed** |
| `npx tsc --noEmit` | 오류 없음 |
| `npx eslint lib/reader lib/admin components/reader components/admin components/studio app/admin app/studio "app/works/[workId]/chapters/[chapterId]/comment-actions.ts" lib/works/actions.ts lib/moderation/user-actions.ts components/moderation/account-notices.tsx tests/comments/phase29-integration.database.test.ts` | 경고·오류 0 |

참고: `tests/reader/reports.test.ts`는 실DB를 쓰므로 vitest 설정상 unit이 아니라 **db 프로젝트**에 속한다(unit으로 돌리면 "No test files"). db 프로젝트로 실행했다.

### read-boundary 실패 원인 (Phase 29 결함 아님)
같은 일회용 DB에 병렬 phase 객체가 적용돼 있어 카탈로그와 차이가 났다. DB와 diff한 차이는 정확히 다음뿐이다.
- 테이블: `ranking_snapshot_entries`, `ranking_snapshot_runs` (Phase 23, 0062)
- definer RPC: `ranking_public_pen_names(uuid[])` (Phase 23, 0062), `set_reading_progress_hidden(uuid,boolean)` (Phase 22, 0061)

각 phase 브랜치 커밋(`4389e2e`, `81cb169`, `478b816`)과 같은 분류(테이블 2개 blocked → 차단 47→49, RPC 2개 'block')를 임시로 넣어 재실행하면 20/20 통과. 임시 변경은 `git checkout -- tests/mcp/read-boundary.database.test.ts`로 되돌렸고 커밋하지 않았다. 병합 시 Phase 22/23 쪽 카탈로그 변경이 이 항목을 넣는다(Phase 29의 0059/0060 항목은 일치).

### 발견한 결함 (09-01 범위)
없음. 0059·0060 마이그레이션은 바꾸지 않았다.

### 남은 픽스처 (일회용 DB)
`admin_actions`·`user_sanctions`·`comment_moderation_notices`·`warning_acknowledgements`는 append-only 트리거로 지울 수 없고, 이들이 참조하는 댓글·회차·작품·프로필도 남는다. 테스트는 좋아요·댓글 신고·참조 없는 댓글(답글 먼저)·빈 회차/작품을 지우고 Auth 사용자 삭제를 시도한다(참조가 남은 계정은 best-effort 실패). 구매·집필·작품 신고 프로브는 롤백 트랜잭션이라 행이 남지 않는다.
- 실행 1회당 남는 것: 작품 1(`통합 작품 A`)·회차 1(A 1화; 유료 회차·작품 B는 삭제), 댓글 5, admin_actions 7(조치 5 + lift 2), user_sanctions 5, comment_moderation_notices 2, warning_acknowledgements 1, admin_users 이력 2(부여·회수됨), 이 행들을 참조하는 테스트 계정 프로필.
- 이번 세션 실행 3회(첫 실패 1 + 단독 통과 1 + 회귀 1) 누계: `통합 작품 A` 3, 해당 댓글 15, 관련 감사 행 15(제목·사유 `통합…`로 식별 가능).

### 기타
- 작업 트리의 `.claude/launch.json` 수정은 이 작업과 무관(건드리지 않음, 커밋하지 않음).
- `graphify update`, STATE/ROADMAP/REQUIREMENTS/SSOT는 지침대로 건드리지 않았다.
