# Phase 27 — 독자 검색: 결정 사항 (2026-11-13)

요구사항 SEARCH-01~04. 설계 근거는 `design/UI-DESIGN-BACKLOG.md` 검색 결과(21번 보드), 목업 `design/mockups/project/Search.dc.html`, 빈 상태 `EmptyStates.dc.html`(16번). 마이그레이션 번호는 **0058**로 확정(총괄 조정 2026-11-13).

## 사용자 결정 (2026-11-13, discuss)

| # | 결정 | 내용 |
|---|------|------|
| D-01 | 태그 데이터 | **`work_tags` 테이블 신설.** 현재 `works`에는 `genre`만 있고 태그가 없다. 작가가 작품에 태그를 붙이는 최소 Studio 입력 UI(작품 설정)를 이 phase 범위에 포함한다. 태그 탭·태그 검색은 이 데이터를 쓴다. 발행·공개 작품의 태그만 노출 |
| D-02 | 검색 방식 | **`pg_trgm` + ILIKE.** 제목·작가 필명·태그에 GIN trigram 인덱스. 한국어 부분일치 우선, 별도 형태소 사전 없음. `create extension pg_trgm` 포함(0058 마이그레이션) |
| D-03 | 인기 검색어 집계 | **`search_queries` 로그 + 최근 7일 집계.** 검색 실행 시 정규화한 검색어 1행 기록(`user_id` 저장 안 함, 개인정보 최소화), 7일 집계 RPC/뷰로 상위 N |
| D-04 | 운영 설정 저장 | **전용 테이블 + 관리자 화면.** 운영 선정 추천어 테이블(예: `search_featured_terms`)과 운영:인기 비율 설정 행, 관리자 최소 편집 UI를 phase에 포함. 비율 기본값은 목업의 3:2 |
| D-05 | 숨김 검색어 (2026-12-12, execute 직전) | **채택.** `search_hidden_terms` + `set_search_term_hidden` + 관리자 전용 `list_search_term_moderation`, `/admin/search`에 `추천에서 숨기기`/`숨김 해제`. 숨긴 검색어는 인기 추천에서 즉시 제외. 개인정보 패턴 차단(D-03)은 별도로 상시 유지 |

## 요구사항에서 이미 확정된 것 (재논의 없음)

- 자동완성 없음. 발행·공개 작품만 노출.
- 검색창을 누르면 `최근 검색어`(개별·전체 삭제)와 `추천 검색어`(`운영`·`인기` 표시) 분리.
- 탭: 전체·작품·태그·작가. 작품 결과 → 작품 상세. 작가 결과(이름에 키워드 포함 명단) → 작가 페이지.
- 결과 없음: 화면 안 안내 + 다음 행동 버튼(자동 이동 없음, 16번 빈 상태 구성).

## 연동·가정

- **작가 페이지 라우트: `/author/[uuid]`** (`profiles.id`). Phase 28 CONTEXT/UI-SPEC가 확정했고 28이 "Phase 27 검색 작가 결과가 이 URL로 이동"을 명시했다. PLAN에서 이 경로를 명시한다. 28 구현 전에는 링크가 404일 수 있어 구현 순서는 28 → 27 또는 같은 웨이브.
- 최근 검색어: 비로그인 포함 → 저장 위치(로컬 vs 계정) 세부는 UI-SPEC/plan에서 정한다(기본안: 브라우저 `localStorage`, 로그인 시 동기화는 범위 밖).
- 헤더 검색 진입은 Phase 3 독자 헤더(`components/layout/site-header.tsx`, `components/reader/reader-header-frame.tsx`)를 확장.
- 장르는 `lib/works/genres.ts`의 8종 고정 값.
- 라우트 후보: `/search?q=...&tab=all|works|tags|authors` (plan에서 확정).

## 범위 밖

자동완성, 오타 교정 UI, 검색 결과 정렬 옵션, 작가 알림 구독(28), 형태소 분석, 개인화 추천.
