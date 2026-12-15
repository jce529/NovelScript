# Phase 32 모델 라우팅 기록

`.planning/model-routing/log.md` 형식. 총괄 세션이 log.md에 합친다.

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`
2026-12-15 | 32-research | role-default | - | (미실행) | 건너뜀 | 0 | - | - | CONTEXT code_context에 코드 지점이 충분해 researcher 생략, planner가 직접 코드 탐색. RESEARCH/VALIDATION 없음
2026-12-15 | 32-plan | multi_file/medium | T3 | gpt-6-sol (codex, medium) | PLAN 9개(4 wave) 작성 → checker ISSUES | 0 | 9 (BLOCKER 2·WARNING 7, sonnet) | - | planner=model_overrides, checker=sonnet. BLOCKER: .test.tsx 미수집, --project database 오지정
2026-12-15 | 32-plan rev1 | multi_file/medium | T3 | gpt-6-sol (codex, medium) | 대부분 반영 후 ChatGPT 사용 한도로 중단(exit 1) → checker ISSUES | 0 | 5 (BLOCKER 2·WARNING 3, sonnet) | - | BLOCKER: db 마커 테스트를 --project unit로 실행, 32-08 감사 명령(HTML 이스케이프·PowerShell 전용)
2026-12-15 | 32-plan rev2 | multi_file/medium | T4(대체) | opus (claude, 오케스트레이터 직접) | checker PASSED(경고 2: source_audit 범위 문구 → 반영, 08·09 단일 task 크기 → 수용) | 1 (Codex 한도로 planner 대체, 사용자 승인) | 2 (WARNING, sonnet) | routing_miss: gpt-6-sol 사용 한도(오후 10:32 재개) | 32-08을 08(계정)·09(AI)로 분리, 옛 09→10. 최종 PLAN 10개, 4 wave
2026-12-15 | 32-plan-check | role-default | T3 | sonnet (claude) | 3회 실행: ISSUES(9) → ISSUES(5) → PASSED | 0 | 16 누적 | - | model_overrides gsd-plan-checker=sonnet
