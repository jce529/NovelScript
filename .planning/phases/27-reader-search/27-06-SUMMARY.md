---
phase: 27-reader-search
plan: "06"
subsystem: admin
tags: [search, admin, server-action, moderation]
requirements: [SEARCH-02]
dependency_graph:
  requires: [27-01 (0058 admin RPCs), 27-02 (normalizeSearchTerm, composeSuggestions)]
  provides: [/admin/search, app/admin/search/actions.ts, lib/admin/search-operations.ts]
  affects: [Phase 29 (app/admin/page.tsx 탭 추가 시 진입 링크 공존)]
tech-stack:
  added: []
  patterns: [withAdminAction 재인증 + RPC 1회, 공개 오류 코드 매핑, 독자와 같은 조합 함수로 미리보기]
key-files:
  created:
    - app/admin/search/actions.ts
    - app/admin/search/page.tsx
    - components/admin/search-operations.tsx
    - lib/admin/search-operations.ts
    - tests/admin/search-operations.test.ts
  modified:
    - app/admin/page.tsx
decisions:
  - "액션은 ctx.admin(service_role) 클라이언트로 0058 관리자 RPC를 호출 — withAdminAction이 세션·admin_users를 먼저 재검사하고 DB의 search_assert_admin이 service_role을 허용"
  - "DB 오류는 AdminResult 범위로 매핑: invalid_term/duplicate_term/too_many_terms → validation_failed + fieldErrors.term(length|duplicate|limit), invalid_slots → fieldErrors.slots=range, term_not_found → stale_target, admin_required → not_found, 나머지 → unavailable"
  - "미리보기는 저장 전 선택한 비율 + 현재 선정어 순서 + 숨기지 않은 7일 인기어(list_search_term_moderation 결과를 list_popular_search_terms와 같은 필터·정렬로 변환)로 composeSuggestions를 호출"
  - "숨김어 정규화는 잘라내지 않고 50자 초과를 거부(normalizeSearchTerm의 50자 절단을 우회)"
metrics:
  completed: 2026-12-12
  tasks: 2
  files: 6
---

# Phase 27 Plan 06: 관리자 검색어 운영 Summary

`/admin/search`에서 관리자가 추천 검색어 비율(운영 k : 인기 5-k), 운영 선정어 추가·위/아래 이동·삭제, 7일 인기어 `추천에서 숨기기`/`숨김 해제`(D-05)를 편집하고 독자 패널과 같은 조합 함수로 5칩 미리보기를 본다. 모든 쓰기 액션은 `withAdminAction`으로 재인증한 뒤 0058 RPC 한 번만 호출한다.

## 구현

- `app/admin/search/actions.ts` (`'use server'`, async만 export): `saveSearchFeaturedSlotsAction(slots)`, `addSearchFeaturedTermAction(term)`, `moveSearchFeaturedTermAction(term, 'up'|'down')`, `deleteSearchFeaturedTermAction(term)`, `setSearchTermHiddenAction(term, hidden)`. 성공 시에만 `revalidatePath('/admin/search')`. 선정어 관련 액션은 DB가 돌려준 전체 순서를 그대로 반환.
- `lib/admin/search-operations.ts` (순수, 클라이언트·서버 공용): 슬롯/선정어/숨김어 검증, `moveTerm`, `popularFromModeration`, `previewSuggestions`(= `composeSuggestions`), 행 매퍼, UI-SPEC 8절 카피.
- `app/admin/search/page.tsx`: `requireAdminPage` 가드 후 `search_settings`·`search_featured_terms`·`list_search_term_moderation(50)`를 읽고, 실패는 `admin/error.tsx`로 보낸다. 설정 행이 없으면 기본 3.
- `components/admin/search-operations.tsx`: 비율 `Select`(`aria-label="운영 선정어 개수"`) + `비율 저장`(변경 없을 때 비활성), 선정어 입력·`ul` 목록·이동/삭제 버튼(44px, `{검색어} 위로 이동` 등, 끝 항목 disabled), 삭제 후 다음 행(없으면 입력창) 포커스, 이동 후 같은 행 포커스 유지, `aria-live="polite"` 알림 + sonner 토스트, 인기어 숨김 목록, 읽기 전용 미리보기 칩(`운영`/`인기` 11px 텍스트).
- `app/admin/page.tsx`: `검색어 운영` → `/admin/search` 진입 링크(상수 1개)를 각 분기 제목 위에 렌더. `QueueTabs`·탭 분기 로직은 그대로.

## Tests

- `node tests/author/verify-vitest-count.mjs --project unit tests/admin/search-operations.test.ts` → **passed=73 failed=0 pending=0 todo=0, collected=73** (mock 전용, DB 마커 문자열 없음).
  - 직접 호출 권한: 6개 액션 × 비로그인/비관리자 → `not_found`, RPC·revalidate 없음; 인증 백엔드 장애 → `unavailable`; DB `admin_required` → `not_found`.
  - 입력 검증·RPC 바인딩·오류 매핑, DB 원자 순서 반환, 숨김 반영 시 미리보기에서 즉시 제외, 미리보기 = `composeSuggestions` 결과 일치(6개 비율), 페이지 로더 가드·바인딩·기본값·실패 처리, 진입 링크/탭 보존.
- 기존 관리자 unit: `npx vitest run --project unit tests/admin` → 14 files, 417 passed.
- `npx tsc --noEmit -p .`: 이 plan 파일 오류 없음. 남은 1건 `app/layout.tsx LayoutProps`는 기존(생성 타입) 문제. eslint 대상 파일 깨끗함.

## Deviations from Plan

1. **[Rule 3 - 구조] `lib/admin/search-operations.ts` 추가** — `'use server'` 파일은 async 함수만 export할 수 있어 검증·카피·미리보기 로직을 액션/클라이언트가 공유할 순수 모듈로 분리했다(plan files 목록 밖 1개). `lib/search/*`는 건드리지 않았다.
2. **[Rule 1 - Bug] 숨김어 길이 절단** — `normalizeSearchTerm`이 50자로 자르므로 51자 이상 숨김어가 잘린 채 저장될 수 있었다. 테스트에서 발견, `normalizeHiddenTerm`이 절단 전 길이로 거부하도록 수정(d94fe58).
3. **진입 링크 배치** — "한 줄" 지시에 맞춰 링크는 상수 1개로 정의하고, 페이지가 탭마다 별도 return을 가져 각 분기 제목 위에 `{SEARCH_OPS_ENTRY}` 한 줄씩(3곳) 넣었다. 탭 구조·분기 조건은 변경 없음. Phase 29 병합 시 이 줄 근처 충돌 가능성만 있다.
4. 독자 측 캐시 무효화는 하지 않는다(`/admin/search`만 revalidate). 독자 추천은 27-02 `getSearchSuggestions`가 요청 시 읽는다는 전제 — 27-03 헤더가 캐시를 쓰면 반영 지연이 생길 수 있어 UAT로 확인한다.

0058 RPC 결함은 발견하지 못했다.

## Pending UAT (브라우저 수동)

- [ ] 관리자 `/admin` → `검색어 운영` 링크로 진입, 비관리자·비로그인은 `/admin/search` 404.
- [ ] 비율 6개 옵션 표시·선택 후 `비율 저장` 토스트, 새로고침 후 유지.
- [ ] 선정어 추가(공백·`#` 정규화), 길이/중복/20개 초과 오류 카피, 위로/아래로/삭제 즉시 저장·토스트.
- [ ] 삭제 후 다음 행(마지막이면 입력창) 포커스, 이동 후 포커스 유지, 스크린리더 aria-live 낭독.
- [ ] 인기어 `추천에서 숨기기`/`숨김 해제` → 미리보기와 실제 독자 검색 패널 추천에서 즉시 제외/복원.
- [ ] 미리보기 5칩이 독자 패널 추천과 일치(운영/인기 표시).
- [ ] 360px 폭에서 행 버튼(아이콘만)·입력·Select 배치와 44px 히트 영역.

## Known Stubs

없음.

## TDD Gate Compliance

RED `test(27-06)` dd86f12 (액션 모듈 부재로 suite 수집 실패) → GREEN `feat(27-06)` d94fe58 → `feat(27-06)` 3414221(화면 + 로더/링크 테스트 추가).

## Self-Check: PASSED

- FOUND: app/admin/search/actions.ts, app/admin/search/page.tsx, components/admin/search-operations.tsx, lib/admin/search-operations.ts, tests/admin/search-operations.test.ts
- FOUND: dd86f12, d94fe58, 3414221
