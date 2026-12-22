---
phase: 03-reader-core-reading-loop-no-payment
plan: "19"
type: reopen-uat
recorded: 2026-12-22
status: approved
approved: 2026-12-22 (사용자, 터치 기기 → Phase 20 이관)
deferred: ["실제 터치 기기 → Phase 20"]
---

# Phase 3 Reopen UAT — 03-19 결과 기록

03-19 PLAN의 두 체크포인트(실DB 경계, 브라우저 독자 흐름) 결과를 모은다. 증거 출처는 세 가지다.

- **10-23 에이전트 기능 점검:** 일회용 DB와 3100 서버로 했다. `.planning/gaps/2026-10-23-manual-gate-results.md` "03-19 독자" 절에 있다.
- **12-22 사용자 실화면 점검:** 공유 DB와 next dev 3000으로 했다.
- **12-22 에이전트 측정:** 공유 DB와 3000 서버, 375px에서 했다. 실DB 테스트는 일회용 DB에서 돌렸다.

에이전트 점검은 사람 승인이 아니다. 아래 "판정"이 PASS여도 03-19 승인(approved)은 사용자가 따로 한다.

## Task 1 — 실DB 경계 (0024·0025)

- **마이그레이션:** 0024·0025는 2026-11-05에 공유 DB에 적용됐다. 일회용 DB에도 적용돼 있다.
- **2026-12-22 실행:** 일회용 DB(`env.disposable`, 공유 ref와 다름)에서 opt-in 플래그(`READING_STATE_DB_TEST=1`, `COMPLETION_DB_TEST=1`)를 켜고 실행했다.
  - `vitest run --project db tests/reader/reading-state.database.test.ts tests/reader/completion.database.test.ts tests/admin/blinding.database.test.ts`
    → **3 files, 47 passed, failed 0, skipped 0**
  - `vitest run tests/reader/reading-progress.test.ts tests/viewer/paid-lock.test.ts` → **2 files, 14 passed**
- **이 실행이 증명한 경계:** 테스트 이름 기준이다.
  - 익명 사용자는 두 RPC를 실행할 수 없다.
  - 다른 독자는 0행만 보고, 독자의 session id로도 쓸 수 없다.
  - 잠긴 유료·블라인드·비발행·삭제 회차는 거부되고, 소장한 유료 회차는 허용된다.
  - 연 뒤에 블라인드되면 이후 저장이 멈춘다.
  - 정지·삭제된 프로필은 기록할 수 없다.
  - 같은 세션을 동시에 중복으로 열어도 행 1개·세션 시계 1개가 된다.
  - 같은 샘플을 동시에 저장해도 활성 시간은 한 번만 더해진다.
  - 완독:
    - 소장이 회수되면 거부된다.
    - 끝까지 읽은 뒤 블라인드되거나 제재되면 거부된다.
    - 첫 완독 시각은 유지된다.

| 판정 | 근거 |
|---|---|
| PASS | 위 실행 결과, failed 0 / skipped 0 |

## Task 2 — 브라우저 독자 흐름

| # | 항목 | 결과 | 출처 |
|---|---|---|---|
| 1 | 홈: 헤더 2단 + 서브 행, 4구역, 배너 없음 | PASS | 12-22 에이전트 측정(375px)<br>• 헤더 56px 줄(로고·잔액·계정) + 44px 메인 탭(무료연재·유료연재·랭킹·내서재) + 44px 서브 행(전체·신작·인기·완결)<br>• 구역: 이어 읽기·주간 랭킹·루키 쿼터존·명예의 전당<br>• 배너 요소 없음, 가로 넘침 없음(scrollWidth 375)<br>• "더보기 ›"는 `/ranking`·`?sub=rookie`·`?sub=hall`로 연결됨. 랭킹 화면이 이후 phase에서 생겨서 "미구현 더보기 숨김" 조건이 더는 해당하지 않는다 |
| 2 | 작품 상세: 4탭, 집계 중 2개, 상단 신고, 10화·5페이지 묶음, 알림·선호작, 375px | PASS | 12-22 사용자<br>• 세계관 탭은 18-11 세계수가 대체했다. 가지가 없으면 "준비 중"으로 보이게 했다(사용자 결정 A, 18 BUG-03)<br>• 리뷰 탭은 준비 중<br>• 페이지 묶음 이동 방식과 입력 위치는 사용자 요청으로 수정됨 |
| 3 | 뷰어: 탭 토글, 선택·드래그 미토글, 목차·팝오버 유지, ESC·포커스 복귀, 첫 화 이전 흐림 | PASS | 12-22 사용자. 다음화 버튼 디자인은 사용자 요청으로 이전화와 같게 수정됨 |
| 4 | 설정 5항목, 새로고침 후 cookie 유지, 뷰어 밖은 불변 | PASS | 10-23 에이전트(`ns_viewer` cookie) |
| 4 | OS 시스템 다크 전환 | PASS | 12-22 사용자 |
| 5 | 다시 들어왔을 때 위치 복원(회차 A→B→뒤로, 목차 이동, 여백 변경 포함) | PASS | 12-22 사용자. DB 진도 저장 06:04 |
| 5 | 실제 scroll root·ratio | PASS | 12-22 에이전트 측정(375×812)<br>• scroll root는 `window`(`document.scrollingElement`). `main`은 `overflow-y: visible`이고 스크롤되지 않는다<br>• 본문 `[data-viewer-body]`는 평문 텍스트 노드뿐이다(자식 요소 0개, 3,840자)<br>• bodyTop 32, bodyHeight 6208, viewport 812<br>• 50% 위치로 이동 → DB `scroll_ratio` 0.5000<br>• 새로고침 → 화면 ratio 0.5로 복원 |
| 5 | 진도 저장 0건: 게스트, 숨김 탭, 잠긴 회차 | PASS | 게스트는 10-23. 숨김 탭(직후 keepalive 1건, 이후 0건)과 잠긴 회차(0건)는 12-22 에이전트가 네트워크로 확인 |
| 5 | 120초 유휴 시 활성 시간 정지, 5초 저장, pagehide keepalive | PASS | 12-22 에이전트<br>• 21.0초 → 141.0초에서 정지 후 저장 끊김<br>• 떠날 때 keepalive 1건 |
| 5 | 블라인드 회차 진도 저장 0건 | PASS(DB) | 브라우저에서는 관찰하지 못했다(공유 DB에 블라인드 회차 없음). 서버가 저장을 거부하는 것은 Task 1 테스트("rejects … blinded", "a blind after open stops further saves")로 확인했다 |
| 6 | 끝까지 내렸지만 시간 부족이면 미완료, 기준을 채우면 완료 한 번 | PASS | 12-22 에이전트<br>• 새로고침 뒤 끝까지 내렸을 때: max 1.0, end_visible 9.1초, 이번 방문 활성 시간이 96초 미만 → `completed_at` null<br>• 같은 방문에서 96초를 넘긴 08:26:51에 `completed_at`이 한 번 기록됨<br>• 판정은 이번 방문 기준(0025 `complete_chapter`) |
| 6 | 마지막 화: 안내 다이얼로그, 구독 켜기, 이미 구독 중이면 해제 안 함 | PASS | 10-23 에이전트 |
| 7 | 헤더 +, 상세·뷰어 소장 잔액 부족이 같은 충전 모달로 열림 | PASS | 10-23 에이전트 |
| 7 | 충전 뒤 새로고침 없이 잔액 반영 | PASS | 12-22 사용자 테스트 결제(40 → 140). 지급은 로컬에서 웹훅을 다시 보내 처리했고, 실제 웹훅 경로는 05-07 소유 |
| — | 실제 터치 기기 | **Phase 20으로 이관** | 2026-12-22 사용자 결정. Phase 20 최종 모바일 실기기 확인에서 본다 |

## 점검 중 수정 (2026-12-22, 사용자 요청)

- 뷰어 다음화 버튼 디자인을 이전화와 같게 했다. 관리자 조치 버튼의 글자 쏠림도 고쳤다.
- 작품 상세 회차 페이지 이동을 1페이지 단위로 바꾸고, 페이지 입력을 오른쪽 끝으로 옮겼다. 빈칸으로 이동하면 아무 일도 하지 않는다.
- 회차 탭 가격 표시를 넣었다(무료 / 소장 / N토큰). 21 BUG-02 `published_at` 보정(0069)도 했다.

## 판정

- Task 1: PASS
- Task 2: 실제 터치 기기 1건을 빼고 PASS
- **2026-12-22 사용자 승인(approved).** 터치 기기 항목은 Phase 20으로 넘겼다.
