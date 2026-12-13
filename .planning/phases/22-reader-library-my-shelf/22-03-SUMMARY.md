---
phase: 22-reader-library-my-shelf
plan: "03"
requirements: [LIB-03, LIB-05]
key-files:
  created: [lib/reader/library-favorites.ts, lib/reader/library-owned.ts, tests/reader/library-favorites.test.ts, tests/reader/library-owned.test.ts]
---
# Phase 22 Plan 03: 선호작·소장함 조회 계약 Summary

선호작(정렬 3종·읽음 여부별 새 회차·24개 누적 페이지)과 소장함(4상태 분류·작품별 1행·all|owned 필터) 조회 함수를 단위 테스트(19개 통과)로 확정.

- `listLibraryFavorites`: 모든 조회는 일반 supabase 쿼리 후 JS에서 계산. 블라인드·삭제 작품, 비공개·블라인드·삭제 회차 제외. 공개 회차 없는 작품은 updated 정렬에서 뒤.
- `listLibraryOwned`/`classifyEntitlement`: none/owned/rented/expired, revoked·미시작은 none. UI 필터는 all|owned만.
- 공용: `LIBRARY_PAGE_SIZE=24`, `normalizeLibraryPage`.

## Deviations
- chapter_id=null entitlement는 작품 전체 소유로 보고 공개 회차 전부를 소장으로 간주(PLAN 미명시, 스키마상 nullable).
- own=all은 대여중·만료 전용 작품도 포함(state 필드로 구분), own=owned에서만 제외.

## Open issues
- DB 실연동(RLS로 entitlements/reading_progress 조회 가능 여부)은 이 plan 범위 밖(단위 테스트만).
