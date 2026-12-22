---
phase: 03-reader-core-reading-loop-no-payment
plan: "19"
subsystem: reader-verification
tags: [reopen, uat, real-db, browser]
requirements: ["READ-01","READ-02","READ-03","READ-04","READ-05","READ-07","READ-08"]
completed: 2026-12-22
approved: 2026-12-22 (사용자, 실제 터치 기기 확인은 Phase 20으로 이관)
---

# 03-19 Summary — 실DB 읽기 원천·권한과 브라우저 독자 전체 흐름 검증

## 결과

항목별 증거는 `03-REOPEN-UAT.md`에 있다.

- **Task 1 실DB 경계:** 일회용 DB, opt-in 플래그 켜고 실행.
  - `reading-state.database`·`completion.database`·`blinding.database` → 47 passed, failed 0, skipped 0
  - `reading-progress`·`paid-lock` → 14 passed
- **Task 2 브라우저:** 실제 터치 기기를 뺀 전 항목 PASS. 출처는 10-23 에이전트, 12-22 사용자, 12-22 에이전트 측정이다.
  - scroll root는 `window`이고, ratio 0.5가 저장·복원된다.
  - 완독은 이번 방문 활성 시간 기준으로 한 번만 기록된다.
  - 블라인드 회차 저장 0건은 DB 테스트로 증명했다.

## 승인

- 2026-12-22 사용자가 "Phase 20으로 넘기기"로 승인했다.
- 실제 터치 기기 확인은 Phase 20(최종 모바일 실기기 확인)의 항목으로 옮겼다.

## 점검 중 수정 (사용자 요청, 별도 커밋)

- 뷰어 다음화 버튼
- 관리자 조치 버튼 정렬
- 상세 회차 페이지 이동·입력 위치
- 회차 가격 표시
- 21 BUG-02 `published_at`(0069)
