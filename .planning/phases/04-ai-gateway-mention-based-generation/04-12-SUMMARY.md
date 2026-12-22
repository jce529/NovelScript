---
phase: 04-ai-gateway-mention-based-generation
plan: "12"
subsystem: verification
tags: [uat, checkpoint, ai-panel, wallet-gauge, rls]
provides: ["Reopen 보완(04-07~11)의 실DB·브라우저 증거와 사용자 승인"]
requirements-completed: [EDIT-03, EDIT-04]
completed: 2026-12-22
---

# Phase 4 Plan 12: 실DB·브라우저 체크포인트 Summary

2026-12-22 전 항목을 확인했고 같은 날 사용자가 승인했다. 항목별 근거는 `04-HUMAN-UAT.md` "04-12 체크포인트"에 있다.

## 결과
- 0026 RLS: 일회용 DB 5/5. 전체 unit 4644/4644, `tsc` 통과.
- 자유형 지시 입력, 작품 시스템 지시(⚙)의 저장·공유·초보자 비활성·저장/조회 실패 화면: PASS.
- 지갑 게이지: 성공, 안전 거부, 이미 처리됨, 응답 유실, 잔액 0 차단, 재생성, BYOK 전환 뒤 갱신 모두 PASS.
- 실제 Gemini 사용량과 차감액 일치(원장 -2).

## 발견해 고친 버그
- BUG-05 지갑 게이지 옛 잔액: `.planning/fixed/04-05`.
- BUG-06 답변 속 표식이 초안에 섞임: `.planning/fixed/04-06`.

## 문서 정정
- `04-03`·`04-05` SUMMARY는 역사 기록으로 둔다. 자유형 지시가 화면에 있다고 본 당시 판정은 코드와 달랐고, `04-VERIFICATION.md` "Reopen 재판정"이 대신한다.
- `04-UI-SPEC.md` "Reopen 보완 계약"이 현재 화면 기준이다.

## 승인 때 남아 있던 것 (사용자에게 알린 뒤 승인받음)
- 안전 거부는 임시로 만든 응답으로 확인했다. 실제 Gemini의 거부 응답은 보지 못했다.
- EDIT-05의 countTokens 사전 추정은 2026-09-18 결정으로 제외했다. 화면에는 "입력 1,000 + 출력 1,000 토큰 기준" 예시 비용이 나온다.
