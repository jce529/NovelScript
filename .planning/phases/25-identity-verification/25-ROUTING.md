# Phase 25 모델 라우팅 기록 (plan-phase)

형식은 `.planning/model-routing/log.md`와 같다: `날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`

2026-12-15 | 25-research | -/- | T3 | sonnet (claude, gsd-phase-researcher) | 통과 | 0 | - | no | classifier: fallback(역할 기본표). 웹 검색 필요(Supabase 문서·GoTrue 소스) → Claude sonnet. D-11 확정(탈퇴 시 identity 삭제 → 재연결 가능), 0063 미사용 권고
2026-12-15 | 25-plan (25-01~03) | -/- | T3 | gpt-6-sol (codex, medium) | 부분(checker 1차 ISSUES FOUND) | 0 | blocker 2·warning 4·info 1 | no | model_overrides 고정값. 로그 `model: gpt-6-sol` 확인
2026-12-15 | 25-plan revise 1 | -/- | T3 | gpt-6-sol (codex, medium) | 부분(이슈 2~7 반영 후 중단) | 0 | - | no | codex 한도 → claude 폴백, 해제 시각 10:32 PM(오류 메시지 그대로). 남은 25-VALIDATION.md 작성만 sonnet(gsd-planner)로 수행
2026-12-15 | 25-plan check 2 | -/- | T3 | sonnet (claude, gsd-plan-checker) | 통과(VERIFICATION PASSED) | 0 | blocker 0·warning 2 | no | warning 2(25-02 graphify 문구)는 오케스트레이터가 한 줄 반영, warning 1(checkpoint verify 중복)은 실행 지장 없어 유지. 폴백 구간은 작성(sonnet)·검증(sonnet)이 같은 계열
