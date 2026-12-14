---
id: 22-01
title: 소장함 24개 초과 시 서버가 client 모듈 함수를 호출해 500
fixed: 2026-12-14
files:
  - lib/reader/library-owned-href.ts
  - app/library/library-content.tsx
  - components/reader/library-owned-list.tsx
  - tests/reader/library-pages.test.ts
---

# 22-01: 소장함 24개 초과 시 서버가 client 모듈 함수를 호출해 500

## 증상
소장 작품이 24개를 넘는 독자가 `/library/owned`를 열면 화면 전체가 HTTP 500이었다. Phase 29 병합(97fd7b2) 후 `tests/admin/server-client-boundary.test.ts`가 잡았고, 일회용 DB에서 소장 28개 계정으로 재현했다. 22-07 UAT는 소장 3개로만 봐서 놓쳤다.

## 원인
서버 컴포넌트 `app/library/library-content.tsx`가 `'use client'` 모듈 `components/reader/library-owned-list.tsx`의 비컴포넌트 함수 `buildOwnedLoadMoreHref`를 import해 `owned.hasMore`일 때 호출했다. 서버에서 client 모듈 export는 client reference라 호출할 수 없다. Phase 29 BUG-01(29-01)과 같은 유형.

## 수정
- `lib/reader/library-owned-href.ts`(공용, `'use client'` 없음)로 `OWNED_FILTER_OPTIONS`·`buildOwnedFilterHref`·`buildOwnedLoadMoreHref`를 옮겼다.
- 서버 `library-content.tsx`와 client `library-owned-list.tsx`가 모두 공용 모듈에서 import한다. 테스트도 공용 모듈을 쓴다.

## 검증
- `server-client-boundary` 통과, `tsc --noEmit` 0, `vitest run --project unit` 246 files / 4157 tests 통과, 변경 파일 eslint 0.
- 일회용 DB(소장 28개): 수정 전 500 → 수정 후 `/library/owned`·`?own=owned` 200, `더보기` → `?page=2`(`?own=owned&page=2`), 2페이지에서 전부 표시·`더보기` 없음.
- 사용자 브라우저 확인 "확인했어"(2026-12-14).

## 커밋
- 5e2dadf fix(22): BUG-01 소장함 더보기 href 빌더를 서버·클라이언트 공용 모듈로 이동
- 41f89e3 docs(22): BUG-01 버그 문서
