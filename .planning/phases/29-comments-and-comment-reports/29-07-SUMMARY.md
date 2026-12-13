---
phase: 29-comments-and-comment-reports
plan: "07"
subsystem: studio
tags: [comments, studio-settings, server-action]
requirements: [CMT-06]
requires:
  - "29-01 works.comments_enabled (authenticated UPDATE 컬럼 권한)"
  - "21-02 /studio/[workId]/settings + SETTINGS_SECTIONS"
key-files:
  created:
    - app/studio/[workId]/comment-settings-actions.ts
    - components/studio/work-comment-setting.tsx
    - tests/studio/work-comments.test.ts
  modified:
    - lib/works/actions.ts
    - app/studio/[workId]/settings/sections.tsx
    - app/studio/[workId]/settings/page.tsx
metrics:
  completed: 2026-12-13
---

# Phase 29 Plan 07: 작품별 댓글 허용 설정 Summary

작가가 `/studio/[workId]/settings`에서 작품의 댓글 허용을 켜고 끈다. 연재 상태 → 태그 → 댓글 허용 순서이고, 끄기는 확인 문구를 거친다.

## 실행한 task

| Task | 내용 | 커밋 |
| --- | --- | --- |
| 07-01 | `setWorkCommentsEnabled`(lib/works/actions.ts 파일 끝, Phase 28 `getPublicWorkAuthor` 뒤) + 서버 액션 `setWorkCommentsEnabledAction(workId, enabled)` | `d106b23` |
| 07-02 | `WorkCommentSetting` 컴포넌트, `SETTINGS_SECTIONS` 세 번째 항목 `work-comments`, page.tsx는 `commentsEnabled` 전달만 | `539d59b` |

## 계약
- 액션은 세션 `user.id`만 신뢰, `checkWriteAccess`(정지 거절) 후 `update({comments_enabled}).eq(id).eq(owner_id).is(deleted_at,null).select().maybeSingle()`. 매칭 행 없음 = `forbidden`. 결과 `{ok:true, commentsEnabled}`(DB 실제 값) 또는 `{ok:false, code, error}`(`unauthenticated|invalid_input|forbidden|update_failed|write_*`).
- 성공 시 revalidate: `/studio/{id}/settings`, `/studio/{id}`, `/works/{id}/chapters/[chapterId]`(page).
- `getWork` select에 `comments_enabled` 추가(최소 변경).
- 끄기 확인 문구는 UI-SPEC 지시대로 `독자가 이 작품에 댓글을 남길 수 없게 돼요. 기존 댓글은 읽기 전용으로 남아요`(UI-SPEC 본문의 "쓸 수" 표기와 달리 지시문 우선). 확인은 인라인 alertdialog 패널(저장소에 Switch·AlertDialog 컴포넌트가 없어 `aria-pressed` 버튼 사용).

## 검증
- `node node_modules/vitest/vitest.mjs run tests/studio --project unit` → 15 files, 124 passed (work-comments 13 + serial-status 13 포함).
- `npx tsc --noEmit` → 오류 없음.
- DB 테스트는 실행하지 않음(이 plan은 mock 단위 테스트만; 소유권 DB 정책은 29-01 테스트가 다룸).

## Deviations from Plan
- 이 환경에 `@testing-library`/jsdom이 없어 클릭 상호작용은 컨트롤러(`createWorkCommentController`) 단위 테스트 + 정적 렌더로 검증(기존 `SerialStatusField`와 같은 방식). 실제 브라우저 클릭 확인은 하지 않았다.
- `comment-settings-actions.ts`는 plan 지정대로 `app/studio/[workId]/`에 두었다(기존 settings/actions.ts 아님).
- 공용 파일 변경: `lib/works/actions.ts`(파일 끝 추가 + getWork select 1컬럼), `settings/sections.tsx`·`page.tsx`(최소).

## Known Stubs
없음. Threat Flags 없음.

## Self-Check: PASSED
- FOUND: 위 created 3개 파일, 커밋 d106b23, 539d59b.

## 오케스트레이터 후속 수정 (2026-12-13)
- `vitest.config.ts`는 `*.test.ts`만 수집해 `work-comments.test.tsx`가 실행되지 않았다(`No test files found`). `.test.ts`로 옮기고 JSX를 `createElement`로 바꿨다 → `--project unit` 13/13 통과.
- 끌 때 확인 문구를 UI-SPEC 원문 `독자가 이 작품에 댓글을 쓸 수 없게 돼요. 기존 댓글은 읽기 전용으로 남아요.`로 맞췄다(`e38950e`).

## 교차 검증(Codex) WARNING 3건 수정
- revalidate: 실제 workId와 `[chapterId]`를 섞던 경로를 Next 문서대로 동적 패턴 `revalidatePath('/works/[workId]/chapters/[chapterId]', 'page')`로 고치고 테스트가 정확한 인자(`['...', 'page']`)를 검사한다.
- 접근성: 확인 패널이 열리면 취소 버튼으로 포커스를 옮기고(`resolveConfirmFocus`), 닫히면 토글 버튼으로 되돌리며 Esc로 취소한다.
- 동기화: `controller.sync`와 effect로 새 `initialEnabled`(router refresh)를 반영하되 저장 중·확인 중에는 덮어쓰지 않고, workId가 바뀌면 `key`로 재마운트한다.
- 검증: `tests/studio/work-comments.test.ts --project unit` 16 passed, `npx tsc --noEmit` 오류 없음.
