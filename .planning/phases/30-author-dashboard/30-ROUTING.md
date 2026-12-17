# Phase 30 라우팅 기록 (총괄이 .planning/model-routing/log.md에 합침)

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`
2026-12-15 | 30-research | role-default | - | (생략) | - | 0 | - | - | CONTEXT·UI-SPEC가 상세해 researcher 건너뜀. RESEARCH.md 없음
2026-12-15 | 30-plan | architectural/medium | T3 | gpt-6-sol (codex, medium) | ISSUES(checker 1차) | 0 | 6 (blocker 1, 경고 5) | - | planner=model_overrides. PLAN 7개·4 wave 작성. 로그 model: gpt-6-sol 확인. 작성 직후 Codex 사용량 한도(22:32까지)
2026-12-15 | 30-plan-check-1 | role-default | - | sonnet (claude) | ISSUES FOUND | 0 | 6 | - | checker=model_overrides. blocker: .test.tsx 테스트가 vitest include에 안 잡힘
2026-12-15 | 30-plan-revise-1 | architectural/medium | T4 | opus (claude, gsd-planner) | 통과 | 1 (Codex 한도로 사용자 지정 대체) | - | - | 사용자 선택 "Claude opus로 수정". PLAN 01·03·05·06·07 최소 수정
2026-12-15 | 30-plan-check-2 | role-default | - | sonnet (claude) | VERIFICATION PASSED | 0 | 3 (경고) | - | 경고 2건(390px 수동 확인 SUMMARY 기록, existsSync 가드 주석)은 오케스트레이터가 문구 반영, 30-07 12파일 경고는 수용
2026-12-15 | 30-plan-revise-2 (총괄 중복 정리) | multi_file/medium | T3 | gemini-4-neon-medium (agy, accept-edits) | 통과 | 0 | - | - | codex 한도 → agy gemini-4-neon-medium 폴백, 해제 시각 22:32. 30-02(잔액은 getAiWalletStatus)·30-07(dashboard-routes 단일 정의) 수정. agy 출력에 model 줄 없음(호출 인자로만 확인), 셸 명령 1회 headless 권한 거부(수정에는 영향 없음)
2026-12-15 | 30-plan-check-3 | role-default | - | sonnet (claude) | VERIFICATION PASSED | 0 | 2 (경고) | - | 경고 1(getAiWalletStatus 실패 시 잔액 null 의도 명시)은 오케스트레이터가 문구 반영, 경고 2(31·32 소비 약속은 각 PLAN에서 확인)는 총괄 몫

## 실행 배정 (2026-12-15, execute-phase, classifier: jev plan 단위 jev_ask)
- 30-01: multi_file(0.75)/high(0.73), P2 0.94 → T3+1=T4, Claude `opus` (일회용 DB 필요). 검증 agy gemini-4-neon-medium(plan 모드)
- 30-02: routine 0.61/multi_file 0.39(escalate→높은 쪽) / low 0.51·medium 0.37(escalate→medium), P3 0.89 → T3, P1 0.43 → Claude `sonnet`. 검증 agy gemini-4-neon-medium
- 30-03: routine 0.80(escalate→multi_file)/low 0.86, P3 0.90 → T3−1=T2, P1 0.44 → Claude(T2 없음) `sonnet`. 검증 테스트+diff
- 30-04: multi_file 0.51/high 0.79 → T4, P1 0.41 → Claude `opus`. 검증 agy gemini-4-neon-medium
- 30-05·06: multi_file 0.58/medium(escalate), P3 0.62 불확실 → T4, P2 0.72 → Claude `opus`. 검증 브라우저 화면 확인
- 30-07: multi_file 0.97/medium 0.55·high 0.43(escalate→high) → T4, P2 0.92 → Claude `opus`. 검증 브라우저 + 사용자 확인

## 실행 결과
2026-12-15 | 30-02 | routine→multi_file/medium | T3 | sonnet (claude, gsd-executor) | 통과 | 0 | 0 | - | 14 tests. 검증 agy gemini-4-neon-medium(plan) PASS. agy 1차 `--print-timeout 600` 단위 누락 오류, 2차 headless command 권한 거부로 무출력 → "셸 명령 금지·파일 읽기만" 지시로 3차 성공
2026-12-15 | 30-03 | routine→multi_file/low | T2 | sonnet (claude, gsd-executor) | 통과 | 0 | - | - | 25 tests. 검증 테스트+오케스트레이터 재실행(위험 low·P3 참)
2026-12-15 | 30-01 | multi_file/high | T4 | opus (claude, gsd-executor) | 통과 | 0 | 0 | - | 정적 5 + DB 26(read-boundary 20 + 선호작 6), 0064 일회용 DB만 적용. 검증 agy gemini-4-neon-medium(plan) PASS. .env.disposable에 MCP_DISPOSABLE_PROJECT_REF 없음 → read-boundary DB 테스트는 scratchpad 래퍼로 TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF 전달해 실행
2026-12-15 | 30-04 | multi_file/high | T4 | opus (claude, gsd-executor) | 통과 | 0 | 0 | - | 31 tests, tsc 0. 검증 agy gemini-4-neon-medium(plan) PASS. 실행 중 Claude 사용 한도로 세션 중단 → 한도 해제 후 이어서 확인(executor는 이미 완료)
2026-12-15 | 30-05 | multi_file/medium | T4 | opus (claude, gsd-executor) | 통과 | 0 | - | - | 31 tests, tsc 0. 화면 검증은 30-07 브라우저 확인에서
2026-12-15 | 30-06 | multi_file/medium | T4 | opus (claude, gsd-executor) | 통과 | 0 | - | - | 13 tests. 화면 검증은 30-07 브라우저 확인에서
2026-12-15 | 30-07 | multi_file/high | T4 | opus (claude, gsd-executor) | 통과 | 0 | 1 (설계: x축 정렬) | - | 150 tests, tsc 0. 검증 오케스트레이터 브라우저(일회용 DB, 데스크톱·390px). BYOK 링크 비활성(계획 vs UI-SPEC) 사용자 확인 대기
