---
phase: 23-reader-ranking-list
plan: "02"
subsystem: reader-ranking
tags: [ranking, snapshot, url-contract, supabase]
requires: []
provides:
  - lib/reader/ranking.ts (URL 정규화·href·정렬 열·기간 라벨·SQL 상수 사본)
  - lib/discovery/ranking-list.ts (listRankingSnapshot)
affects: [23-04, 23-05]
tech-stack:
  added: []
  patterns: [fake Supabase 체이너블 단위 테스트, 스냅샷 읽기 전용(점수 재계산 없음)]
key-files:
  created:
    - lib/reader/ranking.ts
    - lib/discovery/ranking-list.ts
    - tests/ranking/ranking.test.ts
    - tests/ranking/ranking-list.test.ts
  modified: []
decisions:
  - "buildRankingHref(current, overrides): overrides가 있고 page 지정이 없으면 page를 지운다. 서브 이동은 buildRankingSubHref가 genre·period만 보존."
  - "DTO에 completionPercent/retentionPercent(0~100 정수)·rank·reachedReaders 제공, 오류는 throw, 상태는 emptyKind(snapshot-missing|empty)."
  - "sub=hall은 DB를 호출하지 않고 빈 결과 반환."
requirements-completed: [RANK-02, RANK-03, RANK-04]
completed: 2026-12-14
---

# Phase 23 Plan 02: 랭킹 URL·스냅샷 읽기 계약 Summary

URL 화이트리스트 정규화(page 1~5)와 최신 스냅샷 run 조회(100위·24개 누적, 지표→reached_readers→work_id 타이브레이크)를 서버 계약으로 제공한다.

## Tasks
1. ranking.ts + 단위 테스트 (16개) - f119613
2. ranking-list.ts + fake Supabase 단위 테스트 (10개) - 아래 두 번째 커밋

## Deviations from Plan
None - 계획대로 실행. ranking_snapshot_runs/entries 열 이름은 RESEARCH §1 기준(0062 파일 미확인).

## Verification
- vitest ranking.test.ts + ranking-list.test.ts: 26 passed
- npx tsc --noEmit: 오류 없음
- ranking.ts·ranking-list.ts에 computeTrendingScores 호출 없음

## Known Stubs
None.

## Open Issues
- `works!inner` PostgREST 임베드는 fake 테스트로만 검증됨. 일회용 DB에서 모호성/성능 확인 필요(RESEARCH A6, 2단계 조회 대체 가능).

## Self-Check: PASSED
