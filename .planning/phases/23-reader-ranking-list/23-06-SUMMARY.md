---
phase: 23-reader-ranking-list
plan: "06"
subsystem: ui
tags: [human-verify, browser]
requires: [23-05]
requirements-completed: [RANK-01, RANK-02, RANK-03, RANK-04]
completed: 2026-12-14
---

# 23-06 SUMMARY — 브라우저 사람 확인

- 환경: 이 worktree 코드를 포트 3123 + 일회용 DB(anzafn)로 실행. 공유 DB 미사용.
- 에이전트 사전 확인: `/ranking` 데스크톱·375px 3열, `sub=completed`(연재 `완결만` 잠금·빈 상태), `sub=hall`(준비 셸), 콘솔 오류 0. 카드 확인용으로 이번 주 weekly 스냅샷에 공개 작품 30개 표시용 행을 넣었다(다음 `ranking_refresh_all` 실행 시 덮어씀).
- **사용자 판정: 2026-12-14 "검증 끝"** — 데스크톱·375px 화면, 셀렉트·서브 행·더보기·홈 `더보기 ›` 확인 승인.
- 남은 것: Phase 21 연재 목록의 같은 `profiles(pen_name)` 임베드 문제(별도 버그), read-boundary 카탈로그 Phase 22·29 병합 시 합치기, 공유 DB 0052~0056 → 0062 적용과 pg_cron 설정(`23-USER-SETUP.md`, 사용자).
