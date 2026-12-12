---
phase: 27-reader-search
plan: "02"
subsystem: server-contract
tags: [search, normalize, rpc-wrapper, server-action]
requirements: [SEARCH-01, SEARCH-02, SEARCH-03]
dependency_graph:
  requires: [27-01 (0058_reader_search.sql)]
  provides: [lib/search/normalize.ts, lib/search/queries.ts, lib/search/actions.ts]
  affects: [27-03, 27-04, 27-05, 27-06]
key-files:
  created:
    - lib/search/normalize.ts
    - lib/search/queries.ts
    - lib/search/actions.ts
    - tests/search/normalize.test.ts
    - tests/search/queries.test.ts
    - tests/search/actions.test.ts
  modified: []
metrics:
  completed: 2026-12-12
  tasks: 3
  files: 6
---

# Phase 27 Plan 02: 검색 서버 계약 Summary

정규화·URL 파싱, 공개 RPC 래퍼와 추천어 조합, 로그 1회 실행 액션을 mock 단위 테스트(32개)와 함께 만들었다.

## Exported API (27-03/04/05/06 의존)

`lib/search/normalize.ts` (순수)
- `SEARCH_MIN_LENGTH=2`, `SEARCH_MAX_LENGTH=50`, `TAG_MAX_LENGTH=20`, `SEARCH_TABS`, `type SearchTab`
- `normalizeSearchTerm(raw: unknown): string` — trim → 공백(전각 포함) 연속 1칸 → 앞 `#` 1개 제거 → 50자(코드포인트) 절단
- `isSearchableTerm(term: string): boolean` — 2자 이상
- `normalizeTag(raw: unknown): string | null` — 소문자, `^[0-9a-z_가-힣ㄱ-ㅎㅏ-ㅣ]{1,20}$`
- `parseSearchParams(params): ParsedSearchParams` — `{mode:'tag', tag: string|null, page:1}` 또는 `{mode:'query', status:'ok'|'too_short'|'empty', q, tab, page}` (page는 works 탭만)

`lib/search/queries.ts` (SupabaseClient를 인자로 받음; 서버 전용 import 없음, 로그 RPC 미참조)
- 상수 `SUGGEST_SLOTS=5`, `DEFAULT_FEATURED_SLOTS=3`, `WORKS_PAGE_SIZE=20`, `WORK_POPULARITY_WEIGHTS={views:.4,likes:.3,ctr:.3}`
- `searchWorks(sb, q, {offset?, limit?})`, `listWorksByTag(sb, tag, {offset?, limit?})` → `{ok:true, works: SearchWork[]} | {ok:false,error}` (camelCase, 공개 열만; 태그 목록은 `matchGroup:null`)
- `searchTags(sb, q, limit=10)` → `{ok, tags:{tag,workCount}[]}`; `searchAuthors(sb, q, limit=5)` → `{ok, authors:{authorId,penName,penNameBio,workCount}[]}`
- `getSearchCounts(sb, q)` → `{ok, counts:{works,tags,authors}}` (정확한 수, 99+는 UI)
- `composeSuggestions({featured, popular, featuredSlots?, slots?}): Suggestion[]` — 순수, 27-06 미리보기 재사용. `Suggestion={term, source:'featured'|'popular'}`
- `getSearchSuggestions(sb)` → `{ok, suggestions} | {ok:false,error}` (search_featured_terms·search_settings 직접 읽기 + `list_popular_search_terms`)

`lib/search/actions.ts` (`'use server'`, async 함수만 export)
- `executeSearchAction(rawTerm: unknown): Promise<{ok:true, term, url:'/search?q=…'} | {ok:false, reason:'empty'|'too_short'}>` — 유효할 때만 `record_search_query` 1회, 실패/예외는 삼키고 URL 반환.

## Tests

`verify-vitest-count --project unit`: passed=32 failed=0 pending=0 todo=0 (normalize 12, queries 14, actions 6). `npx tsc --noEmit -p .`: search 파일 관련 오류 없음.

## Deviations from Plan

- 각 task의 RED 커밋은 테스트만 담았고(구현 파일 부재로 실행 시 실패), 구현은 직후 별도 `feat` 커밋. 로컬에서 테스트와 구현을 함께 쓴 뒤 순서대로 커밋했다.
- 작품 인기 점수 가중치는 SQL이 계산하므로 TS는 문서용 상수만 두고 정렬 순서는 RPC 결과를 그대로 신뢰한다(일치 검증은 27-01 DB 테스트가 담당).

## Open Issues

- **record_search_query 속도 제한(27-01 위협 플래그)**: 코드베이스에 재사용 가능한 rate-limit 헬퍼가 없어(lib/ai 내부 provider 오류 코드뿐) 인프라를 새로 만들지 않았다. 완화는 DB의 3회 기준·관리자 숨김에 의존. 필요하면 별도 plan에서 edge/proxy 수준 제한 또는 DB 쪽 제한을 추가해야 한다.
- 액션은 익명 호출 가능한 공개 엔드포인트이므로 위 제한이 없는 한 인기어 조작 위험이 남는다.

## Known Stubs

없음.

## Self-Check: PASSED

- 6개 파일 존재 확인, 커밋 6건(test/feat x3) 존재.

## 교차 검증 (2026-12-12, Codex `gpt-6-sol` high, 27-02·03·05·06 일괄)

- **BLOCKER (수정):** `mapWork`가 `pen_name` NULL 행을 거부해 작가 프로필이 비었거나 삭제된 작품 하나 때문에 검색 전체가 실패했다 → 빈 문자열로 받고 UI(`workMetaLine`)가 `작가`로 대체.
- **BLOCKER (수정):** `composeSuggestions`가 선택되지 않은 운영어와 겹치는 인기어까지 제거했고, 인기어를 5개만 받아 6위 이하로 채울 수 없었다 → 실제로 고른 항목 기준으로만 중복 제거, 인기어는 `POPULAR_FETCH_LIMIT=20`(SQL 상한)만큼 조회.
- **WARNING (수정):** TS 정규화가 U+200B를 공백으로 보지 않았고 `normalizeTag('# tag')`를 거부해 SQL과 어긋났다 → `[\s\u200B]+`, `normalizeTag = lower(normalizeSearchTerm(x))`.
- 회귀 테스트 3건 추가. 검색 관련 unit 8파일 166/166 통과.
