---
phase: 29-comments-and-comment-reports
plan: "05"
subsystem: admin
tags: [comments, moderation, admin, zod, service-role, dto-whitelist]
requirements: [CMT-05]
requires:
  - "29-02 list_comment_report_groups / get_comment_report_detail / moderate_comment_reports (0060)"
  - "lib/admin/auth.ts withAdminAction (Phase 7)"
provides:
  - "lib/admin/comment-types.ts — 댓글 운영 DTO·조치 상수·결과 타입"
  - "lib/admin/comment-queries.ts — listCommentReportGroups, getCommentReportDetail"
  - "lib/admin/comment-actions.ts — moderateCommentReports"
affects: [29-06, "Phase 35 제재 이력"]
key-files:
  created:
    - lib/admin/comment-types.ts
    - lib/admin/comment-queries.ts
    - lib/admin/comment-actions.ts
    - tests/admin/comment-moderation.test.ts
  modified:
    - lib/admin/types.ts
    - components/admin/report-queue.tsx
    - components/admin/sanction-history.tsx
decisions:
  - "읽기 RPC에도 세션 관리자 ID를 p_actor_id로 넘긴다(29-02 계약). withAdminAction 재확인 + DB 재확인 이중."
  - "조치 입력에 actor·종료시각 필드가 없다. 기간은 프리셋 일수만 보내고 결과 endsAt(DB 계산)을 쓴다. 입력에 actorId/endsAt를 넣어도 zod가 버린다."
  - "기각은 공개 사유를 항상 null로 보낸다(DB도 무시). 내부 메모는 선택."
  - "알 수 없는 comment_state는 'hidden'으로 정규화(정상 노출로 오인하지 않게)."
  - "상세의 actionable = reviewedReportIds.length > 0 — 이미 처리된 묶음(stale)을 UI가 구분한다."
  - "상세 actions 기록에서 command(jsonb)는 DTO에 넣지 않는다."
metrics:
  duration: "약 25분"
  completed: 2026-12-14
---

# Phase 29 Plan 05: 댓글 신고 관리자 서버 계약 Summary

29-02의 service_role RPC 세 개를 Phase 7과 같은 방식(`withAdminAction` → zod → RPC 한 번 → 필드별 DTO 매핑)으로 감쌌다. 신고자 신원은 DTO 어디에도 없고, 조치 명령은 세션 관리자 ID와 프리셋 기간만 보내며 종료 시각은 DB 결과를 쓴다. 기존 `moderateReportGroup`·작품/회차 큐 함수는 손대지 않았다.

## 실행한 task

| Task | 내용 | 커밋 |
| --- | --- | --- |
| 05-01 RED | 큐·상세 unit 테스트 | `8d7edb8` |
| 05-01 GREEN | comment-types, comment-queries | `3803414` |
| 05-02 RED | 조치 명령 unit 테스트 | `2aca024` |
| 05-02 GREEN | comment-actions | `fd93fa6` |
| 공용 타입 | SANCTION_KINDS·ADMIN_ACTION_TYPES 0060 값 + 라벨, 입력 인터페이스 명시 | `a8cc226` |
| 회귀 | 제재 이력이 comment_* 종류를 버리지 않음 | `5620660` |

## 29-06이 쓸 계약

모든 함수는 `import 'server-only'`(Server Action 래퍼에서 호출). 마지막 인자 `deps?: AdminAuthDeps`는 테스트용.

```ts
// lib/admin/comment-queries.ts
listCommentReportGroups(input?: { status?: 'open'|'resolved'|'dismissed'|'all' (string 허용); page?: number|string })
  : Promise<AdminResult<AdminPage<CommentReportGroupSummary>>>
getCommentReportDetail(anchorReportId: string): Promise<AdminResult<CommentReportDetail>>

// lib/admin/comment-actions.ts
moderateCommentReports(input: ModerateCommentReportsInput): Promise<AdminResult<CommentModerationResult>>
interface ModerateCommentReportsInput {
  idempotencyKey: string;            // UUID, 실패 시 그대로 유지해 재시도
  commentId: string;
  reportIds: string[];               // detail.reviewedReportIds 그대로
  targetVersion: string;             // detail.targetVersion 그대로
  action: 'hide'|'warn'|'comment_suspend'|'comment_permanent_suspend'|'account_suspend'|'account_permanent_suspend'|'dismiss';
  durationDays?: number|string|null; // comment_suspend 1|7|30, account_suspend 7|30, 그 외 없음
  reason?: string|null;              // 내부 사유 trim 1~2000 (기각: 선택 메모)
  publicReason?: string|null;        // 공개 사유 trim 1~500 (기각: 무시)
}
```

- 페이지: 25개(`ADMIN_PAGE_SIZE`), RPC는 limit 26으로 `hasNext` 판정, 빈 페이지 `totalCount 0`. 기본 `open`, 오래된 순(DB 정렬).
- `CommentReportGroupSummary`: commentId, workId, chapterId, workTitle, chapterTitle, chapterOrderIndex, isReply, commentState(visible|deleted|hidden), bodyExcerpt, authorId, authorName, authorRole(reader|writer), reportCount, categories, status(대표), statuses, oldestReportedAt, anchorReportId. 상세 링크는 `/admin/comments/[anchorReportId]`.
- `CommentReportDetail`: comment{…body, state, isReply, createdAt, editedAt, author*}, parent(답글이면 원 댓글, 아니면 null), reasonCounts[{reasonCategory,count,openCount}], reportCount, openReportCount, firstReportedAt, reviewedReportIds, targetVersion, **actionable**, authorHistory{warnings, commentSuspensions, accountSuspensions}, authorCurrent{accountKind, accountUntil, commentKind, commentUntil}, actions[{id, actionType, reason, publicReason, endsAt, createdAt}].
- `CommentModerationResult`: {actionId, actionType, commentId, reportIds, status: 'resolved'|'dismissed', endsAt(DB 계산, 없으면 null)}. 프리뷰는 now()+기간 추정, 확정 표시는 `endsAt`.
- 상수(`comment-types.ts`): `COMMENT_MODERATION_ACTIONS`, `COMMENT_SUSPENSION_DAYS`(1,7,30), `ACCOUNT_SUSPENSION_DAYS`(7,30), `COMMENT_REASON_MAX` 2000, `COMMENT_PUBLIC_REASON_MAX` 500. 영구 정지는 기간이 아니라 별도 action(`comment_permanent_suspend`/`account_permanent_suspend`)이다 — UI의 `영구` 프리셋 버튼을 이 action으로 바꿔 보낸다.

### 오류 코드 (`AdminResult.error`)

| 상황 | 코드 | fieldErrors |
| --- | --- | --- |
| 비관리자·비로그인(RPC 전 거절), DB `actor_not_admin`, `target_not_found`, `profile_not_found`, 상세 앵커 없음 | `not_found` | |
| 인증 백엔드 장애, DB 기타 오류, 예외, 결과 형식 이상 | `unavailable` | |
| 사유 누락만 있는 경우(zod) / DB `reason_required` | `reason_required` | `reason`·`publicReason`: `REASON_REQUIRED_MESSAGE`(`조치 사유를 입력해 주세요.`) |
| 기간 오류·형식 오류·길이 초과·DB `invalid_*`·`reason_too_long`·`report_target_mismatch` | `validation_failed` | `durationDays`: `invalid_duration`/`duration_not_allowed`, 길이 초과는 `reason_too_long` |
| DB `stale_target`(다른 관리자가 먼저 처리·버전 변경·이미 숨김) | `stale_target` | UI 문구 `다른 관리자가 이 항목을 변경했습니다. 새로고침 후 확인해 주세요.` |
| DB `idempotency_conflict`, 23505/40P01/40001 | `conflict` | |
| DB `self_sanction_forbidden` | `self_sanction_forbidden` | |

원시 DB 메시지는 서버 밖으로 나가지 않는다(테스트로 확인).

## 검증 (실제 명령·결과)
- RED 05-01: `node node_modules/vitest/vitest.mjs run tests/admin/comment-moderation.test.ts --project unit` → 모듈 없음으로 실패.
- GREEN 05-01: 같은 명령 → 21 passed.
- RED 05-02: `comment-actions` 모듈 없음으로 실패.
- GREEN 05-02: 84 passed. 회귀 테스트 추가 후 **85 passed, 0 skipped**.
- `node node_modules/vitest/vitest.mjs run tests/admin/comment-moderation.test.ts tests/admin/authorization.test.ts tests/admin/sanction-history.test.ts tests/admin/moderation.test.ts --project unit` → 4 files, **174 passed**.
- `node node_modules/vitest/vitest.mjs run tests/admin --project unit` → 15 files, 504 passed / **1 failed** — `tests/admin/blinding.test.ts` "writer getWork/listWorks APIs keep their original selects": `d106b23 feat(29-07)`이 작가 getWork select에 `comments_enabled`를 더해서 생긴 실패. 이 plan 변경과 무관(29-07 범위), 고치지 않았다.
- `npx tsc --noEmit` → 오류 없음.
- DB 테스트는 이 plan 범위가 아니다(mock unit만). RPC 실제 동작은 29-02의 `tests/comments/moderation.database.test.ts`가 검증.

## Deviations from Plan

### 공용 파일 변경 (오케스트레이터 지시, 29-02 남은 이슈)
- `lib/admin/types.ts`: `SANCTION_KINDS`에 `comment_suspension`, `comment_permanent_suspension`; `ADMIN_ACTION_TYPES`에 `comment_hide`, `comment_report_dismiss`, `user_comment_suspend`, `user_comment_permanent_suspend`. 이제 Phase 7 제재 이력(`getUserSanctionHistory`)이 댓글 정지 행을 버리지 않고, 작가 조치 이력(`mapActions`)도 이 감사 행을 버리지 않는다.
- `components/admin/sanction-history.tsx`: `SANCTION_KIND_LABELS`에 `댓글 정지`/`댓글 영구 정지`, 타임라인에서 `comment_suspension`도 종료 시각 표시.
- `components/admin/report-queue.tsx`: `ACTION_TYPE_LABELS`에 `댓글 숨김`/`댓글 신고 기각`/`댓글 정지`/`댓글 영구 정지`(Record 타입이라 tsc가 요구).

### 설계 보강
- `ModerateCommentReportsInput`을 `z.input` 대신 명시 인터페이스로 export(preprocess로 `durationDays`가 필수로 추론되던 문제 + 29-06이 읽기 쉬운 계약).
- 위조 actor/종료시각: zod `object`가 모르는 키를 버린다(Phase 7과 같은 strip 방식). 테스트가 RPC 인자에 위조 ID·종료시각이 없음을 확인.

## Known Stubs
없음.

## Threat Flags
없음 — T-29-14(withAdminAction + p_actor_id), T-29-15(DTO 화이트리스트, 테스트가 `reporter` 문자열·신고자 uuid 부재 확인), T-29-16(reviewedReportIds·expected_version·idempotency key 전달) 그대로.

## 남은 이슈
- `tests/admin/blinding.test.ts` 1건 실패는 29-07 커밋(`d106b23`) 탓 — 29-07 또는 총괄이 기대 select를 갱신해야 한다.
- `list_sanction_users`의 effective_kind는 계정 정지만 본다. 댓글 정지만 받은 사용자는 제재 이력 목록에 나오되(이력 행이 있으면) 현재 상태는 `현재 제재 없음`으로 보인다. 댓글 정지 현재 상태·조기 해제는 Phase 35.
- 제재 이력 화면의 기간 변경 폼(`adjust_user_sanction`)은 계정 정지에만 동작한다(댓글 정지에는 노출되지 않음 — `effectiveSanction`이 계정 기준).

## Self-Check: PASSED
- FOUND: lib/admin/comment-types.ts, lib/admin/comment-queries.ts, lib/admin/comment-actions.ts, tests/admin/comment-moderation.test.ts
- FOUND commits: 8d7edb8, 3803414, 2aca024, fd93fa6, a8cc226, 5620660
- STATE.md·ROADMAP.md·REQUIREMENTS.md·SSOT·graphify-out은 공통 지침대로 건드리지 않았다.

## 교차 검증 (2026-12-14, 오케스트레이터)
- 검증자: Codex `gpt-6-sol`(effort medium, 수정 금지; agy 폴백). 로그 `model: gpt-6-sol` 일치. **BLOCKER 0, WARNING 2.**
- W2 사유 길이를 JS `.length`(UTF-16)로 세어 이모지가 DB `char_length`보다 2배로 집계 → 코드 포인트(`Array.from`)로 세도록 수정, 테스트 추가.
- W1 trim 전 20,000자 원문 상한 → 과대 페이로드 차단용 안전 상한이라 수용.
