---
phase: 27-reader-search
plan: "05"
subsystem: studio-settings
tags: [search, tags, server-action, studio]
requirements: [SEARCH-01]
requires: [21-02, 27-01, 27-02]
provides: [WorkTagsField, updateWorkTagsAction, replaceWorkTags]
key-files:
  created:
    - app/studio/[workId]/search-tag-actions.ts
    - components/studio/work-tags-field.tsx
    - tests/search/work-tags.test.ts
  modified:
    - app/studio/[workId]/settings/sections.tsx
    - app/studio/[workId]/settings/page.tsx
metrics:
  tests: "work-tags 11 passed / 0 skipped; serial-status 13 passed (regression)"
---

# Phase 27 Plan 05: Work tags field Summary

작가가 작품 설정 화면에서 태그를 최대 10개까지 편집하고 `replace_work_tags` RPC로 원자적 전체 교체 저장하는 `WorkTagsField`를 연재 상태 다음 섹션으로 등록했다.

## Commits
- 8ea3b53 test(27-05): failing tests (action + field logic)
- ea0443c feat(27-05): action, component, section registration

## Tests
- `tests/search/work-tags.test.ts`: collected 11, passed 11, skip 0 (mock only).
- `tests/studio/serial-status.test.ts`: 13 passed (설정 화면 회귀 없음).
- `tsc --noEmit`: 내 파일 신규 오류 없음.

## Decisions
- 액션 파일은 `'use server'`라 async 함수만 export; 검증 헬퍼는 비공개. UI 규칙(`addTagToList`, `isSameTagList`)은 컴포넌트에서 export해 테스트.
- 서버: 세션 사용자 + `checkWriteAccess` + `getWork` 소유권 재확인 후 RPC. 검증은 27-02 `normalizeTag` 재사용.
- 현재 태그는 page.tsx에서 `work_tags`를 `position` 순으로 읽음(실패 시 빈 배열).

## Deviations from Plan
- PLAN은 `settings/page.tsx`만 나열했으나 레지스트리는 `sections.tsx`에 있어 두 파일을 최소 수정(섹션 컨텍스트에 `tags` 추가, 섹션 한 항목 추가, 태그 로드). 기존 항목 순서·코드는 불변.

## Pending UAT (브라우저, 미수행)
- `/studio/[workId]/settings`에서 태그 추가(Enter/,/추가)·제거·저장, 초안/공개 안내 문구.
- 저장 실패 시 칩 유지, 포커스 링, aria-live 낭독, 오류 role="alert".
- 360px 가로 스크롤 없음, 모든 대상 44px.
- 섹션 순서: 연재 상태 → 태그. 일회용 DB의 `replace_work_tags` 실권한은 27-01 DB 테스트 범위.

## Known Stubs
None.

## Self-Check: PASSED
