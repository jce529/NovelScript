---
phase: 07-admin-moderation-surface
plan: "15"
subsystem: verification
tags: [uat, checkpoint, gap-closure, live-db, browser]
requires: ["07-08", "07-09", "07-10", "07-11", "07-12", "07-13", "07-14"]
provides: ["Reopen 보완(07-08~07-14)의 실DB·브라우저 인수 증거와 사용자 승인"]
affects: []
key-files:
  created:
    - .planning/phases/07-admin-moderation-surface/bugs/BUG-10-admin-tab-label-wrap.md (→ .planning/fixed/07-10)
    - .planning/phases/07-admin-moderation-surface/bugs/BUG-11-duration-change-duplicate-reasons.md (→ .planning/fixed/07-11)
  modified:
    - .planning/phases/07-admin-moderation-surface/07-UAT.md
    - .planning/phases/07-admin-moderation-surface/07-VALIDATION.md
    - components/admin/report-queue.tsx
    - components/admin/sanction-history.tsx
    - tests/admin/blueprint-ui.test.ts
requirements-completed: [ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04]
completed: 2026-12-22
---

# Phase 7 Plan 15: 실DB·브라우저 체크포인트 Summary

관리자 보완 구현을 일회용 DB와 실제 브라우저에서 확인했고, 2026-12-22 사용자가 승인했다. 승인 시점에 아래 "승인 때 남아 있던 것"을 함께 알렸다. 항목별 판정과 근거는 `07-UAT.md` §5에 있다.

## 15-01 실DB
- 대상: 일회용 Supabase DB. 계획이 지정한 8개 스위트를 직렬로 1회 실행.
- 결과: 78/78 통과, 실패 0, skip 0, 762초. 권한 거부, rollback, 같은 키 재시도, 실제 2세션 경쟁, 공개 알림 대상, 구매권 보존 포함.
- 공유 DB의 0029는 이미 적용돼 있어 다시 적용하지 않고 권한·정책·트리거를 SELECT로 대조했다.

## 15-02 자동 검사
- unit `tests/admin` + `tests/commerce/actions.test.ts`: 548/548 통과. BUG-10·11 수정 뒤 `tests/admin` 538/538 통과.
- `tsc --noEmit`: 오류 0(새 워크트리는 `next typegen`을 먼저 실행해야 한다).
- ESLint: 이 phase에서 고친 `components/admin`, `tests/admin`은 통과. 저장소 전체는 **실패**(오류 2·경고 1) — 아래 참고.

## 15-02 브라우저
- 프로필 메뉴 진입, 탭·필터·신고 묶음·복귀 URL, 1440x900·390x844, light/dark, 키보드: 통과.
- 정지 30일 → 1일 → 7일 → 해제를 화면에서 실행해 이력과 DB가 일치. 빈 사유·Esc·전송 실패·두 번 클릭·다른 탭의 선행 변경도 통과.
- 블라인드 해제 뒤에만 선호작 계정에 공개 알림 1건, 확인 실패·재시도·새로고침 유지, 내부 사유 비노출: 통과.
- 마지막 두 묶음은 사용자 지시로 공유 DB의 `UAT검수작가`와 `[UAT] 변방의 기사`에서 실행하고 상태를 되돌렸다. 이력·감사 기록은 남아 있다.

## 발견한 버그
- BUG-11(사유 중복 표시): `4bd9df9`에서 수정.
- BUG-10(모바일 탭 이름 꺾임): 사용자가 고른 B안(여백 축소)으로 `bea89a4`에서 수정.

## 승인 때 남아 있던 것
- BUG-10·11은 승인 뒤 병합된 master 화면에서 확인해 닫았다(2026-12-22, `.planning/fixed/07-10`·`07-11`).
- 테스트로만 확인: 비관리자 메뉴 숨김·권한 회수 후 거부, 구독만 한 독자와 재검토 결과별 알림, 경고만 있는 사용자 행, 데이터가 있는 2페이지.
- 공개 알림 화면은 관리자 계정이 독자 역할을 겸해 확인했다. 관리자가 아닌 독자 계정으로는 보지 않았다.
- 200% 확대는 720x450 뷰포트로 대신했다.
- 저장소 전체 lint 실패는 다른 phase 파일이다: `components/moderation/suspension-notice.tsx:65,118`(Phase 29), `tests/author/subscriptions.test.ts:30`(Phase 28).

## Deviations from Plan
- 계획은 구현 task가 없는 검증 전용이지만, 사용자 지시로 BUG-10·11 수정을 이 브랜치에서 함께 했다.
- `STATE.md`·`ROADMAP.md`·`REQUIREMENTS.md`·SSOT·그래프는 총괄 세션이 갱신한다.
