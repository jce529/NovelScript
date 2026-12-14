---
phase: 22-reader-library-my-shelf
plan: "05"
subsystem: reader-library
tags: [library, navigation, reading, favorites, ui]
requirements: [LIB-01, LIB-02, LIB-03]
requires: [22-02, 22-03]
provides:
  - "/library(이어 읽기), /library/favorites(선호작) 페이지"
  - "LibraryShell·LibraryRow·LibraryEmptyState·LibraryErrorCard·useLibraryLoadMore (22-06/07 재사용)"
  - "setReadingHiddenAction(workId, hidden)"
key-files:
  created:
    - app/library/page.tsx
    - app/library/favorites/page.tsx
    - app/library/library-content.tsx
    - app/library/actions.ts
    - components/reader/library-row.tsx
    - components/reader/library-reading-list.tsx
    - components/reader/library-favorites-list.tsx
    - tests/reader/library-pages.test.ts
  modified:
    - lib/reader/navigation.ts
    - components/reader/reader-header-frame.tsx
    - tests/reader/navigation.test.ts
    - tests/reader/reader-header.test.ts
decisions:
  - "/library가 이어 읽기를 직접 렌더(리다이렉트 없음). 경로 세그먼트 방식: /library, /library/favorites, /library/subscriptions, /library/owned."
  - "행 클릭 영역은 제목 Link 하나의 stretched link(after:absolute)로 구현해 탭 정지 1개. 행 동작은 z-10 별도 컨트롤."
  - "숨김 낙관 상태는 클라이언트 상태(hiddenIds)로만 두고 revalidate하지 않는다. 실행 취소 때 서버 재조회 없이 같은 위치로 복원."
  - "상대 시각은 서버 렌더 시각(nowMs)을 props로 넘겨 서버·클라이언트가 같은 값으로 계산."
metrics:
  completed: 2026-12-14
  tasks: 2
  commits: 2
---

# Phase 22 Plan 05: 내서재 진입·이어 읽기·선호작 화면 Summary

헤더 `내서재` 탭과 서브 행 4개를 실제 경로로 연결하고, 이어 읽기·선호작을 UI-SPEC 가로형 행으로 구현했다. 비로그인은 화면 안 안내(`?next=`에 경로·쿼리 보존), 24개 누적 더보기는 URL `page`에서 복원된다.

## Commits

- 192c7f2 feat(22-05): 내서재 경로·헤더 서브 행 연결 (Task 1: navigation, header frame, 테스트 갱신)
- 334aad9 feat(22-05): 내서재 이어 읽기·선호작 화면과 숨김 상호작용 (Task 1 셸 + Task 2 목록·액션·테스트)

Task 1의 셸(페이지·library-content·LibraryRow)이 Task 2 목록 컴포넌트를 import하므로 두 번째 커밋에 함께 담았다.

## navigation.ts 정확한 diff (Phase 23 병합용)

```diff
-  { key: 'library', label: '내서재', href: null },
+  { key: 'library', label: '내서재', href: '/library' },
 ...
-    { key: 'continue', label: '이어 읽기', href: null },
-    { key: 'favorites', label: '선호작', href: null },
-    { key: 'alerts', label: '알림 구독', href: null },
-    { key: 'owned', label: '소장함', href: null },
+    { key: 'continue', label: '이어 읽기', href: '/library' },
+    { key: 'favorites', label: '선호작', href: '/library/favorites' },
+    { key: 'alerts', label: '알림 구독', href: '/library/subscriptions' },
+    { key: 'owned', label: '소장함', href: '/library/owned' },
 ...  (getHeaderVariant)
-    matchesPrefix(path, '/author')
+    matchesPrefix(path, '/author') ||
+    matchesPrefix(path, '/library')
 ...  (getActiveMainTab, '/search'·'/author' null 분기 바로 뒤)
+  if (matchesPrefix(path, '/library')) {
+    return 'library';
+  }
```

ranking·free·paid 정의, 탭 순서, 다른 코드는 변경 없음. 충돌 가능 지점은 `READER_MAIN_TABS`의 ranking 줄 인접(`library` 줄)과 `READER_SUB_ROWS.library` 블록, `getHeaderVariant` 마지막 조건, `getActiveMainTab` 분기 위치다.

reader-header-frame.tsx: `ReaderHeaderSubRowNav`가 `pathname`을 받아 library 탭일 때만 pathname 기준 `aria-current="page"`와 `aria-label="내서재 구분"`을 쓴다(다른 탭 동작 동일).

## 검증

- `tests/reader/library-pages.test.ts` 15/15(신규), `navigation.test.ts` 8/8(갱신·library 케이스 추가), `reader-header.test.ts` 10/10(내서재 `span`→`a` 기대값 갱신 + library 서브 행 테스트 추가). 관련 회귀(series-list-components, library-reading, library-favorites, home-structure 포함) 7개 파일 85개 통과.
- `tsc --noEmit -p .` 오류 0. eslint(변경 파일) 오류 0.
- 비로그인·오류·빈 상태·page 복원·정렬 정규화·null 회차 번호·볼 수 없음·완독·새 회차 배지는 정적 렌더로, 숨김/실행 취소/실패 복원/포커스 요청은 컨트롤러(`createReadingHideController`) 단위 테스트로 검증했다.

## Deviations from Plan

**1. [Rule 1 - 기존 테스트 갱신]** `reader-header.test.ts`의 `내서재`가 비활성 span이라는 기대값이 href 연결로 깨져 링크 기대값으로 고쳤다(PLAN files_modified 밖).

**2. 표지+제목 단일 Link** — 표지와 제목이 DOM상 떨어져 있어 제목 Link에 stretched link(`after:absolute inset-0`)를 적용했다. 탭 정지 1개·행 전체 클릭은 만족하며 표지 `alt`는 `{작품명} 표지`로 별도 img에 둔다.

**3. 정렬 칩 ARIA** — `radio` 역할에 `aria-pressed`는 유효하지 않아 `role="group"` + `aria-pressed` 버튼 + 방향키 이동으로 구현했다.

## Known Stubs / Open Issues

- `/library/subscriptions`, `/library/owned` 페이지는 22-06/07 범위라 아직 없다. 서브 행 링크를 누르면 404다(plan 지시대로 href만 연결).
- 로딩 스켈레톤(`loading.tsx`)은 plan 파일 목록에 없어 만들지 않았다. 서버 렌더 지연 시 스켈레톤 없음.
- 브라우저 상호작용(실제 토스트·포커스 이동·모바일 줄바꿈)은 DOM 테스트 환경이 없어 수동 확인이 필요하다.
- `Switch` 컴포넌트는 알림 구독(22-06) 범위라 추가하지 않았다.

## Self-Check: PASSED

생성 파일 8개와 커밋 192c7f2, 334aad9 존재 확인.

## 리뷰 수정

- 숨기기 서버 액션 `setReadingHiddenAction`에 try/catch를 추가해 예외 시 안전한 `{ ok: false, error }`를 돌려준다.
- 숨기기 컨트롤러 `run()`이 이전·현재 요청의 reject를 실패 결과로 바꿔 작품별 큐가 막히지 않게 했고, 실패 시 행을 복원한다.
- 실패 토스트는 `result.error ?? READING_HIDE_FAILURE`로 표시해 정지 계정 거부 사유가 사용자에게 전달된다.
- 비활성 `이어 읽기` 버튼의 `aria-describedby`는 사유 문구가 렌더될 때(`item.unavailable`)만 설정한다.
- 테스트: 거부 사유 표시, 예외 시 복원, 이후 요청 정상 동작, 실행 취소 예외 케이스 추가.
