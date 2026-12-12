---
phase: 27-reader-search
plan: "03"
subsystem: reader-header-search
tags: [search, header, recent-searches, suggestions, localStorage]
requirements: [SEARCH-01, SEARCH-02]
dependency_graph:
  requires: [21-04 (navigation ReaderMainTab | null), 27-02 (executeSearchAction, getSearchSuggestions, normalizeSearchTerm)]
  provides: [lib/reader/search-recent.ts, components/reader/search-entry.tsx, components/reader/search-suggestions.tsx]
  affects: [27-04 (/search page reuses SearchEntry/SearchInput/SearchSuggestionsPanel)]
key-files:
  created:
    - lib/reader/search-recent.ts
    - components/reader/search-entry.tsx
    - components/reader/search-suggestions.tsx
    - tests/reader/search-entry.test.ts
  modified:
    - components/reader/reader-header-frame.tsx
    - tests/reader/navigation.test.ts
    - tests/reader/reader-header.test.ts
decisions:
  - "Recommended terms load lazily on first panel open via the anon browser Supabase client + getSearchSuggestions (RLS public read in 0058); no extra queries on every SSR header render. 27-04 can pass initialSuggestions from the server."
  - "Recent searches are read with useSyncExternalStore (server snapshot null) so SSR/hydration never renders them; a same-document event keeps several SearchEntry instances in sync."
  - "1-character submit navigates to /search?q=x (results page shows the 2-char guidance) without logging or saving; empty submit stays put with focus + panel open."
  - "Recent dedupe is case-insensitive on the normalized term (matches ILIKE and composeSuggestions)."
metrics:
  completed: 2026-12-12
  tasks: 3
  files: 7
---

# Phase 27 Plan 03: 헤더 검색 진입 · 최근/추천 패널 Summary

데스크톱 헤더 윗줄에 실제 검색 입력(폼 제출·칩 선택 때만 `executeSearchAction` 1회 → 최근 저장 → `/search?q=` 이동)과 최근·추천 포커스 패널을 붙였고, 모바일은 44px `/search` 아이콘 링크로 바꿨다.

## Exported API (27-04 재사용)

`components/reader/search-entry.tsx` (client)
- `SearchEntry({ panelMode?: 'popover' | 'inline', autoFocus?, initialSuggestions?: SuggestionsState, className? })` — 입력+패널+실행. `popover`(헤더): 포커스/클릭에 열림, Esc·바깥 클릭·포커스 이탈·실행에 닫힘. `inline`(`/search` q 없음): 패널 상시 표시. URL `q` 동기화(태그 필터·다른 경로는 비움). 내부 Suspense fallback은 JS 없이도 동작하는 GET 폼.
- `SearchInput({ value?, onValueChange?, onSubmit?, onFocus?, onClick?, onKeyDown?, onClear?, inputRef?, autoFocus?, busy?, className? })` — `form role=search action=/search method=get` + `input type=search name=q`, placeholder `작품, 태그, 작가 검색`, autocomplete off, enterkeyhint search, autocapitalize off, spellcheck false, 값이 있을 때 44px `검색어 지우기`.
- `useRecentSearches()` → `{ loaded, items, add, remove, clear }`, `useSearchSuggestions(initial?)` → `{ state, ensureLoaded }`.

`components/reader/search-suggestions.tsx` (client)
- `SearchSuggestionsPanel({ recentLoaded, recent, suggestions, onSelect, onRemove, onClear, onFocusInput, onEscape?, className? })` — `role=region aria-label=검색어 도우미`, 최근(칩+44px `{검색어} 삭제`, `전체 삭제`, 빈 문구), 추천(순번+검색어+`운영`/`인기`, 접근 이름 `{n}번 {검색어}, {운영|인기}`, 빈/실패 문구는 해당 영역만), aria-live 삭제 알림, 삭제 후 다음→이전→입력 포커스.
- `type SuggestionsState = idle | loading | ok(suggestions) | error`.

`lib/reader/search-recent.ts` (pure)
- `RECENT_SEARCHES_KEY='ns.recent-searches'`, `RECENT_SEARCHES_LIMIT=10`, `addRecentSearch`, `removeRecentSearch`, `clearRecentSearches`, `parseRecentSearches`, `readRecentSearches`/`writeRecentSearches`(실패 시 빈 목록/false), `focusIndexAfterRemoval`, `planSearchSubmit`, `runSearch(raw, {execute, save, navigate})`, `buildSearchUrl`, `getSearchInputSyncValue(pathname, searchParams)`.

## Tests

`node tests/author/verify-vitest-count.mjs --project unit tests/reader/navigation.test.ts tests/reader/search-entry.test.ts`
- search-entry.test.ts: 19 passed (recent 순수 로직 7, submit/runSearch 5, URL 동기화 1, 삭제 포커스 1, SSR 마크업 5), skip 0
- navigation.test.ts: 7 passed (기존 6 + `/search` variant·null 탭·연재 탭 보존 1), skip 0
- reader-header.test.ts: 9 passed (검색 폼·모바일 링크·게스트·`/search` q 채움 반영), header-topup.test.ts 3 passed
- `npx tsc --noEmit -p .`: 이 plan 파일 관련 오류 없음(기존 `app/layout.tsx LayoutProps` 1건은 생성 타입 문제로 무관). eslint 변경 파일 오류 없음.

## Deviations from Plan

1. **[Rule 3] `tests/reader/reader-header.test.ts` 수정** (파일 목록 밖): 기존 테스트가 비활성 `검색 (준비 중)` 버튼을 단언하고 있어, 검색 폼·모바일 링크 단언으로 바꾸고 `next/navigation` mock에 `useRouter`를 추가했다. 게스트·`/search` q 채움 테스트 1개 추가.
2. **`lib/reader/navigation.ts`·`components/layout/site-header.tsx` 미수정**: Phase 21 병합본이 이미 `getHeaderVariant('/search') === 'reader'`와 `/search` 활성 탭 `null`을 구현하고 있어 코드 변경이 필요 없었다(테스트만 보강 — 그래서 Task 3의 navigation RED 테스트는 처음부터 통과). 추천어를 클라이언트에서 지연 조회하기로 해 SiteHeader에도 변경이 없다.
3. **TDD 순서**: Task 1은 test → feat 커밋 순서 준수. Task 2는 패널 마크업 테스트를 구현과 같은 feat 커밋에 포함했다(tdd 아님). Task 3의 헤더 RED 테스트는 실패(2건) 확인 후 커밋, 이어서 구현 커밋.

## Deferred / Out of scope

- `app/works/[workId]/page.tsx:85`의 모바일 비활성 `검색 (준비 중)` 버튼은 이 plan 파일 범위 밖이라 그대로 두었다(work-detail-shell.test.ts가 이 문구를 단언). 27-04 또는 후속에서 `/search` 링크로 교체 필요.
- 기존 실패(이 plan과 무관, site-header를 mock하는 파일): `tests/reader/work-detail-shell.test.ts` 4건, `tests/world-tree/entrypoints.test.ts` 2건 — `@/lib/works/actions` mock에 `getPublicWorkAuthor` export 누락(Phase 28 추가분).

## Pending UAT (브라우저 수동 확인 — 미실행)

1. 폼 Enter/모바일 검색 키·최근/추천 칩 실행 시 `record_search_query` 로그 정확히 1회, 입력만으로는 요청·이동 없음.
2. 빈 제출: 이동 없음, 입력 포커스 유지, 패널 열림. 1글자: `/search?q=가` 안내 상태, 로그·최근 저장 없음.
3. localStorage `ns.recent-searches` 저장(최신순·중복 끌어올림·10개), 개별/전체 삭제, 새로고침 후 복원, 사생활 모드/저장소 차단 시 오류 없이 빈 목록.
4. 패널 열기(포커스/클릭)·닫기(Esc 후 입력 포커스 유지, 바깥 클릭, Tab으로 패널 밖 이동, 실행), 삭제 후 포커스 이동(다음→이전→입력), aria-live 알림 낭독.
5. 추천 칩 순번·`운영`/`인기` 표시, 추천 조회 실패 시 해당 영역 문구만 표시하고 최근 목록 정상.
6. 데스크톱 헤더 입력(로고와 잔액 사이, 최대 560px) 및 패널 스크롤(max 70vh), 모바일 44px 아이콘 → `/search`, 360px 배치, 포커스 링, 다크 모드.
7. `/search?q=` 진입 시 입력값 채움, `/search?tag=` 에서 비움, `/search`·연재 목록의 실제 탭 강조.

## Known Stubs

없음. (추천 영역의 `idle/loading` 상태는 44px 빈 자리로 표시되며 조회 완료 시 채워진다.)

## Threat Flags

없음 — 새 엔드포인트 없음. 추천어 조회는 0058에서 anon select가 허용된 공개 테이블/RPC만 브라우저 anon 클라이언트로 읽는다.

## Self-Check: PASSED

- 4개 생성 파일·3개 수정 파일 존재, 커밋 56d6ded·364e61d·93c85e6·f9b614f·cf33e3a 확인.
