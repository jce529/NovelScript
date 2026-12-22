---
phase: 27-reader-search
verified: 2026-12-12
status: passed
updated: 2026-12-22
requirements: [SEARCH-01, SEARCH-02, SEARCH-03, SEARCH-04]
plans_complete: 6/6
branch: refs/heads/claude/phase27-search-443e26
---

# Phase 27 검증 — 독자 검색

## 결론

> **2026-12-22 갱신:**
> - 사용자 검증은 2026-12-12에 끝났다(로그인 화면 포함, 아래 "브라우저 확인 — 로그인" 절). master 병합은 2026-12-13이다.
> - 0058은 2026-12-14에 공유 DB에 적용됐다(`record_search_query` 존재 확인).
> - 아래 "사람 확인 대기"의 키보드·스크린리더 세부와 20개 초과 더보기는 막는 항목이 아니라 남은 확인으로 둔다.

27-01~06 코드 완료(SUMMARY 6개). 단위·실DB 테스트 통과, 일회용 DB 브라우저 확인에서 비로그인 독자 경로는 모두 기대대로 동작했다. **로그인이 필요한 화면(스튜디오 태그 편집, 관리자 검색어 운영)의 브라우저 확인은 사용자 몫으로 남았다.** 공유 DB에는 0058을 적용하지 않았다.

## 요구사항 판정

| ID | 내용 | 판정 | 근거 |
|---|---|---|---|
| SEARCH-01 | 헤더 검색 → 작품·태그·작가 검색, 자동완성 없음, 공개 작품만 | 충족(코드·DB·브라우저) | 0058 공개 RPC + DB 테스트(비공개·초안·블라인드·삭제·공개 회차 0편 배제), `/search` 결과, 헤더 입력(자동완성 요청 없음) |
| SEARCH-02 | 최근(개별·전체 삭제) / 추천(운영·인기, 비율 운영 설정) 분리 | 충족(코드·브라우저 일부), 관리자 화면은 UAT 대기 | 헤더 패널에 `uat회귀 운영`·`uat인기 인기` 표시, localStorage `ns.recent-searches` 저장 확인, `/admin/search`(D-05 숨김 포함) 단위 73건 |
| SEARCH-03 | 전체·작품·태그·작가 탭, 작품 → 상세, 작가 → `/author/{id}` | 충족(브라우저) | 4탭 건수·태그 필터·작가 탭(`작가 페이지 ›`) 렌더 확인 |
| SEARCH-04 | 결과 없음 안내 + 다음 행동 버튼(자동 이동 없음) | 충족(브라우저) | `zzzz없는말` → 안내 + `랭킹 보러 가기`·`검색어 지우기`, 1글자 → `검색어는 2글자 이상 입력해 주세요.` |

## 자동 검증

- 실DB(일회용 `anzafn…`, 공유 `ymudwg…`와 다름 확인): `node --env-file=<.env.disposable> tests/author/verify-vitest-count.mjs --project db tests/search/search.database.test.ts` → passed=10 failed=0 pending=0. 0058 적용·재적용(멱등) 완료.
- 단위(검색 관련 10파일): passed=186 failed=0 pending=0. 27-04 수정 후 `search-page.test.ts` 23/23.
- 전체 unit 프로젝트: 3750 passed / 6 failed. 실패 6건은 이 phase 이전부터 있던 것(`tests/reader/work-detail-shell.test.ts` 4, `tests/world-tree/entrypoints.test.ts` 2 — Phase 28이 `getPublicWorkAuthor`를 추가하며 두 테스트의 `@/lib/works/actions` mock을 갱신하지 않음). 이 브랜치는 해당 파일을 수정하지 않았다(27-04가 work-detail-shell의 단언 1개만 `/search` 링크로 바꿈).
- `tsc --noEmit`: 오류 0.

## 교차 검증 (작성자 Claude → 검증 GPT)

agy `gemini-4-argon-*` 모델 ID가 현재 agy 목록에 없어(Neon·Carbon·Hydrogen만 표시) 라우팅 규칙의 agy 폴백대로 Codex `gpt-6-sol`(high)로 검증했다. 로그 `model: gpt-6-sol` 확인.

| 범위 | 결과 | 조치 |
|---|---|---|
| 27-01 (0058) | BLOCKER 1, WARNING 2 | 개인정보 판정 우회(`010·1234·5678`, 전각 숫자 등) 수정 `27aef7a`. 경고 2건은 아래 남은 이슈 |
| 27-02·03·05·06 | BLOCKER 2, WARNING 1 | 필명 NULL 작품 때문에 검색 전체 실패, 추천어 중복 제거 기준 오류, U+200B·`# tag` 정규화 불일치 수정 `d2e9821` |
| 27-04 | BLOCKER 1, WARNING 4 | 누적 작품 페이지가 RPC 상한 50에서 잘리고 25페이지 이후에도 더보기가 남던 문제 수정 `46ca7cc`(50개 단위 분할 조회, 회귀 테스트 3건). 경고는 남은 이슈 4·8 |

## 브라우저 확인 (일회용 DB + `next dev --webpack` 3127, 비로그인)

통과:
1. `/search?q=테스트` — 작품 9건, 필명 없는 작가는 `작가`로 표시(교차 검증 BLOCKER 수정 확인).
2. `/search?q=uat` — 전체 탭 작품 2·태그 2, 태그 일치 작품 노출, `<mark>` 강조.
3. `/search?tag=uat회귀` — `#uat회귀 태그 작품`, 정확 일치 2건, 탭 숨김.
4. `/search?q=mcp&tab=authors` — 작가 2명, 이니셜 아바타, `작품 N편`, `작가 페이지 ›`.
5. 결과 없음·1글자 상태 문구와 버튼.
6. 헤더 입력 포커스 → 최근/추천 패널, 추천 `uat회귀(운영)`·`uat인기(인기)`.
7. 헤더 입력 Enter → `/search?q=uat로그확인` 이동, 최근 검색어 저장, `search_queries` 1행. 이후 탭 전환·새로고침에도 1행 유지(로그 중복 없음).
8. 360px: 페이지 가로 스크롤 없음(scrollWidth 360), 모바일 헤더 검색 아이콘.
9. 비로그인 `/admin/search` → 404.

UAT용으로 일회용 DB에 넣은 데이터: `work_tags`(`uat회귀`·`uat판타지`, `mcp read A/B`), `search_featured_terms`(`uat회귀`), `search_queries`(`uat인기`×3, `uat로그확인`×1). 로그인 확인에서 추가: `search_featured_terms`(`uat추가어`), `search_hidden_terms`(`uat인기`), `search_settings.featured_slots=1`, 로그인 계정 필명 `uat27작가`·초안 작품 1개와 태그 2개, `admin_users` 임시 행(회수됨).

## 브라우저 확인 — 로그인 (2026-12-12, 사용자 로그인 세션, 일회용 DB)

사용자 승인으로 일회용 DB에서만 로그인 계정에 `admin_users` 권한을 임시 부여(확인 후 `revoked_at` 처리, 기록 id `af600b9e…`)하고, `작가 시작하기`로 필명 `uat27작가`·초안 작품 `uat27 태그 테스트 작품`(`3a9ad603…`)을 만들어 확인했다.

통과:
1. `/admin/search` 진입(권한 부여 전에는 404). 선정어 `uat추가어` 추가 → 목록·미리보기 반영, `위로` 이동 → DB position 반영·`순서를 바꿨어요.` 알림.
2. 인기어 `uat인기` `추천에서 숨기기` → 상태 `숨김`·`숨김 해제` 버튼, 미리보기와 독자 `/search` 추천 패널에서 즉시 제외, `list_popular_search_terms` 0건.
3. 비율 `운영 1 : 인기 4` 저장 → `search_settings.featured_slots=1`, 독자 패널은 운영 1 + (인기 0건이라) 운영 선정어로 채움.
4. `/studio/{id}/settings` 섹션 순서 연재 상태 → 태그, 안내 `발행한 작품의 태그만 독자 검색에 노출돼요.`
5. `#Fantasy` → `fantasy`, `uat태그` 추가, `a b` → `태그에는 공백과 기호를 쓸 수 없어요.`, `FANTASY` → `이미 추가한 태그예요.`, 저장 → DB `fantasy(1)`·`uat태그(2)`, `태그를 저장했어요.`, 저장 버튼 다시 비활성.
6. 초안 작품 태그는 `/search?tag=uat태그`에서 0건(`이 태그가 붙은 공개 작품이 아직 없어요.`).

발견 → 수정(`a7aef0b`, bug-plan → bug-execute, 사용자 확인 후 bug-complete → `.planning/fixed/27-01·27-02`):
- BUG-01: 관리자 화면에서 이동·숨김 후 포커스가 `body`로 빠짐 → transition 종료 후 포커스 적용. 재확인: 이동(가장자리 포함)·숨김/해제·삭제·추가 후 포커스가 기대 버튼/입력창에 남음.
- BUG-02: 태그 저장 성공 뒤에도 `이미 추가한 태그예요.`가 남음 → 저장 성공 시 초기화. 재확인: 저장 후 `role=alert` 0개.

## 후속 수정 (2026-12-13, 사용자 요청 "병렬로 진행")

| 커밋 | 내용 | 확인 |
|---|---|---|
| `551c40f` | 검색어 운영 링크를 `components/admin/admin-nav.tsx`(관리자 레이아웃 메뉴) 1곳으로 이동, `app/admin/page.tsx`는 Phase 27 이전 상태로 복원 | unit 77/77, `git diff 9f02443 -- app/admin/page.tsx` 0줄 |
| `9cf7bd5` | 데스크톱 빈 `q` 본문 입력 숨김(`md:hidden`), 모바일 태그 화면 빈 입력 추가, `SiteHeader`를 `app/search/layout.tsx`로 이동(오류·로딩 중 헤더 유지) | 브라우저: 1024px 입력 1개(헤더)+패널, 360px 빈 `q` 본문 입력 자동 포커스+패널, 360px `?tag=uat회귀` 빈 입력+작품 2, 가로 스크롤 없음. 오류 화면은 Next 16 문서(error.js는 같은 세그먼트 layout을 감싸지 않음)로 구조 확인, 강제 오류 재현은 안 함 |
| `4d06949` | 인기 점수를 후보 작품만 계산, 전역 최댓값은 `search_public_work_baseline()` 별도 집계, `get_search_counts`도 후보 기준 | 일회용 DB 재적용, DB 11/11(신규: 0033 helper·0057 점수와 1:1 비교). 합성 3000작품: search 135→~28ms, tag 131→~23ms, counts 67→~5ms |
| `513a431` | Codex 재검토(gpt-6-sol high, `VERDICT: ISSUES`, BLOCKER 0) WARNING·NIT 반영: 데스크톱 빈 검색 화면 Esc/최근 삭제 후 포커스를 헤더 입력으로, 관리자 메뉴 `focus-visible` 링 | 브라우저: 칩에서 Esc → 헤더 `input[name=q]` 포커스 |

재검토 WARNING 중 반영하지 않은 것: `SiteHeader`가 layout에 있어 헤더 자체 렌더 오류는 `/search` error.tsx가 아니라 상위(전역) 오류로 간다 — 관리자 등 다른 레이아웃과 같은 구조라 유지.

## 브라우저 확인 — 로그인 후속 (2026-12-13, 360px)

임시 관리자 권한(`admin_users` `92f85f43…`)을 일회용 DB에서 부여하고 확인 직후 회수(유효 0).

| 항목 | 결과 |
|---|---|
| `/admin/search` 360px | 가로 스크롤 없음(scrollWidth 360), 넘치는 요소 0, 44px 미만 버튼·링크 0, 관리자 메뉴 `신고 관리`·`검색어 운영`(현재 `aria-current=page`) |
| 스튜디오 설정 태그 360px | 가로 스크롤 없음, 칩 4개 두 줄 줄바꿈, 칩 제거·추가·저장 버튼 44px |
| 태그 저장 실패 | 서버 액션 요청을 브라우저에서 차단 → 토스트 `태그를 저장하지 못했어요. 다시 시도해 주세요.`, 편집 중 칩 4개(새 `uat실패` 포함) 유지, DB 태그는 3개 그대로 |

## 사람 확인 대기 (pending)

- 키보드·스크린리더: 패널 Esc·바깥 클릭 닫기, 최근 항목 삭제 후 포커스, 더보기 후 포커스·aria-live, reduced-motion 스켈레톤, 오류 재시도.
- 작품 결과 20개 초과 `더 보기`(일회용 DB에 데이터 부족).

## 남은 이슈

1. **인기 점수 계산 비용**(`4d06949`로 완화): 점수는 후보 작품만 계산한다. 전역 최댓값 집계는 여전히 호출마다 공개 회차 전체를 한 번 훑고, 공개 조건이 0033 helper 밖 두 곳에 인라인돼 있다(DB 테스트가 불일치를 잡음).
2. **인기어 조작**: `record_search_query`는 익명 호출 가능·속도 제한 없음. 같은 검색어 3회로 인기어 진입 가능. 완화책은 관리자 숨김(D-05)뿐이고 재사용 가능한 rate-limit 헬퍼가 코드베이스에 없다.
3. ~~`app/admin/page.tsx` 병합 충돌~~ — `551c40f`로 해소. 대신 `app/admin/layout.tsx`에 `<AdminNav />` 1줄이 추가돼 있다.
4. **UI-SPEC과 다른 점**: 작가 행 `대표작` 미표시(RPC가 대표작을 반환하지 않음). 나머지 두 건은 `9cf7bd5`로 해소.
5. **기존 실패 테스트 6건**(Phase 28 mock 누락) — 이 phase 범위 밖.
6. **워크트리 dev 서버**: `node_modules` junction 때문에 Turbopack이 실패해 `--webpack`으로 실행했다.
7. ~~공유 DB 0058 미적용~~: 2026-12-14에 적용했다.
8. ~~라우트 오류 화면에서 헤더 사라짐~~ — `9cf7bd5`로 해소(구조 확인, 강제 오류 재현은 안 함).
