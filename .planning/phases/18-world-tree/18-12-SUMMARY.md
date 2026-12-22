---
phase: 18-world-tree
plan: "12"
subsystem: world-tree
tags: [world-tree, uat, database, browser, performance]
requires: ["18-11", "18-13", "18-14"]
provides:
  - "18-12 실DB·브라우저 검증 증거와 사용자 승인"
affects: []
key-files:
  created:
    - .planning/phases/18-world-tree/18-12-UAT-2026-12-22.md
  modified: []
requirements: [WTREE-01, WTREE-02, WTREE-03, WTREE-04, WTREE-05, WTREE-06, WTREE-07, WTREE-08, WTREE-10]
completed: 2026-12-22
---

# 18-12: 실DB·브라우저 검증

사용자 승인: 2026-12-22 ("DB 검사 끝나면 승인하고 완료 처리"). DB 검사가 모두 통과한 뒤 완료로 바꿨다.

## Task 1 — 실DB (일회용 DB, 2026-12-22, 실패 0·건너뜀 0)

| 파일 | 통과 |
|---|---|
| `tests/world-tree/eligibility.database.test.ts` | 20 |
| `tests/world-tree/branching.database.test.ts` (동시 실행 포함) | 18 |
| `tests/world-tree/timeline.database.test.ts` | 14 |
| `tests/world-tree/visibility.database.test.ts` | 23 |
| `tests/world-tree/view-count.database.test.ts` | 5 |
| `tests/viewer/view-count.test.ts`, `tests/discovery/public-read-rls.test.ts` | 7 |
| `tests/admin/blinding.database.test.ts` | 9 |
| 합계 | 96 |

파일을 나눠 실행했다. 연표·공개 범위·작가 본인 조회 제외는 첫 병렬 실행에서 준비 단계(beforeAll) 30초 제한을 넘어 본문이 실행되지 않았다. 연표·공개 범위는 임시 설정으로 준비 제한을 180초로 늘려 통과했고, 조회 제외는 따로 다시 돌려 통과했다. 저장소의 `vitest.config`는 바꾸지 않았으므로, 원격 DB가 느리면 같은 초과가 다시 날 수 있다.

## Task 2 — 브라우저·자동 검사

- 항목별 결과: `18-12-UAT-2026-12-22.md`, `.planning/gaps/2026-10-23-manual-gate-results.md`, `.planning/gaps/2026-10-19-disposable-uat-results.md`
- 성능(운영 빌드): 300노드 초기 12~23ms·선택 최대 3.3ms, 1000노드 초기 8~12ms·선택 최대 1.5ms. 페인트 시간은 제외한 값이다.
- 단위 테스트 4,645개, 운영 빌드(타입 검사 포함), 세계수 관련 코드 lint 통과. 저장소 전체 lint는 이번에 돌리지 않았고, Phase 28·29 파일 등에 알려진 오류가 남아 있다.

## 남은 관찰 (완료를 막지 않음)

- 관리자가 비소유 작품의 세계수를 전체로 보는 화면 경로가 없다(DB `get_world_tree`는 지원).
- 같은 연표를 두 탭에서 저장하면 나중 저장이 앞 저장을 덮는다.
- `create_purchase_order`에 가지 초안 검사가 없고, 로그아웃 상태 작가의 자기 조회는 조회수에 집계된다.
- 10-23의 React key 경고는 해소 여부를 확인하지 못했다.
- 공유 DB의 `[UAT]` 설정 문서·자식 작품은 삭제 표시로 정리했다(2026-12-22). 원작의 세계수 본체와 `1기`는 남겼다. 일회용 DB에는 `uat-wtree-*` 계정과 작품이 남아 있다.
