---
id: BUG-01
title: 소장함 24개 초과 시 서버가 client 모듈 함수를 호출해 500
status: open
severity: high
found: 2026-12-14
found_during: 총괄 세션이 Phase 29 병합(97fd7b2) 후 tests/admin/server-client-boundary.test.ts 실패로 발견, Phase 22 세션이 일회용 DB로 재현
origin_phase: 22 (22-06 0966752 — app/library/library-content.tsx가 components/reader/library-owned-list의 buildOwnedLoadMoreHref를 import)
files:
  - app/library/library-content.tsx
  - components/reader/library-owned-list.tsx
---

# BUG-01: 소장함 24개 초과 시 서버가 client 모듈 함수를 호출해 500

## 증상
소장 작품이 24개를 넘는 독자가 `/library/owned`를 열면 화면 전체가 HTTP 500이다. 22-07 UAT는 소장 3개로만 봐서 놓쳤다(`더보기` 미확인 항목).

## 재현
일회용 DB에서 UAT 계정에 공개 작품 25개(각 1화)의 작품 전체 영구 소장을 넣고 `/library/owned`를 연다 → 500. 서버 로그:
`Attempted to call buildOwnedLoadMoreHref() from the server but buildOwnedLoadMoreHref is on the client.` (library-content.tsx:221)
정적 검사 `tests/admin/server-client-boundary.test.ts`도 같은 import를 잡는다.

## 기대 / 실제
- 기대: 24개가 보이고 `더보기`가 `?page=2`(필터 유지)로 이어진다.
- 실제: 서버 렌더가 예외로 중단돼 500.

## 원인
`'use client'` 모듈(`library-owned-list.tsx`)이 export한 비컴포넌트 함수 `buildOwnedLoadMoreHref`를 서버 컴포넌트 `library-content.tsx`가 import해 호출했다. 서버 쪽에서는 client 모듈의 export가 client reference로 바뀌어 호출할 수 없다. `owned.hasMore`일 때만 호출돼 소량 데이터 UAT·단위 테스트(순수 함수 직접 import)에서는 드러나지 않았다. Phase 29 BUG-01과 같은 유형.

## 수정 방향
URL 빌더(`buildOwnedFilterHref`, `buildOwnedLoadMoreHref`, `OWNED_FILTER_OPTIONS`)를 서버·클라이언트 공용 모듈 `lib/reader/library-owned-href.ts`로 옮기고, 서버(`library-content.tsx`)와 client 모듈 모두 거기서 import한다. 테스트도 공용 모듈에서 import한다. 다른 library client 모듈의 서버 import는 경계 테스트로 확인(현재 이 1건뿐).

## 검증
- `tests/admin/server-client-boundary.test.ts` 통과
- `tsc --noEmit` 0, `vitest run --project unit` 전체 통과
- 일회용 DB: 소장 27개 계정으로 `/library/owned` 200, 24개 + `더보기` → `?page=2`에서 27개, `?own=owned` 필터 유지

## 적용 (bug-execute, 2026-12-14)
- 새 공용 모듈 `lib/reader/library-owned-href.ts`(`'use client'` 없음)에 `OWNED_FILTER_OPTIONS`·`buildOwnedFilterHref`·`buildOwnedLoadMoreHref`를 옮겼다.
- `app/library/library-content.tsx`(서버)와 `components/reader/library-owned-list.tsx`(client)가 모두 이 모듈에서 import한다. client 모듈에는 컴포넌트와 `buildOwnedMeta`만 남았다.
- `tests/reader/library-pages.test.ts`는 공용 모듈에서 href 빌더를 import한다.
- 결과: `server-client-boundary` 통과, `tsc --noEmit` 0, `vitest run --project unit` 246 files / 4157 tests 통과, 변경 파일 eslint 0.
- 일회용 DB(UAT 계정 소장 28개, 이 중 테스트 작품 25개): 수정 전 `/library/owned` 500 재현 → 수정 후 `/library/owned`·`?page=2`·`?own=owned`·`?own=owned&page=2` 모두 200, 1페이지 `더보기` → `/library/owned?page=2`(필터 시 `?own=owned&page=2`), 2페이지에서 28개(소장중 27개) 전부 표시·`더보기` 없음. 확인은 UAT 계정 세션 쿠키로 dev 서버(3100, webpack)에 직접 요청해 했다(브라우저 pane 쿠키를 다른 세션 UAT가 덮어써서 pane 대신 사용).
- 남은 것: 사용자 브라우저 확인 후 bug-complete.
