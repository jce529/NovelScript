---
phase: 29-comments-and-comment-reports
plan: "06"
subsystem: admin-ui
tags: [comments, moderation, admin, ui, server-action]
requirements: [CMT-05]
requires:
  - "29-05 listCommentReportGroups / getCommentReportDetail / moderateCommentReports"
provides:
  - "QueueTabs 댓글 신고 탭, tab=comments URL 상태"
  - "/admin/comments/[reportId] 상세 (reportId = anchorReportId)"
  - "components/admin/comment-moderation-form.tsx, app/admin/comment-actions.ts"
key-files:
  created:
    - app/admin/comments/[reportId]/page.tsx
    - app/admin/comment-actions.ts
    - components/admin/comment-queue.tsx
    - components/admin/comment-moderation-form.tsx
    - lib/admin/comment-form.ts
    - tests/admin/comment-ui.test.ts
  modified:
    - lib/admin/queue-params.ts
    - app/admin/page.tsx
    - components/admin/report-queue.tsx
    - tests/admin/blueprint-ui.test.ts
decisions:
  - "순수 규칙(조치 선택→action 매핑, 영구=별도 action, 검증, 종료시각 추정, 실패 문구)은 lib/admin/comment-form.ts로 분리해 단위 테스트한다."
  - "idempotency key는 폼 마운트 시 생성, 실패 재시도에는 재사용, 입력을 고치거나 성공하면 새로 만든다(기존 moderation-form과 같은 방식)."
  - "revalidate: /admin(layout), /admin/comments/[reportId](page), /works/[workId]/chapters/[chapterId](page) — 동적 패턴이라 type 명시."
  - "admin-nav.tsx는 건드리지 않았다(master drift 지침)."
metrics:
  completed: 2026-12-14
---

# Phase 29 Plan 06: 관리자 댓글 신고 UI Summary

`/admin`의 QueueTabs에 `댓글 신고` 탭(작품·회차 신고 / 댓글 신고 / 작가 재검토 / 제재 이력)을 넣고, 큐·상세·조치 폼·서버 액션을 29-05 계약 위에 만들었다. 신고자 신원은 DTO에도 화면에도 없다.

## 실행한 task
| Task | 내용 | 커밋 |
| --- | --- | --- |
| 06-01 + 06-02 | 탭·큐·상세·조치 폼·서버 액션·테스트 | `526c7a5` |

(두 task는 파일이 겹치고 한 화면이라 한 커밋으로 묶었다. RED를 별도 커밋으로 남기지 않았다.)

## 구현 요점
- `lib/admin/queue-params.ts`: tab=comments, status·page 보존·왕복. 다른 탭은 그대로.
- `app/admin/page.tsx`: comments 분기만 추가. 로드 실패는 기존 `failLoad`(error.tsx 재시도).
- 큐: 상태 select(미처리 기본·처리 완료·기각·전체), 사유 배지·작성자 역할·신고 수·상태·본문 한 줄·`{닉네임} · {작품} {n}화 댓글`·시각, 25건 페이지. 본문은 React 텍스트 노드(테스트로 `<script>` 이스케이프 확인).
- 상세: 대상 댓글(답글이면 `원 댓글: “…”`), 사유별 건수, 작성자 이력·현재 제재, 이 댓글 조치 기록, 1024px 이상 2fr/1fr. `actionable=false`면 폼 대신 안내.
- 조치 폼: 숨김/경고/댓글 정지(1·7·30일·영구)/계정 정지(7·30일·영구)/기각. 영구는 `comment_permanent_suspend`/`account_permanent_suspend`로 변환. 글자수 표시, 기각은 메모 선택·공개 사유 미전송, 종료시각 UTC·로컬 추정 미리보기(추정 문구), 확인 대화상자, pending·in-flight 중복 제출 방지, stale 문구·새로고침 버튼, 실패 시 입력 유지, 성공 시 확정 `endsAt` 표시.

## 검증
- `node node_modules/vitest/vitest.mjs run tests/admin/comment-ui.test.ts tests/admin/queue-params.test.ts --project unit` → 2 files, 21 passed (comment-ui 파일 실행 확인).
- `node node_modules/vitest/vitest.mjs run tests/admin --project unit` → 17 files, 533 passed, 0 failed (admin-menu·blueprint-ui·comment-moderation·blinding 포함).
- `npx tsc --noEmit`: 이 plan 파일 오류 없음. 마지막 실행에서 `tests/reader/comment-panel.test.ts`(29-04가 작성 중, 컴포넌트 아직 없음) 오류 3건이 남아 있었다 — 이 plan 범위 밖.
- 브라우저 확인은 하지 않았다.

## 브라우저 미확인 항목
렌더된 레이아웃(1024px 2fr/1fr 분할, 375px 가로 스크롤 없음), 확인 대화상자 포커스 트랩·키보드 동작, 토스트, 실제 서버 액션 왕복(DB 필요), 다크 모드 대비, 실제 revalidate 후 뷰어 갱신.

## Deviations from Plan
- 테스트 파일은 `.test.ts`(공통 지침, createElement 사용).
- `tests/admin/blueprint-ui.test.ts`: 기존 "댓글 탭 없음" 단언이 이 plan의 목적과 정면으로 충돌해 4탭 기대값으로 갱신(공용 테스트 변경).
- `components/admin/report-queue.tsx`: `Pagination`을 export로 바꿔 댓글 큐가 재사용.
- `lib/admin/comment-form.ts` 추가(plan files_modified 밖): 순수 규칙 분리.
- 작성자 이력의 조치 기록은 `ActionHistoryList` 대신 전용 목록(그 타입이 actorId 등을 요구해서).
- 29-05 SUMMARY가 지적한 `blinding.test.ts` 실패는 이번 실행 시점에 이미 통과 상태였다.

## Known Stubs
없음.

## Threat Flags
없음. T-29-17(pending·in-flight 잠금 + 서버 멱등 키), T-29-18(UI·DTO에 신고자 필드 없음, 테스트 확인), T-29-19(reviewedReportIds·targetVersion 전달, stale 복구 UI).

## Self-Check: PASSED
- FOUND: 위 created 6개 파일, 커밋 `526c7a5`.
- STATE.md·ROADMAP.md·REQUIREMENTS.md·SSOT·graphify-out 미수정.

## 교차 검증 (2026-12-14, 오케스트레이터)
- 검증자: Codex `gpt-6.1-terra`(effort medium, 수정 금지; agy 폴백). 로그 `model: gpt-6.1-terra` 일치. **BLOCKER 0, WARNING 2 — 둘 다 수용.**
- W1 미처리 신고 501건 이상인 댓글은 처리 불가(DB·TS 모두 1~500) → Phase 7 `moderate_report_group`과 같은 상한. 신고는 사람당 1건이라 501명 이상이 한 댓글을 신고해야 발생. 남은 이슈로 기록(필요 시 배치 처리).
- W2 기간 정지 성공 후 새로고침하면 폼의 확정 종료 시각 안내가 사라짐 → 상세의 작성자 현재 상태(`author_current`)와 작성자 운영 알림으로 확정값 확인 가능. UAT에서 체감 확인.
