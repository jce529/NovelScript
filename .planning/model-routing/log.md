# 라우팅 로그 (관측값만)

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`
2026-10-19 | 99-01-1 | trivial/low | T1 | haiku (claude) | 통과 | 0 | 검증 없음 | - | 스모크 테스트. P1=0.83(uncertain)이라 Claude 채널
2026-10-19 | 99-01-2 | routine/low | T3 | sonnet (claude) | 통과 | 0 | 검증 없음 | - | 스모크. P1=0.23 uncertain → Claude 채널 (GPT 후보였으나 규칙상 Claude)
2026-10-19 | 99-01-3 | multi_file→architectural(review)/high | T4 | opus (claude) | 테스트 통과, 교차검증 ISSUES | 0 | 4 (gpt-6-sol) | - | 스모크. 다중 인스턴스 경쟁·키-유저 미결합·금액 불일치 미처리 지적
2026-10-19 | 99-01-4 | trivial→routine(review)/medium | T3 | sonnet (claude) | 미실행 | - | - | - | 결정만 확인(브라우저·대화문맥 task)
2026-10-19 | 99-02-1 | trivial/low | T1 | gpt-6-luna (codex, low) | 통과 | 0 | 검증 없음 | - | 규칙 개정 후. P1=0.68 P2=0.06 → codex. unelevated 플래그, env오류 0
2026-10-19 | 99-02-2 | routine/low | T2 | gpt-5.6-terra (codex, medium) | 통과(4/4) | 0 | 검증 없음 | - | 규칙 개정 후. P1=0.71 P2=0.05 → codex. 99-01에서는 sonnet(claude)으로 갔던 task
2026-10-19 | 99-02-3,4 | - | T4,T3 | opus,sonnet (claude) | 미실행 | - | - | - | 개정 규칙에서도 Claude 채널(P1=0.37 / P1=0.05,P2=0.89). 결정만 확인
2026-10-23 | 12-research | role-default | T3 | sonnet (claude) | 통과 | 0 | 검증 없음 | - | classifier: role-default. 웹 검색 필요로 Terra 대신 Claude. RESEARCH.md 산출, 확신도 MEDIUM
2026-10-23 | 12-plan | architectural/high | T3 | gpt-6-sol (codex, medium) | 통과(checker PASSED, 경고4) | 0 | 4(경고) | - | planner=model_overrides, checker=sonnet. PLAN 6개
2026-10-25 | 12-02-1,2 | multi_file(review)/high | T4 | gpt-6.1-sol (codex, high) | 미실행 | - | - | - | 결정만 기록. jev-1.14.0 jev_choice/jev_noul 대체(jev_classify 도구 없음). P1=0.61 P2=0.12 P3=0.71 P4=0.89, 검증자 sonnet
2026-10-25 | 12-02-1,2 | multi_file(review)/high | T4→T3(gpt-6.1-sol 미지원 계정) | gpt-6-sol (codex, high) | 통과(검증 WARNING 1건: 테스트 무효, 오케스트레이터 수정) | 0 | 1 (sonnet) | routing_miss: gpt-6.1-sol은 ChatGPT 계정에서 model_not_found | 비고: 첫 호출 즉시 실패 후 사용자 승인으로 gpt-6-sol 대체. models.md의 6.1 Sol 표시 갱신 필요
2026-10-25 | 12-03-1,2,3 | multi_file/high (3 review 포함) | T4 | opus (claude) | 미실행 | - | - | - | 결정만 기록. jev-1.14.0. P1=0.79 P2=0.67 P3=0.94 P4=0.68 -> P2>0.3 Claude 채널(패키지 설치 네트워크). 위험도 task3은 low0.54/high0.36 conf0.31 review 규칙으로 high. 검증자 gpt-6-sol(codex)
2026-10-25 | 12-03-1,2,3 | multi_file/high | T4 | opus (claude) | 통과(검증 WARNING 3건: proxy matcher 하위 경로 과제외 등, 오케스트레이터 수정) | 0 | 3 (gpt-6-sol) | - | 비고: 검증자 Codex는 샌드박스 EPERM으로 vitest 실행 불가, 오케스트레이터가 직접 실행(39 passed). BLOCKER 0
2026-10-25 | 12-04-1,2 | multi_file/high | T4->gpt-6-sol 대체 | gpt-6-sol (codex, high) | 미실행 | - | - | - | 결정만 기록. jev-1.14.0. P1=0.65 P2=0.10 P3=0.57 P4=0.87. 검증자 sonnet
2026-10-25 | 12-05-1 | multi_file(review)/high | T4->gpt-6-sol 대체 | gpt-6-sol (codex, high) | 미실행 | - | - | - | 결정만 기록. P1=0.65 P2=0.14 P3=0.69 P4=0.11. 검증자 sonnet
2026-10-25 | 12-05-2 | multi_file/low | T2 | gpt-5.6-terra (codex, medium) | 미실행 | - | - | - | 결정만 기록. risk low 0.93 + P3 true -> -1. terra 지원 확인됨
2026-10-25 | 12-04-1,2 | multi_file/high | T4->gpt-6-sol 대체 | gpt-6-sol (codex, high) | 1차 BLOCKER 1(비로그인이 로그인 화면 미도달) → 수정 루프 1회 후 통과 | 1 | 1 BLOCKER+2 WARNING (sonnet) | routing_miss: 아님. UI-SPEC 판정 순서 자체가 결함 | 비고: 동시 실행 12-05와 파일 겹침 없음. 사용자 확인 대기: 비로그인 화면 중립 문구(UI-SPEC 갱신)
2026-10-25 | 12-05-1 | multi_file(review)/high | T4->gpt-6-sol | gpt-6-sol (codex, high) | 통과(검증 BLOCKER 0, 서버 로직 PASS) | 0 | 0 (sonnet) | - | 비고: Task1 지적 없음
2026-10-25 | 12-05-2 | multi_file/low | T2 | gpt-5.6-terra (codex, medium) | 1차 WARNING 5건(포커스·dl·색 등) → 수정 1회 | 1 | 6 WARNING (sonnet) | - | 비고: 수정 중 ChatGPT 사용 한도 초과(10:08 PM 재시도 가능)로 SUMMARY 기록 직전 중단, 코드는 적용 확인 후 오케스트레이터가 마무리
2026-10-25 | 12-06-1(수정) | routine/medium | T3 | sonnet (claude, 폴백) | 통과(사용자 DB 실행 22 passed, skipped 0) | 0 | - | - | 비고: grants/sensitive-rls 토큰 빈틈 수정. Codex 한도 초과(10:08 PM)로 Claude 폴백. 사용자가 DB 테스트 직접 실행
2026-11-02 | 13-plan,13-01~13-05 | multi_file~architectural/high | T3~T4 | planner gpt-6-sol (medium); 13-01·13-01b·13-05 opus (claude); 13-02·13-03·13-04 gpt-6.1-sol (codex, high) | 통과(교차 리뷰·직접 재실행, 경고 반영) | 0 | 교차 리뷰 경고 다수·치명 0 | - | classifier: fallback(Jev jev_ask 호출 형식 실수, 도구는 정상). criteria를 [{id,description}] 배열로 넘겨 desc.trim is not a function 발생, {id: 설명} 맵으로 바꾸면 정상(jev-1.14.0, 13-05 위험도 high 0.92 일치). 교훈: jev_ask 실패 시 criteria를 {id: 설명} 맵으로 바꿔 재시도하고 jev_doctor로 상태를 확인한 뒤에만 fallback 사용. 6.1 Sol은 이 계정에서 지원 확인
2026-11-01 | 19-01 | routine/low | T2 | gpt-5.6-terra | 통과(샌드박스 EPERM으로 테스트는 오케스트레이터가 재실행) | 0 | 0 | no | classifier: jev-partial(choice만, noul 미사용)
2026-11-01 | 19-02 | multi_file/medium | T3 | gpt-6-sol | 부분(entrypoints 카드 문구 단언 1건 수정) | 0 | warning 2건 반영 | no | 검증 sonnet diff 리뷰 blocker 0
2026-11-01 | 19-03 | multi_file/low | T2 | gpt-5.6-terra | 통과 | 0 | 0 | no | Jev는 multi_file(0.75)이었으나 low+P3로 T2
2026-11-01 | 19-04 | routine/low | T3 | claude(직접) | 통과 | 0 | - | no | 브라우저 필요로 Claude 채널
2026-11-10 | 14-13 task1 | multi_file/low | T3 | sonnet (claude) | 통과(재실행 159/159) | 0 | 검증 모델 없음(테스트+diff) | no | classifier: jev(P1=.44 → Claude). T2 칸 없음으로 한 칸 위
2026-11-10 | 14-13 task2 | multi_file→architectural(review)/medium | T4 | opus (claude) | 통과(재실행 단위 350/350) | 0 | Codex gpt-6-sol: 지적은 task3 범위와 함께 처리 | no | classifier: jev(복잡도 신뢰도 .57). review → 높은 쪽
2026-11-10 | 14-13 task3 | architectural(review)/high | T4 | opus (claude) | 통과(재실행 patch-edits 26/26 등) | 1 (Codex 지적 수정 라운드, 에이전트 600초 무응답 후 재개) | Codex gpt-6-sol high: 블로커 1·경고 2, 모두 반영 | no | classifier: jev(복잡도 신뢰도 .39). Codex 첫 호출 출력 끊김 → 재시도
2026-11-16 | quick-261116-h1c-01 | multi_file/medium(review) | T3 | gpt-6-sol (codex, medium) | 통과(재실행 tests/ai+mcp 1575/1575, 64 skip) | 0 | 검증 모델 없음(Claude 오케스트레이터 diff 검수+테스트 재실행): 지적 0 | no | classifier: jev(위험도 신뢰도 .20, P1=.44 → Claude 쪽이나 사용자가 Codex 지정). Codex 샌드박스 안에서는 Supabase 연결 불가로 37건 실패 → 샌드박스 밖 재실행에서 전부 통과

<!-- 2026-12-15 Phase 25·30·31·32 plan 세션 ROUTING 기록 합침 (원본: 각 phase 브랜치의 {NN}-ROUTING.md) -->
2026-12-15 | 25-research | -/- | T3 | sonnet (claude, gsd-phase-researcher) | 통과 | 0 | - | no | classifier: fallback(역할 기본표). 웹 검색 필요(Supabase 문서·GoTrue 소스) → Claude sonnet. D-11 확정(탈퇴 시 identity 삭제 → 재연결 가능), 0063 미사용 권고
2026-12-15 | 25-plan (25-01~03) | -/- | T3 | gpt-6-sol (codex, medium) | 부분(checker 1차 ISSUES FOUND) | 0 | blocker 2·warning 4·info 1 | no | model_overrides 고정값. 로그 `model: gpt-6-sol` 확인
2026-12-15 | 25-plan revise 1 | -/- | T3 | gpt-6-sol (codex, medium) | 부분(이슈 2~7 반영 후 중단) | 0 | - | no | codex 한도 → claude 폴백, 해제 시각 10:32 PM(오류 메시지 그대로). 남은 25-VALIDATION.md 작성만 sonnet(gsd-planner)로 수행
2026-12-15 | 25-plan check 2 | -/- | T3 | sonnet (claude, gsd-plan-checker) | 통과(VERIFICATION PASSED) | 0 | blocker 0·warning 2 | no | warning 2(25-02 graphify 문구)는 오케스트레이터가 한 줄 반영, warning 1(checkpoint verify 중복)은 실행 지장 없어 유지. 폴백 구간은 작성(sonnet)·검증(sonnet)이 같은 계열
2026-12-15 | 30-research | role-default | - | (생략) | - | 0 | - | - | CONTEXT·UI-SPEC가 상세해 researcher 건너뜀. RESEARCH.md 없음
2026-12-15 | 30-plan | architectural/medium | T3 | gpt-6-sol (codex, medium) | ISSUES(checker 1차) | 0 | 6 (blocker 1, 경고 5) | - | planner=model_overrides. PLAN 7개·4 wave 작성. 로그 model: gpt-6-sol 확인. 작성 직후 Codex 사용량 한도(22:32까지)
2026-12-15 | 30-plan-check-1 | role-default | - | sonnet (claude) | ISSUES FOUND | 0 | 6 | - | checker=model_overrides. blocker: .test.tsx 테스트가 vitest include에 안 잡힘
2026-12-15 | 30-plan-revise-1 | architectural/medium | T4 | opus (claude, gsd-planner) | 통과 | 1 (Codex 한도로 사용자 지정 대체) | - | - | 사용자 선택 "Claude opus로 수정". PLAN 01·03·05·06·07 최소 수정
2026-12-15 | 30-plan-check-2 | role-default | - | sonnet (claude) | VERIFICATION PASSED | 0 | 3 (경고) | - | 경고 2건(390px 수동 확인 SUMMARY 기록, existsSync 가드 주석)은 오케스트레이터가 문구 반영, 30-07 12파일 경고는 수용
2026-12-15 | 30-plan-revise-2 (총괄 중복 정리) | multi_file/medium | T3 | gemini-4-neon-medium (agy, accept-edits) | 통과 | 0 | - | - | codex 한도 → agy gemini-4-neon-medium 폴백, 해제 시각 22:32. 30-02(잔액은 getAiWalletStatus)·30-07(dashboard-routes 단일 정의) 수정. agy 출력에 model 줄 없음(호출 인자로만 확인), 셸 명령 1회 headless 권한 거부(수정에는 영향 없음)
2026-12-15 | 30-plan-check-3 | role-default | - | sonnet (claude) | VERIFICATION PASSED | 0 | 2 (경고) | - | 경고 1(getAiWalletStatus 실패 시 잔액 null 의도 명시)은 오케스트레이터가 문구 반영, 경고 2(31·32 소비 약속은 각 PLAN에서 확인)는 총괄 몫
2026-12-15 | 31-research | - | - | 건너뜀 | - | - | - | - | CONTEXT(D-01~D-20)·UI-SPEC이 구체적이라 researcher 생략, planner가 코드 직접 확인. VALIDATION.md 없음(Nyquist 생략)
2026-12-15 | 31-plan | role-default(model_overrides) | T3 | gpt-6-sol (codex, medium) | 1차 ISSUES(BLOCKER 0) → 수정 1회 후 통과 | 0 | 1차 8(WARNING 5·INFO 3), 2차 3(WARNING 1·INFO 2) (sonnet) | - | PLAN 4개(wave 1·2·2·3). model: 줄 두 번 모두 gpt-6-sol 확인, setup refresh/Rejected 0. 2차 잔여 3건(정산→경제 링크, daily-bars 비의존, 30 경로 상수 조건부)은 오케스트레이터(Claude)가 직접 문구 수정
2026-12-15 | 31-plan-check | role-default | T3 | sonnet (claude, gsd-plan-checker) | 2회차 VERIFICATION PASSED | 0 | - | - | 수정 루프 1/3회 사용
2026-12-15 | 31-plan(재수정: 크레딧 원장 기준) | role-default(model_overrides) | T3 | gpt-6-sol (codex, medium) → 한도 | 실패(파일 변경 0) | 0 | - | - | codex 한도 → agy 폴백(규칙 97cc09e), 해제 시각 10:32 PM. 로그 model: gpt-6-sol 확인 후 usage limit 오류
2026-12-15 | 31-plan(재수정: 크레딧 원장 기준) | role-default | T3 | gemini-4-neon-medium (agy, accept-edits) | 1차 ISSUES(BLOCKER 0) → 수정 1회 후 통과 | 0 | 3회차 6(WARNING 3·INFO 3), 4회차 0(nit 1) (sonnet) | - | 총괄 요청(30이 사용자와 확정한 원장 CONTENT_SALE 순합계 정의)에 맞춤. 범위 밖 변경 0 확인. 환불 음수 행 = 차감(30-02 PLAN must_have로 확정, 사용자 재질문 불필요). wave 순서 문제(31-01이 31-02 period.ts 참조) 1줄은 오케스트레이터가 직접 수정
2026-12-15 | 31-plan-check(재수정) | role-default | T3 | sonnet (claude, gsd-plan-checker) | 4회차 VERIFICATION PASSED | 0 | - | - | 이번 변경의 수정 루프 1/3회
2026-12-15 | 31-plan(중복 정리: 경로 상수·summary·기간 이름·필드명) | role-default | T3 | gpt-6-sol (codex, medium) → 한도 | 실패(파일 변경 0) | 0 | - | - | codex 한도 → agy 폴백, 해제 시각 10:32 PM. 오케스트레이터 heredoc 실수로 1차 프롬프트 백틱 부분 유실
2026-12-15 | 31-plan(중복 정리) | role-default | T3 | gemini-4-neon-medium (agy, accept-edits) | 1차 실패(headless에서 command 권한 자동 거부, 변경 0) → "셸 명령 금지·파일 도구만" 지시로 재시도 성공 | 0 | 5회차 2(BLOCKER 1: 31-02·31-03 같은 wave에서 dashboard-routes.ts 동시 수정 + period.ts 숨은 의존, WARNING 1), 6회차 0 (sonnet) | - | BLOCKER·WARNING은 오케스트레이터가 직접 수정(wave 1/2/3/4 직렬화, parsePeriodParam 반환 타입). 누적 크레딧 호출(period 'all' → authorCreditThisPeriod)은 32용으로 오케스트레이터가 먼저 커밋(b0abd81)
2026-12-15 | 31-plan-check(중복 정리) | role-default | T3 | sonnet (claude, gsd-plan-checker) | 6회차 VERIFICATION PASSED | 0 | - | - | 이번 변경의 수정 루프 1/3회
2026-12-15 | 32-research | role-default | - | (미실행) | 건너뜀 | 0 | - | - | CONTEXT code_context에 코드 지점이 충분해 researcher 생략, planner가 직접 코드 탐색. RESEARCH/VALIDATION 없음
2026-12-15 | 32-plan | multi_file/medium | T3 | gpt-6-sol (codex, medium) | PLAN 9개(4 wave) 작성 → checker ISSUES | 0 | 9 (BLOCKER 2·WARNING 7, sonnet) | - | planner=model_overrides, checker=sonnet. BLOCKER: .test.tsx 미수집, --project database 오지정
2026-12-15 | 32-plan rev1 | multi_file/medium | T3 | gpt-6-sol (codex, medium) | 대부분 반영 후 ChatGPT 사용 한도로 중단(exit 1) → checker ISSUES | 0 | 5 (BLOCKER 2·WARNING 3, sonnet) | - | BLOCKER: db 마커 테스트를 --project unit로 실행, 32-08 감사 명령(HTML 이스케이프·PowerShell 전용)
2026-12-15 | 32-plan rev2 | multi_file/medium | T4(대체) | opus (claude, 오케스트레이터 직접) | checker PASSED(경고 2: source_audit 범위 문구 → 반영, 08·09 단일 task 크기 → 수용) | 1 (Codex 한도로 planner 대체, 사용자 승인) | 2 (WARNING, sonnet) | routing_miss: gpt-6-sol 사용 한도(오후 10:32 재개) | 32-08을 08(계정)·09(AI)로 분리, 옛 09→10. 최종 PLAN 10개, 4 wave
2026-12-15 | 32-plan-check | role-default | T3 | sonnet (claude) | 3회 실행: ISSUES(9) → ISSUES(5) → PASSED | 0 | 16 누적 | - | model_overrides gsd-plan-checker=sonnet
2026-12-15 | 32-plan rev3 (30·31 중복 정리, 총괄 지시) | multi_file/medium | T3 | gemini-4-neon-medium (agy, accept-edits) | 1차 checker ISSUES(BLOCKER 1은 31-01 오독으로 기각, WARNING 2 반영) → 2차 수정 후 PASSED(경고 2: 30/31 소유 테스트 부재 시 중단 처리, 전체 tsc의 무관 오류 구분 → 실행자 판단) | 0 | 3 + 2 (sonnet) | - | codex 한도 → agy gemini-4-neon-medium 폴백, 해제 시각 오후 10:32. agy 1회차는 마지막 셸 명령 권한 거부로 요약 출력만 실패(편집은 완료). 32-05 summary.ts 생성 분기·자체 링크 상수 제거, 30-07 dashboard-routes.ts 재사용, 32-07 writerAi 플래그 전환

<!-- 2026-12-16 Phase 30 execute ROUTING (원본: claude/phase30-exec-a2138c 30-ROUTING.md) -->
2026-12-15 | 30-02 | routine→multi_file/medium | T3 | sonnet (claude, gsd-executor) | 통과 | 0 | 0 | - | 14 tests. 검증 agy gemini-4-neon-medium(plan) PASS. agy 1차 `--print-timeout 600` 단위 누락 오류, 2차 headless command 권한 거부로 무출력 → "셸 명령 금지·파일 읽기만" 지시로 3차 성공
2026-12-15 | 30-03 | routine→multi_file/low | T2 | sonnet (claude, gsd-executor) | 통과 | 0 | - | - | 25 tests. 검증 테스트+오케스트레이터 재실행(위험 low·P3 참)
2026-12-15 | 30-01 | multi_file/high | T4 | opus (claude, gsd-executor) | 통과 | 0 | 0 | - | 정적 5 + DB 26(read-boundary 20 + 선호작 6), 0064 일회용 DB만 적용. 검증 agy gemini-4-neon-medium(plan) PASS. .env.disposable에 MCP_DISPOSABLE_PROJECT_REF 없음 → read-boundary DB 테스트는 scratchpad 래퍼로 TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF 전달해 실행
2026-12-15 | 30-04 | multi_file/high | T4 | opus (claude, gsd-executor) | 통과 | 0 | 0 | - | 31 tests, tsc 0. 검증 agy gemini-4-neon-medium(plan) PASS. 실행 중 Claude 사용 한도로 세션 중단 → 한도 해제 후 이어서 확인(executor는 이미 완료)
2026-12-15 | 30-05 | multi_file/medium | T4 | opus (claude, gsd-executor) | 통과 | 0 | - | - | 31 tests, tsc 0. 화면 검증은 30-07 브라우저 확인에서
2026-12-15 | 30-06 | multi_file/medium | T4 | opus (claude, gsd-executor) | 통과 | 0 | - | - | 13 tests. 화면 검증은 30-07 브라우저 확인에서
2026-12-15 | 30-07 | multi_file/high | T4 | opus (claude, gsd-executor) | 통과 | 0 | 1 (설계: x축 정렬) | - | 150 tests, tsc 0. 검증 오케스트레이터 브라우저(일회용 DB, 데스크톱·390px). BYOK 링크 비활성(계획 vs UI-SPEC) 사용자 확인 대기

<!-- 2026-12-16 Phase 31 execute ROUTING (원본: claude/phase31-exec-1f6fc0 31-ROUTING.md) -->
2026-12-16 | 31-01 (execute) | review(multi_file 0.61/architectural 0.39→높은 쪽)/high(0.99) | T4 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P1 0.30·P2 0.86 → Claude. 마이그레이션·DEFINER RPC·원격 일회용 DB 필요. 검증자 gemini-4-neon-high(agy, plan 모드)
2026-12-16 | 31-02 (execute) | multi_file(0.97)/review(medium 0.53·high 0.35→high) | T4 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P1 0.23·P2 0.77 → Claude. P4 0.73 경계
2026-12-16 | 31-03 (execute) | multi_file(0.98)/review(high 0.52·medium 0.34→high) | T4 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P1 0.24·P2 0.73 → Claude(P2 경계)
2026-12-16 | 31-04 (execute) | routine(0.83)/low(0.93) | T2→Claude 칸 없음 → sonnet 대상 | opus (claude, 실행 세션 직접) | - | 0 | - | - | P2 0.81 → Claude. 1파일 + 브라우저 사람 확인 checkpoint가 이 세션 도구라 실행 세션이 직접 함(routing_miss 후보: 티어 초과)
2026-12-16 | 31-01~04 (결과) | - | - | opus (claude, 실행 세션 직접) | 31-01 검증자 지적 5건 중 4건 반영 후 통과, 31-02~04 1차 통과 | 0 | 31-01 gemini-4-neon-high 5(WARNING 4·INFO 1, 1건은 D-13과 충돌해 Phase 34 후속) | 31-04 티어 초과(T2 대상을 opus가 수행) | unit 4390·tsc·eslint 통과, 일회용 DB 0065 테스트 32/32. 사람 확인 checkpoint는 사용자 요청으로 Claude가 브라우저 점검 수행, 점검에서 UI 3건 수정(4e7c428)

<!-- 2026-12-17 Phase 32 execute ROUTING (원본: claude/phase32-exec-284060 32-ROUTING.md) -->
2026-12-16 | 32-01 | multi_file/high (P1 .37 P2 .95) | T4 | opus (claude, 실행 세션 직접) | 통과 | 0 | 0차 리뷰 BLOCKER 1·WARNING 4·INFO 2 (agy gemini-4-neon-high, plan mode) → 롤링 배포 grant 외 모두 반영 | - | 0066, 일회용 DB만. DB 19/19
2026-12-16 | 32-02 | multi_file/high (P1 .48 P2 .18) | T4 | opus (claude, 직접) | 통과 | 0 | - | - | 허브 셸
2026-12-16 | 32-03 | multi_file/high (P1 .38 P2 .90) | T4 | opus (claude, 직접) | 통과 | 0 | - | - | 내 계정·탈퇴 확인
2026-12-16 | 32-04 | multi_file/review→high (P1 .42 P2 .91) | T4 | opus (claude, 직접) | 통과 | 0 | - | - | 32-01과 함께 배포
2026-12-16 | 32-05 | review→multi_file/review→medium (P1 .37 P2 .24) | T3 | sonnet (gsd-executor) | 통과 | 0 | - | - | 지갑
2026-12-16 | 32-06 | review→multi_file/review→medium (P1 .43 P2 .43) | T3 | sonnet (gsd-executor) | 통과 | 0 | - | - | 작품 기본값
2026-12-16 | 32-07 | multi_file/review→high (P1 .31 P2 .26) | T4 | opus (claude, 직접) | 통과 | 0 | - | - | AI 화면 이동, writerAi 켜기
2026-12-16 | 32-08 | multi_file/review→high (P1 .42 P2 .16) | T4 | opus (claude, 직접) | 통과 | 0 | - | - | /account 링크 교체
2026-12-16 | 32-09 | review→multi_file/review→medium (P1 .54 P2 .10 P4 .25) | T3 | gemini-4-neon-medium (agy, accept-edits, 셸 금지) | 통과(테스트 196·tsc·감사 Claude 실행) | 0 | 0 (sonnet 리뷰 NO ISSUES) | - |
2026-12-16 | 32-10 | review→multi_file/medium (P1 .23 P2 .97 P3 .36) | T4 | opus (claude, 직접) | - | - | - | - | 검증·사람 확인
2026-12-17 | 32-10 결과 | review→multi_file/medium | T4 | opus (claude, 직접) | 통과(unit 4465·tsc·DB 51/51, lint는 Phase 28 기존 경고 1) + 사용자 "검증 끝" | 0 | 화면 확인 중 수정 3 (ca83be0·60fa9ea·57e9faa) | - | SUMMARY a3cc1e9
2026-12-18 | works 소유권 중복 조회 제거 | multi_file/high | T4 | gemini-4-neon-high (agy, accept-edits) | 통과(tests/ai 980 통과·DB 프로젝트 4개는 환경변수 없어 기존 실패, tsc는 LayoutProps typegen 기존 오류만) | 0 | 0 (sonnet 리뷰 NO ISSUES) | - | agy 1회차 무수정 종료→재호출
2026-12-18 | 흐름 대조: AI 생성 예상 흐름 추출 | multi_file/low (P1 .53 P2 .35 P3 .76) | T2 | gpt-6.1-terra (codex, medium) | 1차 무출력 종료(훅 직후, 원인 미상) → 재시도 성공, 19단계·충돌 5·공백 6 | 1 | - | - | 사용자가 GPT 지정. 산출물 graphify-out/flow-check/ai-expected.json
2026-12-18 | 흐름 대조: 예상 vs 실제 코드 판정 | multi_file/review→high (P1 .29 P2 .15) | T4 | gpt-6.1-sol (codex, high) | 일치 8·부분 10·순서 1·누락 0 | 0 | 2 (규칙 판정 2건 어김→보류, sonnet) | - | 사용자가 GPT 지정(P1 낮아 기본은 Claude 채널). 검증 sonnet 신뢰도 높음
2026-12-18 | 09 BUG-04 base URL 고정 | multi_file/high (P1 .31 P2 .19 P4 .65) | T4 | opus (claude, 사용자 라우팅 지시 전 직접 작성) | 통과(관련 88·tsc) | 0 | 0 (Codex gpt-6-sol 교차 리뷰 PASS) | - | agy 리뷰 2회 무출력(command 권한 거부·서브에이전트만 호출) → codex 폴백
2026-12-18 | 11 BUG-03 쓰기 권한 확인 순서 | routine/high (P1 .29 P2 .51) | T3 | opus (claude, 사용자 라우팅 지시 전 직접 작성) | 통과(tests/ai·proposals 1279·tsc) | 0 | 0 (Codex gpt-6-sol 교차 리뷰 PASS) | - | 위와 같은 리뷰 호출
2026-12-18 | 11 BUG-02 BYOK 완료 확인+키 잠금 | multi_file/high (P1 .29 P2 .67 P4 .58) | T4 | gemini-4-neon-high (agy, accept-edits, 셸 금지) | 통과(단위 1905·tsc·0067 DB 14/14 일회용 DB) | 0 | 0 (sonnet VERIFICATION PASSED, warning 1 = UI가 거부 재시도 안 함으로 해당 없음) | - | P1<.5라 표 기준은 Claude였으나 사용자 지시로 agy. 1회차 custom 권한 거부 무수정 → 셸 금지 명시 후 성공
2026-12-18 | 04 BUG-04 입력 비용 사전 추정 | multi_file/high (P1 .48 P2 .18 P4 .81) | T4 | gemini-4-neon-high (agy, accept-edits, 셸 금지) | 통과(단위 1927·tsc·chat.test DB 일회용) | 0 | 1 (sonnet ISSUES: warning 2 → 같은 작성자 agy 최소 수정 후 재테스트) | - | P1<.5라 표 기준은 Claude였으나 사용자 지시로 agy. 1회차 custom 권한 거부 → 지시 맨 앞에 도구 금지 명시 후 성공
2026-12-21 | 17 BUG-01·15 BUG-09 기준 문서 개정 | trivial/low (Jev 호출 없이 수동 분류) | T1 | opus (claude, 오케스트레이터 직접) | 통과(ai-panel-model 37) | 0 | 0 (테스트+diff 확인) | - | 문서 수정이라 별도 채널 생략
2026-12-21 | 15 BUG-10 저장 모달 추천 대체 안내 | routine/low (Jev 호출 없이 수동 분류, P2 브라우저) | T2 | opus (claude, 오케스트레이터 직접) | 통과(ai+studio 1423·tsc·lint) | 0 | 0 (테스트+diff 확인) | - | 브라우저 확인 미실시(Jev 계획 모드 실호출 필요)
