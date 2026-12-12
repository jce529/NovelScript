---
phase: 27-reader-search
plan: "01"
subsystem: database
tags: [search, pg_trgm, rls, supabase, admin]
requirements: [SEARCH-01, SEARCH-02, SEARCH-03]
dependency_graph:
  requires: [0033 world_work_reader_visible, 0006 admin_users, 0008 user_can_write, 0056 serial_status, 0057 popularity contract]
  provides: [work_tags, search_queries, search_featured_terms, search_settings, search_hidden_terms, search RPCs]
  affects: [27-02, 27-04, 27-05, 27-06]
tech-stack:
  added: [pg_trgm (schema extensions)]
  patterns: [SECURITY DEFINER + search_path '' + explicit REVOKE/GRANT, isolated-schema rollback DB test]
key-files:
  created:
    - supabase/migrations/0058_reader_search.sql
    - tests/search/search.database.test.ts
  modified: []
decisions:
  - "D-05 채택분 구현: search_hidden_terms + set_search_term_hidden + list_search_term_moderation, 숨김어는 list_popular_search_terms에서 즉시 제외"
  - "관리자 RPC는 활성 admin_users(+프로필 미삭제)를 매번 재검사하고, 신뢰된 service_role 호출도 허용(27-06이 세션 클라이언트·ctx.admin 어느 쪽이든 사용 가능)"
  - "인기 점수는 0057 list_public_author_works와 동일한 식을 내부 함수 search_public_work_scores()로 옮겨 재사용(0057은 인라인 CTE라 호출 가능한 함수가 없었음)"
  - "검색어 로그는 lower(정규화 term)만 저장, 2~50자 밖·제어문자·개인정보 패턴은 record_search_query가 false로 거부(기록 없음)"
  - "숨김어도 로그 기록은 계속(해제 시 실제 횟수 복원), 노출만 차단"
metrics:
  completed: 2026-12-12
  tasks: 2
  files: 2
---

# Phase 27 Plan 01: 독자 검색 DB 경계 Summary

`0058_reader_search.sql` 하나로 pg_trgm 검색 스키마, work_tags 소유자 전용 원자 교체, 개인정보 없는 검색 로그와 7일 인기어 집계, 관리자 전용 추천어·비율·숨김어 RPC를 만들었고, 모든 공개 조회는 `world_work_reader_visible`과 0057 인기 점수 계약을 재사용한다.

## 실DB 검증

- 명령: `node --env-file=D:/MyProject/NovelScript/.env.disposable tests/author/verify-vitest-count.mjs --project db tests/search/search.database.test.ts`
- 결과: **passed=10 failed=0 pending=0 todo=0**, `tests/search/search.database.test.ts: collected=10`
- 대상: 일회용 Supabase `anzafn…` (공유 `ymudwg…` 아님을 스크립트·테스트 양쪽에서 확인).
- 0058 적용: `scripts/apply-pending-migrations.mjs --env-file …/.env.disposable --expect-ref anzafn --from 0058 --to 0058` dry-run 후 `--execute`. 재적용 1회로 멱등성 확인(두 번 모두 ✓). 적용 후 anon 역할로 공개 RPC 스모크(롤백 트랜잭션).
- **공유 DB(`ymudwg…`)에는 아무것도 적용·접속하지 않았다.**
- 테스트는 실행마다 고유 스키마에 0001~0058 필요 마이그레이션을 다시 적용하고 바깥 트랜잭션을 항상 롤백한다(public 스키마 쓰기 없음). 픽스처는 1회 시드 + 테스트별 savepoint.

## 생성한 RPC 시그니처 (다른 plan이 이 이름에 의존)

공개(anon, authenticated):
- `search_public_works(p_query text, p_offset integer default 0, p_limit integer default 20)` → `id, title, synopsis, cover_image_url, genre, serial_status, author_id, pen_name, tags text[], created_at, latest_published_at, chapter_count, total_views, like_count, ctr, popularity_score, match_group` (1=제목, 2=태그만; 정렬 match_group, score DESC, created_at DESC, id; limit ≤50)
- `list_public_works_by_tag(p_tag text, p_offset integer default 0, p_limit integer default 20)` → 위와 같은 열(match_group 제외), 정규화 후 정확 일치
- `search_public_tags(p_query text, p_limit integer default 10)` → `tag, work_count` (정확 일치 우선, 작품 수 DESC, tag; ≤50)
- `search_public_authors(p_query text, p_limit integer default 5)` → `author_id, pen_name, pen_name_bio, work_count` (필명 부분일치, 앞부분 일치 우선 → 공개 작품 수 DESC → 필명; ≤50)
- `get_search_counts(p_query text)` → `work_count, tag_count, author_count` (bigint, 정확한 수)
- `record_search_query(p_term text)` → boolean (기록했으면 true)
- `list_popular_search_terms(p_limit integer default 5)` → `term, search_count` (7일, ≥3회, 개인정보·숨김어 제외, count DESC·term ASC; ≤20)

작가(authenticated, 작품 소유자만):
- `replace_work_tags(p_work_id uuid, p_tags text[])` → text[] (정규화된 최종 태그, 최대 10, 전체 교체)

관리자(authenticated 활성 관리자 또는 service_role):
- `save_search_featured_slots(p_slots integer)` → integer (0~5)
- `add_search_featured_term(p_term text)` / `move_search_featured_term(p_term text, p_direction text)` ('up'|'down') / `delete_search_featured_term(p_term text)` → `term, "position"` 전체 목록
- `set_search_term_hidden(p_term text, p_hidden boolean)` → boolean
- `list_search_term_moderation(p_limit integer default 50)` → `term, search_count, hidden, hidden_at` (7일 ≥3 후보 + 숨긴 검색어 전체; ≤200)

직접 읽기(anon, authenticated SELECT만): `work_tags`(RLS: 공개 작품 또는 본인 작품), `search_featured_terms(term, position, created_at)`, `search_settings(id, featured_slots, updated_at)`.
API 접근 없음: `search_queries`, `search_hidden_terms`. 내부 헬퍼(실행 권한 없음): `search_normalize_term`, `search_normalize_tag`, `search_term_is_sensitive`, `search_safe_term`, `search_like_pattern`, `search_assert_admin`, `search_public_work_scores`.

오류 코드(메시지): `invalid_query`, `invalid_tag`, `too_many_tags`, `work_not_found`, `write_access_denied`, `admin_required`, `invalid_slots`, `invalid_term`, `duplicate_term`, `too_many_terms`, `term_not_found`, `invalid_direction`.

## 정규화 규칙(DB 재검사)

- 검색어: Unicode 공백(전각 포함) 연속 → 1칸, trim, 앞 `#` 1개 제거, 다시 trim. DB는 자르지 않고 2~50자 밖·제어문자면 거부. `%`·`_`·`\`는 이스케이프해 문자 그대로 검색, 동적 SQL 없음.
- 태그: 위 정규화 + 소문자, `^[0-9a-z_가-힣ㄱ-ㅎㅏ-ㅣ]{1,20}$`.
- 추천어: 위 정규화(공백 허용), 2~20자, 소문자 비교 중복 금지, 최대 20개.
- 개인정보 패턴: 이메일, 구분자(`-. ()/`) 제거 후 9자리 이상 숫자(전화·주민번호), 주민번호 형태.

## EXPLAIN (2글자 질의)

`enable_seqscan=off` 픽스처에서:
- 3글자 `'%달빛 아%'`: `Bitmap Index Scan on works_title_trgm_idx` cost 5.63 — 인덱스로 가지치기.
- 2글자 `'%달빛%'`: 같은 인덱스를 타지만 cost 1224.58 — 트라이그램이 추출되지 않아 인덱스 전체를 훑는다(가지치기 없음).
- 결론: 2글자는 사실상 전체 스캔. 다만 작품 검색은 인기 점수를 위해 어차피 전체 공개 후보를 계산하므로 별도 짧은 질의 경로는 두지 않고 limit ≤50 상한만 둔다. 데이터가 커지면 점수 사전 집계(머티리얼라이즈드 뷰 등)가 먼저 필요하다.

## Deviations from Plan

1. **[Rule 3 - Blocking] 워크트리에 node_modules 없음** — `node_modules`를 메인 저장소로 잇는 디렉터리 junction을 만들었다(gitignore 대상, 커밋 없음). 이후 plan도 같은 워크트리에서 사용 가능.
2. **[계획 구조] Task 1·2를 한 GREEN 커밋으로** — 두 task가 같은 두 파일을 수정하므로 RED 테스트 커밋(`d492c03`, 0058 파일 부재로 suite 실패 확인) 뒤 마이그레이션 전체를 한 `feat` 커밋(`c1608a2`)으로 냈다.
3. **[재사용] 인기 점수 함수** — 0057에 호출 가능한 점수 함수가 없어(인라인 CTE) 같은 식을 `search_public_work_scores()`로 옮겼다. 테스트가 `list_public_author_works(...,'popular')` 점수와 1:1 일치를 확인한다. 0057은 수정하지 않았다.
4. **[테스트 헬퍼]** postgres.js가 다중 문장 결과에서 유틸리티 명령 결과를 합쳐 위치가 어긋나므로, 역할 전환과 질의를 한 왕복에 보내고 마지막 결과만 쓰도록 했다.

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: abuse | 0058_reader_search.sql | `record_search_query`는 anon 실행 가능하고 신원을 저장하지 않으므로 DB 단에서 속도 제한이 없다. 인기어 조작은 3회 기준·관리자 숨김으로만 완화된다 — 27-02 서버 액션 쪽 속도 제한 검토 필요. |

## Known Stubs

없음.

## TDD Gate Compliance

RED `test(27-01)` d492c03 → GREEN `feat(27-01)` c1608a2. REFACTOR 없음.

## Self-Check: PASSED

- FOUND: supabase/migrations/0058_reader_search.sql
- FOUND: tests/search/search.database.test.ts
- FOUND: d492c03, c1608a2

## 교차 검증 (2026-12-12, Codex `gpt-6-sol` high — agy `gemini-4-argon-high` 모델 ID 없음으로 폴백)

- **BLOCKER (수정 완료):** `search_term_is_sensitive`가 일부 구분자만 지워 `010·1234·5678`, `900101·1234567`, 전각 숫자, `_` 구분이 개인정보 차단을 통과했다. 전각 숫자를 ASCII로 바꾸고 숫자가 아닌 문자를 모두 지운 뒤 9자리 이상이면 차단하도록 바꿨다. DB 테스트에 4건 추가, 재실행 passed=10 failed=0 pending=0. 일회용 DB(`anzafn…`)에 0058 재적용(멱등).
- **WARNING (미해결, 기록):** `search_public_works`가 호출마다 공개 작품 전체의 인기 점수를 계산한다(점수 정규화가 전역 max 기준이라 계약상 전체 계산 필요). 익명 반복 호출 시 비용이 크다 — 작품 수가 늘면 점수 캐시(물질화 뷰 등)가 필요하다.
- **WARNING (미해결, 기록):** `record_search_query`는 익명 호출 가능하고 속도 제한이 없어, 같은 안전한 검색어를 3번 넣으면 인기어에 오를 수 있다. 현재 완화책은 관리자 숨김(D-05)뿐이다. 코드베이스에 재사용 가능한 rate-limit 헬퍼가 없다(27-02 확인).
