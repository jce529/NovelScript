---
phase: 10-byok
plan: "10"
subsystem: verification
tags: [uat, checkpoint, byok, live-db, browser]
provides: ["Reopen 보완(10-07~09)의 실DB·브라우저 증거와 사용자 승인"]
requirements-completed: [BYOK-01, BYOK-02, BYOK-03, BYOK-04, PROV-05]
completed: 2026-12-22
---

# Phase 10 Plan 10: 실DB·브라우저 체크포인트 Summary

2026-12-22 남은 확인을 실행했고 같은 날 사용자가 승인했다. 항목별 근거는 `10-VALIDATION.md` "10-10 실행 결과"에 있다.

## 결과
- 일회용 DB 회귀 61/61, skip 0. unit·`tsc` 통과(병합본 `c4f662c` 기준 unit 4644/4644).
- UAT 10(검증 실패 카드), UAT 11(등록·확인·삭제·피커 키보드): PASS.
- PROV-05: 서비스 키가 없는 모델은 비활성으로 보이고, 위조한 service 요청은 차감 없이 거부된다.

## 발견해 고친 버그
- BUG-02 키 삭제 뒤 "키를 등록했어요" 표시: `ae034c2`.
- BUG-01은 이미 `aa5ee95`로 고쳐져 있어 문서만 닫았다.

## 승인 때 남아 있던 것 (사용자에게 알린 뒤 승인받음)
- 실제 제공자 라이브 프로브(`scripts/verify-byok-live.mjs`)는 다시 실행하지 않았다. `.env.local`이 필요해 사용자가 실행한다. 마지막 통과는 2026-09-30.
- 한도 초과·잔액 소진·장애 화면은 로컬 가짜 제공자로 확인했다. 실제 벤더의 그 응답은 보지 못했다.
- 저장소 전체 lint는 이 phase 밖 기존 파일 때문에 실패한다: `components/moderation/suspension-notice.tsx`, `tests/author/subscriptions.test.ts`(오류), `scripts/flow-spine.mjs` 등(경고).
