---
phase: 29-comments-and-comment-reports
plan: "08"
requirements: [CMT-05]
key-files:
  modified:
    - lib/moderation/user-actions.ts
    - lib/moderation/actions.ts
    - components/moderation/account-notices.tsx
    - tests/admin/user-flows.test.ts
  created:
    - tests/admin/comment-notices.test.ts
---

# Phase 29 Plan 08: 댓글 조치 작성자 알림 Summary

기존 `운영 알림`/`확인했습니다` 흐름에 댓글 숨김·댓글 정지(기간/영구) 알림을 더했다. 경고는 기존 user_sanctions + acknowledge_warning 그대로다.

## 구현
- `getAccountNotices`: `list_my_comment_notices()` RPC를 읽어 `commentNotices: CommentNotice[]`(id·kind·publicReason·endsAt·createdAt만, 오래된 순)를 반환. RPC 실패 시 빈 배열(경고를 가리지 않음).
- `acknowledgeCommentNotice` + `acknowledgeCommentNoticeAction`: `acknowledge_comment_notice(p_notice_id)` 호출, 세션 사용자만. `notice_not_found`→not_found, `authentication_required`→unauthenticated, 그 외 unavailable.
- `AccountNotices`: 댓글 알림 섹션(`CommentNoticeItem`) 추가. pending(`처리 중…`), 실패 시 오류 문구 + `다시 시도` 버튼, `aria-live="polite"`, 확인 후 섹션으로 포커스 복귀. `commentNoticeHeadline`으로 숨김/기간/영구 문구 구분.

## 검증
- `node node_modules/vitest/vitest.mjs run tests/admin/comment-notices.test.ts ... --project unit`: comment-notices 14개 포함 4파일 56개 통과.
- `tests/admin` unit 전체: 16파일 517개 통과.
- `npx tsc --noEmit`: 이 plan 파일 오류 없음. 남은 오류는 병렬 29-06의 `app/admin/comments/[reportId]/page.tsx`, `components/admin/comment-queue.tsx`(작업 중 파일).
- DB 테스트는 실행하지 않음(소유자 검사는 29-02 DB 테스트 담당). 실브라우저 hydration 클릭은 미검증.

## 편차
- 테스트는 `.test.ts`(createElement)로 작성(plan은 .tsx).
- `lib/moderation/actions.ts`(files_modified 밖)에 서버 액션 추가 — UI가 호출하려면 필수.
- `tests/admin/user-flows.test.ts`의 기존 `toEqual`에 `commentNotices: []` 추가(결과 형태 확장에 따른 기대값 갱신).
- 숨김 문구(`작성한 댓글이 운영 정책에 따라 숨겨졌어요.`)는 UI-SPEC에 원문이 없어 정지 문구와 같은 어조로 정했다.

## 계약
- `AccountNoticesResult.ok`에 `commentNotices` 추가(타입 `CommentNotice`, `CommentNoticeKind`).
- 정지 알림(`comment_*`)의 종료 시각은 알림 `ends_at` 기준. 제재 이력 타임라인 등은 Phase 35.

## 교차 검증 후속 수정 (fix)

Codex 교차 검증 WARNING 4건을 반영했다. (1) 댓글 알림을 확인해 목록이 줄면 남은 알림 버튼, 없으면 main으로 포커스를 옮긴다(section 소멸로 body에 떨어지던 문제). (2) 확인 완료 ID를 ref로 보관해 재조회 응답에서 제외하고, 조회 순번으로 오래된 응답을 버린다. (3) 댓글 RPC 실패를 `commentNoticesError: true`로 구분(정상이면 필드 없음)하고, 클라이언트는 다음 이동 때 다시 조회한다(추가 UI 없음). (4) endsAt이 지난 기간제 정지는 `{시각} 까지 댓글 작성이 제한됐었어요`로 표시한다. tests/admin(+topup wiring) 18파일 538개 통과. tsc 오류는 29-06/29-04 진행 중 파일(tests/reader/comment-panel.test.ts 등)뿐이다. user-flows 테스트 fake에 list_my_comment_notices 핸들러를 추가했다.

## Self-Check: PASSED
커밋 3ed2a71, 파일 5개 존재 확인.

## 교차 검증 기록 (오케스트레이터)
- 검증자: Codex `gpt-6.1-terra`(effort medium; agy 폴백), 로그 `model:` 일치, BLOCKER 0 · WARNING 4 → 위 후속 수정(`63deddf`)으로 모두 반영. 포커스 이동·오래된 응답 차단은 브라우저 UAT 확인 대상.
