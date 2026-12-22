---
phase: 11-byok-ux
plan: "12"
subsystem: verification
tags: [uat, checkpoint, byok, live-db, browser]
provides: ["Phase 11 보완 코드의 실DB 회귀·UAT 증거와 사용자 승인"]
requirements-completed: [PROV-06, BYOK-05, BYOK-06, BYOK-07, BYOK-08, BYOK-09, COST-02]
completed: 2026-12-22
---

# Phase 11 Plan 12: 최종 체크포인트 Summary

2026-12-22 실행했고 같은 날 사용자가 승인했다. 항목별 근거는 `11-VALIDATION.md` "11-12 실행 결과"에 있다.

## 결과
- 일회용 DB 회귀 61/61, skip 0: 0원 사용은 원장 0행·usage 1행, 양수 비용은 1회 차감, 동시 요청 1회 차감, 실패 시 롤백, 과거 이력 보존.
- 남은 UAT를 모두 확인했다. 최종 판정은 `11-08-SUMMARY.md` 표를 본다.
- 병합본 `c4f662c` 기준 unit 4644/4644, `tsc` 통과.
- 실패 안내는 "우리 서비스 문제"와 "등록한 키 쪽 문제"로 나뉜다(`41f9398`, 2026-12-22 사용자 결정).

## 발견해 고친 버그
- BUG-05 재생성 모달 동의 카드의 초기 포커스·`role=alert` 누락: `c9b4e16`.
- BUG-06 서비스 키가 없는 제공자에도 서비스 키 대체를 권함: `79ece7d`.
- 새 '대체 후보 없음' 카드는 375px에서 따로 확인하지 않았다.

## 승인 때 남아 있던 것 (사용자에게 알린 뒤 승인받음)
- 실제 제공자 라이브 프로브(`scripts/verify-byok-live.mjs`)는 다시 실행하지 않았다. `.env.local`이 필요해 사용자가 실행한다. 마지막 통과는 2026-09-30.
- 한도 초과·잔액 소진·장애 화면은 로컬 가짜 제공자로 확인했다. 실제 벤더의 그 응답은 보지 못했다.
- 저장소 전체 lint는 이 phase 밖 기존 파일 때문에 실패한다: `components/moderation/suspension-notice.tsx`, `tests/author/subscriptions.test.ts`(오류), `scripts/flow-spine.mjs` 등(경고).
