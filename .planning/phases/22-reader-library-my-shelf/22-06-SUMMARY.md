---
phase: 22-reader-library-my-shelf
plan: "06"
subsystem: reader-library
tags: [library, subscriptions, owned, switch, ui]
requirements: [LIB-01, LIB-04, LIB-05]
requires: [22-03, 22-04, 22-05, Phase 28 toggleAuthorSubscription]
provides:
  - "/library/subscriptions(작품·작가 알림 두 섹션), /library/owned(전체·소장중)"
  - "components/ui/switch.tsx (Base UI Switch, role=switch)"
  - "toggleLibraryWorkNotifyAction, toggleLibraryAuthorNotifyAction"
key-files:
  created:
    - app/library/subscriptions/page.tsx
    - app/library/owned/page.tsx
    - components/reader/library-subscriptions-list.tsx
    - components/reader/library-owned-list.tsx
    - components/ui/switch.tsx
  modified:
    - app/library/actions.ts
    - app/library/library-content.tsx
    - tests/reader/library-pages.test.ts
decisions:
  - "Switch는 @base-ui/react/switch 기반(현 버전 호환 확인) — button role=switch 대체 불필요."
  - "토글 흐름은 runNotifyToggle(순수 함수)로 분리: 낙관 전환 -> 액션 -> 롤백. 정지 계정은 행 아래 role=alert, 그 외 실패는 토스트."
  - "작가 토글은 기존 app/author 액션을 건드리지 않고 app/library/actions.ts에서 lib/author toggleAuthorSubscription을 직접 호출."
metrics:
  completed: 2026-12-14
  tasks: 2
  commits: 1
---

# Phase 22 Plan 06: 알림 구독·소장함 화면 Summary

22-05 셸(LibraryContent/LibraryShell)의 탭 타입을 `subscriptions`·`owned`로 확장해 알림 구독 두 섹션과 소장함을 같은 내서재 셸에 붙였다.

## Commits

- 0966752 feat(22-06): 알림 구독 두 섹션과 소장함 화면 추가 (Task 1·2 통합. library-content 공유 분기라 분리 불가)

## 구현 요점

- 알림 구독: 작품·작가 섹션 각각 `role="switch"`·`aria-checked`·상태 텍스트(`알림 켜짐/꺼짐`), 꺼진 행 유지, 처리 중 disabled, 실패 롤백, 토스트 문구는 UI-SPEC 그대로. `workPage`/`authorPage` 독립 더보기(다른 섹션 page 보존). 작가 삭제·비공개는 링크 없는 텍스트 + `작가 페이지가 없어요`. 작가 섹션 조회 실패 시 작품 섹션은 유지하고 작가 섹션에만 오류 안내.
- 소장함: `전체`·`소장중` 칩만(`own` 외 값은 all로 정규화, page 제거), 작품별 1행 + `소장중` outline 배지 + `읽기`, 0건 필터 안내와 빈 상태 분리.

## 검증

- library-pages 29/29(신규 14 포함), library-subscriptions·library-owned·library-favorites·library-reading·navigation·reader-header 포함 7파일 97개 통과.
- `tsc --noEmit -p .` 오류 0, eslint(변경 파일) 오류 0.

## Deviations from Plan

- `app/library/library-content.tsx`는 PLAN files_modified에 없으나 탭 확장에 필수라 수정했다(22-05 구조는 유지, 분기만 추가).
- Task 1·2를 한 커밋으로 묶었다(공유 파일 때문).

## Open Issues

- `toggleAuthorSubscription`은 토글 커밋 뒤 `getAuthorStats`가 실패하면(예: 작가 공개 페이지 사라짐) unavailable을 돌려준다. 이 경우 DB는 바뀌었는데 UI는 롤백된다. lib/author 수정 금지라 미처리.
- 전체 필터에는 대여중·만료 전용 작품도 나온다(22-03 정책). 이 행은 `소장중 회차 0개`로 보이고 `소장중` 배지는 숨긴다. Phase 33에서 대여 표기를 정리해야 한다.
- 스위치 실제 동작·포커스·모바일 줄바꿈은 DOM 테스트 환경이 없어 수동 확인 필요. 로딩 스켈레톤 없음(22-05와 동일).
- 서브 행 활성 표시 등 navigation은 22-05 상태 그대로.

## Self-Check: PASSED

생성 파일 5개와 커밋 0966752 확인.

## 리뷰 수정

- `library-subscriptions-list.tsx`의 `InlineAlert`가 `text-destructive`를 써서 UI-SPEC(이 화면에서 destructive 색 금지)에 어긋났다. `text-foreground` + 테두리(`border-border`)로 고쳤다. 다른 library 컴포넌트에는 destructive 사용이 없음을 확인했다.
