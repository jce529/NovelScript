# Phase 31 라우팅 기록 (log.md 형식, 총괄이 log.md에 합침)

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`
2026-12-15 | 31-research | - | - | 건너뜀 | - | - | - | - | CONTEXT(D-01~D-20)·UI-SPEC이 구체적이라 researcher 생략, planner가 코드 직접 확인. VALIDATION.md 없음(Nyquist 생략)
2026-12-15 | 31-plan | role-default(model_overrides) | T3 | gpt-6-sol (codex, medium) | 1차 ISSUES(BLOCKER 0) → 수정 1회 후 통과 | 0 | 1차 8(WARNING 5·INFO 3), 2차 3(WARNING 1·INFO 2) (sonnet) | - | PLAN 4개(wave 1·2·2·3). model: 줄 두 번 모두 gpt-6-sol 확인, setup refresh/Rejected 0. 2차 잔여 3건(정산→경제 링크, daily-bars 비의존, 30 경로 상수 조건부)은 오케스트레이터(Claude)가 직접 문구 수정
2026-12-15 | 31-plan-check | role-default | T3 | sonnet (claude, gsd-plan-checker) | 2회차 VERIFICATION PASSED | 0 | - | - | 수정 루프 1/3회 사용
2026-12-15 | 31-plan(재수정: 크레딧 원장 기준) | role-default(model_overrides) | T3 | gpt-6-sol (codex, medium) → 한도 | 실패(파일 변경 0) | 0 | - | - | codex 한도 → agy 폴백(규칙 97cc09e), 해제 시각 10:32 PM. 로그 model: gpt-6-sol 확인 후 usage limit 오류
2026-12-15 | 31-plan(재수정: 크레딧 원장 기준) | role-default | T3 | gemini-4-neon-medium (agy, accept-edits) | 1차 ISSUES(BLOCKER 0) → 수정 1회 후 통과 | 0 | 3회차 6(WARNING 3·INFO 3), 4회차 0(nit 1) (sonnet) | - | 총괄 요청(30이 사용자와 확정한 원장 CONTENT_SALE 순합계 정의)에 맞춤. 범위 밖 변경 0 확인. 환불 음수 행 = 차감(30-02 PLAN must_have로 확정, 사용자 재질문 불필요). wave 순서 문제(31-01이 31-02 period.ts 참조) 1줄은 오케스트레이터가 직접 수정
2026-12-15 | 31-plan-check(재수정) | role-default | T3 | sonnet (claude, gsd-plan-checker) | 4회차 VERIFICATION PASSED | 0 | - | - | 이번 변경의 수정 루프 1/3회
2026-12-15 | 31-plan(중복 정리: 경로 상수·summary·기간 이름·필드명) | role-default | T3 | gpt-6-sol (codex, medium) → 한도 | 실패(파일 변경 0) | 0 | - | - | codex 한도 → agy 폴백, 해제 시각 10:32 PM. 오케스트레이터 heredoc 실수로 1차 프롬프트 백틱 부분 유실
2026-12-15 | 31-plan(중복 정리) | role-default | T3 | gemini-4-neon-medium (agy, accept-edits) | 1차 실패(headless에서 command 권한 자동 거부, 변경 0) → "셸 명령 금지·파일 도구만" 지시로 재시도 성공 | 0 | 5회차 2(BLOCKER 1: 31-02·31-03 같은 wave에서 dashboard-routes.ts 동시 수정 + period.ts 숨은 의존, WARNING 1), 6회차 0 (sonnet) | - | BLOCKER·WARNING은 오케스트레이터가 직접 수정(wave 1/2/3/4 직렬화, parsePeriodParam 반환 타입). 누적 크레딧 호출(period 'all' → authorCreditThisPeriod)은 32용으로 오케스트레이터가 먼저 커밋(b0abd81)
2026-12-15 | 31-plan-check(중복 정리) | role-default | T3 | sonnet (claude, gsd-plan-checker) | 6회차 VERIFICATION PASSED | 0 | - | - | 이번 변경의 수정 루프 1/3회
2026-12-16 | 31-01 (execute) | review(multi_file 0.61/architectural 0.39→높은 쪽)/high(0.99) | T4 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P1 0.30·P2 0.86 → Claude. 마이그레이션·DEFINER RPC·원격 일회용 DB 필요. 검증자 gemini-4-neon-high(agy, plan 모드)
2026-12-16 | 31-02 (execute) | multi_file(0.97)/review(medium 0.53·high 0.35→high) | T4 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P1 0.23·P2 0.77 → Claude. P4 0.73 경계
2026-12-16 | 31-03 (execute) | multi_file(0.98)/review(high 0.52·medium 0.34→high) | T4 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P1 0.24·P2 0.73 → Claude(P2 경계)
2026-12-16 | 31-04 (execute) | routine(0.83)/low(0.93) | T2→Claude 칸 없음 → sonnet 대상 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P2 0.81 → Claude. 1파일 + 브라우저 사람 확인 checkpoint가 이 세션 도구라 실행 세션이 직접 함(routing_miss 후보: 티어 초과)
