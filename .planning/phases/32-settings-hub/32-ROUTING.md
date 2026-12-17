# Phase 32 모델 라우팅 기록

`.planning/model-routing/log.md` 형식. 총괄 세션이 log.md에 합친다.

`날짜 | phase-plan-task | 복잡도/위험도 | 티어 | 모델 | 1차 통과 | 에스컬레이션 횟수 | 검증자 지적 수 | routing_miss | 비고`
2026-12-15 | 32-research | role-default | - | (미실행) | 건너뜀 | 0 | - | - | CONTEXT code_context에 코드 지점이 충분해 researcher 생략, planner가 직접 코드 탐색. RESEARCH/VALIDATION 없음
2026-12-15 | 32-plan | multi_file/medium | T3 | gpt-6-sol (codex, medium) | PLAN 9개(4 wave) 작성 → checker ISSUES | 0 | 9 (BLOCKER 2·WARNING 7, sonnet) | - | planner=model_overrides, checker=sonnet. BLOCKER: .test.tsx 미수집, --project database 오지정
2026-12-15 | 32-plan rev1 | multi_file/medium | T3 | gpt-6-sol (codex, medium) | 대부분 반영 후 ChatGPT 사용 한도로 중단(exit 1) → checker ISSUES | 0 | 5 (BLOCKER 2·WARNING 3, sonnet) | - | BLOCKER: db 마커 테스트를 --project unit로 실행, 32-08 감사 명령(HTML 이스케이프·PowerShell 전용)
2026-12-15 | 32-plan rev2 | multi_file/medium | T4(대체) | opus (claude, 오케스트레이터 직접) | checker PASSED(경고 2: source_audit 범위 문구 → 반영, 08·09 단일 task 크기 → 수용) | 1 (Codex 한도로 planner 대체, 사용자 승인) | 2 (WARNING, sonnet) | routing_miss: gpt-6-sol 사용 한도(오후 10:32 재개) | 32-08을 08(계정)·09(AI)로 분리, 옛 09→10. 최종 PLAN 10개, 4 wave
2026-12-15 | 32-plan-check | role-default | T3 | sonnet (claude) | 3회 실행: ISSUES(9) → ISSUES(5) → PASSED | 0 | 16 누적 | - | model_overrides gsd-plan-checker=sonnet
2026-12-15 | 32-plan rev3 (30·31 중복 정리, 총괄 지시) | multi_file/medium | T3 | gemini-4-neon-medium (agy, accept-edits) | 1차 checker ISSUES(BLOCKER 1은 31-01 오독으로 기각, WARNING 2 반영) → 2차 수정 후 PASSED(경고 2: 30/31 소유 테스트 부재 시 중단 처리, 전체 tsc의 무관 오류 구분 → 실행자 판단) | 0 | 3 + 2 (sonnet) | - | codex 한도 → agy gemini-4-neon-medium 폴백, 해제 시각 오후 10:32. agy 1회차는 마지막 셸 명령 권한 거부로 요약 출력만 실패(편집은 완료). 32-05 summary.ts 생성 분기·자체 링크 상수 제거, 30-07 dashboard-routes.ts 재사용, 32-07 writerAi 플래그 전환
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
