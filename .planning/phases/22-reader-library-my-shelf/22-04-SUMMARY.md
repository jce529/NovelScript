---
phase: 22-reader-library-my-shelf
plan: "04"
subsystem: reader-library
tags: [subscriptions, notify, author-subscriptions]
requirements: [LIB-04]
requires: [22-01 (0061), Phase 28 listMyAuthorSubscriptions/toggleAuthorSubscription]
provides:
  - lib/reader/subscriptions.ts (toggleSubscription -> toggle_work_subscriptions RPC, getSubscriptionState = notify)
  - lib/reader/library-subscriptions.ts (listLibrarySubscriptions, formatSubscribedDate, listAuthorProfileVisibility)
key-files:
  created: [lib/reader/library-subscriptions.ts, tests/reader/library-subscriptions.test.ts, tests/reader/subscriptions-notify.test.ts]
  modified: [lib/reader/subscriptions.ts, tests/reader/subscriptions.test.ts]
decisions:
  - "app/works/[workId]/actions.ts는 수정하지 않았다: toggleSubscriptionAction의 반환 필드 subscribed가 그대로 notify 값이 된다."
  - "작가 섹션 조회가 실패하면 작품 섹션은 유지하고 authors=null, authorsError로 돌려준다. 작품 조회 실패는 throw(favorites와 동일)."
  - "작가 알림 토글 UI는 Phase 28 toggleAuthorSubscription(supabase, authorId)을 그대로 소비한다(22-05/06 범위)."
metrics:
  completed: 2026-12-13
  tasks: 2
  commits: 1 (f981b10)
---

# Phase 22 Plan 04: 알림 구독 조회·토글 Summary

작품 알림 토글이 행 삭제 대신 0061 RPC로 notify만 반전하고, 상태 조회도 notify 기준으로 바뀌었다. 내서재용 `listLibrarySubscriptions`가 작품·작가 두 섹션을 꺼진 항목까지 포함해 돌려준다.

## 검증

- `tests/reader/subscriptions-notify.test.ts` + `tests/reader/toggle-actions.test.ts`: 17/17 통과.
- `tests/reader/library-subscriptions.test.ts`: 8/8 통과.
- `tests/reader/subscriptions.test.ts`(일회용 DB, 파일 단독): 5/5 통과. 끈 뒤에도 행 유지 + notify=false, 재토글 true 확인.
- tsc: 변경 파일 오류 없음.

## Deviations from Plan

- PLAN files에 없는 `tests/reader/subscriptions-notify.test.ts`를 추가했다(DB 없이 정지 계정 거부·정제된 오류·notify 조회를 확인하는 단위 테스트).
- `app/works/[workId]/actions.ts`는 변경이 필요 없어 수정하지 않았다.

## Open Issues

- `library-subscriptions.ts`가 `LIBRARY_PAGE_SIZE`·`normalizeLibraryPage`를 다른 executor의 `lib/reader/library-favorites.ts`에서 import한다. 해당 export가 바뀌면 영향을 받는다.
- 작가 페이지 링크 판정을 위해 `list_my_author_subscriptions`를 Phase 28 함수 호출 1회 + 원본 일괄 호출 1회, 총 2번 읽는다(PLAN 지침대로, Phase 28 파일 미수정).
- 작품 메타의 `매주 월·목 연재` 같은 연재 주기 데이터는 없어 `completed`·`lastPublishedAt`·`publicChapterCount`만 제공한다.

## Self-Check: PASSED

## 리뷰 수정

- `list_my_author_subscriptions`를 한 번만 호출한다. `listAuthorProfileVisibility`를 제거하고, library-subscriptions 안에서 Phase 28과 같은 검증·실패 문구로 항목을 만들며 `linkable`은 원본 penName 유무로 정한다. 두 번째 호출 실패로 유효한 penName이 `알 수 없는 작가`로 덮어써지던 문제를 없앴다.
- 테스트의 fake client가 eq/is/in 인자를 기록하고, 작품·회차 가시성 필터(admin_blinded=false, deleted_at is null, is_published=true)와 RPC 1회 호출을 검증한다.
