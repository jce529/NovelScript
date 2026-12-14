---
phase: 22-reader-library-my-shelf
plan: 07
status: complete-pending-user-signoff
requirements: [LIB-01, LIB-02, LIB-03, LIB-04, LIB-05]
completed: 2026-12-14
---

# 22-07 전체 검증 SUMMARY

## 자동 검증 (2026-12-14)

| 항목 | 명령 | 결과 |
|---|---|---|
| 단위 | `node node_modules/vitest/vitest.mjs run` library-migration·library-reading·library-favorites·library-owned·library-subscriptions·library-pages·navigation·reader-header·subscriptions-notify·toggle-actions·mcp/migration-oauth-boundary | 11 files, 132 passed |
| DB(일회용 `anzafn…`) | `verify-vitest-count.mjs tests/reader/library.database.test.ts` | 12 passed / 0 failed / 0 skip |
| DB | `tests/reader/library-integration.database.test.ts` (신규, `092cef8`) | 10 passed / 0 failed / 0 skip |
| DB | `tests/mcp/read-boundary.database.test.ts` | 18 passed / 2 failed — 아래 참고 |
| 타입 | `tsc --noEmit` | 오류 0 |
| 린트 | phase 변경 파일 34개 `eslint --max-warnings 0` | 0 |
| 린트 | `npm run lint` 전체 | 실패: `tests/author/subscriptions.test.ts:30` `_table` 미사용 경고 1건(Phase 28 파일, 이 브랜치 미변경, 기존) |
| 빌드 | `next build --webpack` (일회용 env 주입) | 성공, `/library`·`/library/favorites`·`/library/subscriptions`·`/library/owned` 생성 |

- read-boundary 실패 2건은 0061과 무관: 같은 일회용 DB에 들어간 Phase 29 댓글 테이블·RPC, Phase 23 `ranking_snapshot_*`·`ranking_public_pen_names`가 카탈로그에 없고, `handle_new_user()`가 카탈로그에만 있다. Phase 22 객체 차이는 없음. 각 phase 병합 때 카탈로그에 등록해야 한다.
- 워크트리에서 Turbopack은 `node_modules` 정션 때문에 실행 불가 → 빌드·dev 모두 `--webpack` (Phase 21과 동일).
- 공유 DB(ymudwg)에는 아무것도 적용하지 않았다. 0061은 일회용 DB에만 있다.

## 브라우저 UAT (에이전트 수행, 일회용 DB dev 서버 3100 + webpack)

테스트 계정: 일회용 DB에 관리자 API로 만든 `p22-uat-1797228812677@example.test`(비밀번호 비공개, 세션 쿠키 주입). 시드: 이어 읽기 3·선호작 3·작품 구독 2(1개 꺼짐)·작가 구독 2(1개 꺼짐, 1개 필명 없음)·소장(작품 전체 영구·회차 영구·대여 만료).

| # | 항목 | 결과 |
|---|---|---|
| 1 | 비로그인 네 경로: 화면 안 로그인 안내, `next`에 경로·쿼리 보존(`/library/owned?own=owned`), 자동 이동 없음 | PASS |
| 2 | 헤더 `내서재` 활성·서브 행 4개 링크·현재 서브 행 표시 | PASS |
| 3 | 이어 읽기: 진도 바·`N화 읽는 중 · 총 M화`·완독 `다시 읽기`, 최근 읽은 순 | PASS |
| 4 | X 숨기기 → 행 제거 + `실행 취소` 토스트 → 실행 취소 시 복귀 | PASS |
| 5 | 선호작 정렬 칩 → URL `?sort=title`, `aria-pressed` 반영 | PASS |
| 6 | 선호작 `새 회차` 배지 | 시드상 대상 없음(읽은 작품은 마지막 공개 회차까지, 미독 작품 회차는 `published_at` 없음) — DB 통합 테스트로 검증 |
| 7 | 알림 구독: 꺼진 작품·작가 행 유지(`알림 꺼짐`), 필명 없는 작가는 링크 없이 `알 수 없는 작가` | PASS |
| 8 | 서재에서 작품 알림 끔 → 새로고침 유지 → 작품 상세 `알림 받기`, 상세에서 켬 → 서재 `알림 켜짐` | PASS |
| 9 | 소장함 `전체` 3개·`소장중` 2개(만료 대여 제외), `?own=owned` 유지 | PASS |
| 10 | 360px: 가로 넘침 없음, 44px 미만 터치 영역 없음 | PASS |
| 11 | 콘솔 오류 | 없음 |

미확인: 다크 모드·reduced motion·키보드 포커스 순서, 정지 계정 거부 화면(DB·단위 테스트로만 검증), 24개 초과 `더보기`(시드 부족, 단위 테스트로만).

## 남은 이슈 (후속)

- 소장함 `전체`에 대여 전용·만료 작품이 `소장중 회차 0개 · 읽기`로 보인다 → Phase 33(RENT)에서 정리.
- 소장한 회차가 모두 블라인드·비공개인 작품은 소장함에서 빠진다(22-03 리뷰 수정의 부수 동작).
- `toggleAuthorSubscription`(Phase 28)은 토글 커밋 후 `getAuthorStats` 실패 시 unavailable을 돌려 UI가 롤백될 수 있다(DB는 변경됨) — Phase 28 쪽 수정 필요.
- 0061 `toggle_work_subscriptions`에 `p_work_id is null` 사전 검사 없음(NIT, 현재 호출부는 null 불가).
- 작가 구독 DTO 매핑을 `lib/reader/library-subscriptions.ts`에 복제(Phase 28 매퍼 미export) — 28 쪽 변경 시 동기화 필요.
- `lib/reader/navigation.ts` 변경(library href·variant·활성 탭)은 Phase 23 브랜치와 병합 시 충돌 확인 필요(22-05-SUMMARY에 diff).
- read-boundary 카탈로그에 Phase 29·23 객체 등록은 각 phase 병합 때.
