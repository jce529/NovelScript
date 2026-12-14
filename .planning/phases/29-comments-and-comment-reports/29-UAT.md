---
phase: 29-comments-and-comment-reports
date: 2026-12-14
environment: "일회용 DB(anzafn…, 0059·0060 + 병렬 0061·0062 적용), next dev --webpack :3129, 내장 브라우저"
tester: Claude (Phase 29 세션) — 사용자 확인 대기
status: partial  # 사용자 "검증 끝" 전
requirements: [CMT-01, CMT-02, CMT-03, CMT-04, CMT-05, CMT-06]
---

# Phase 29 UAT — 댓글 · 댓글 신고 처리

공유 DB(`ymudwg`)에는 아무것도 적용하지 않았다. 계정은 `.uat29/seed.mjs`가 만든 UAT 전용 계정(writer·reader·unverified·admin·reader2)이며, 대상은 `UAT29 댓글 작품` 1화다.

## 결과 요약

| # | 시나리오 | 계정 · 화면 | 결과 |
|---|---|---|---|
| R1 | 하단 바 `댓글 8` → 패널 열림, 최신순·좋아요순 전환 | reader · 데스크톱 800px | 통과 |
| R2 | HTML/스크립트가 글자 그대로 표시됨(`<b>태그</b>…<script>`) | reader | 통과 |
| R3 | 작가 답글에 `작가` 배지·필명, 답글 들여쓰기, `답글 1개 더 보기` | reader | 통과 |
| R4 | 댓글 등록 → `댓글 9`, 본인 글 좋아요 1 | reader | 통과 |
| R5 | 본인 글은 수정·삭제만, 남의 글은 신고 | reader | 통과 |
| R6 | 스포일러 사유로 신고 → `신고가 접수됐어요` | reader | 통과 |
| R7 | Esc로 닫기 → 본문 scrollY 1000 유지, 포커스가 `댓글 9` 버튼으로 복귀 | reader | 통과 |
| M1 | 375px 하단 시트(배경 불투명), 가로 스크롤 없음(scrollWidth 375) | unverified · 모바일 | 통과 |
| M2 | 미인증 안내 `본인 확인 후 댓글을 쓸 수 있어요 · 본인 확인하기`, 답글 없음, 좋아요·신고 있음 | unverified | 통과 |
| A1 | `/admin?tab=comments` 탭 순서(작품·회차 신고 / 댓글 신고 / 작가 재검토 / 제재 이력), 미처리 목록 | admin · 데스크톱 | 통과 |
| A2 | 신고 상세 진입 | admin | **실패 → BUG-01 수정 후 통과** |
| A3 | 상세에 신고자 정보 없음(`신고자 정보는 공개되지 않습니다.`), 사유 집계, 작성자 이력 | admin | 통과 |
| A4 | 댓글 숨김: 내부·공개 사유 입력 → 확인 대화상자(대상·전달 사유) → 확정 → 상태 `관리자 숨김`, 조치 기록 `댓글 숨김`, `미처리 신고가 없습니다…` | admin | 통과 |
| N1 | 작성자 운영 알림: `작성한 댓글이 운영 정책에 따라 숨겨졌어요.` + 공개 사유만(내부 사유 없음), `role=alert` | reader2 | 통과 |
| N2 | `확인했습니다` → 알림 사라짐, 포커스가 본문(main)으로 이동 | reader2 | 통과 |
| R8 | 숨긴 댓글이 작성자·동작 없이 `관리자에 의해 숨겨진 댓글`로 표시, 개수 9→8 | reader2 | 통과 |
| S1 | 스튜디오 설정 `댓글 허용 중` → 인라인 확인(UI-SPEC 문구) → `댓글 끄기` → `댓글 닫힘` | writer | 통과 |
| S2 | 닫힌 작품 뷰어: `작가가 댓글을 닫았어요`, 입력창·답글·수정·삭제·신고 없음, 목록은 읽기 가능 | writer | 통과 |
| D1 | 다크 모드 댓글 패널(대비·작가 배지·자리표시) | writer | 통과 |

## BUG-01 (UAT에서 발견, 수정 완료)

`/admin/comments/{reportId}`가 오류 경계(`목록을 불러오지 못했습니다`)만 보였다. 원인은 서버 페이지가 `'use client'` 모듈에서 `commentLocation`·`COMMENT_ROLE_LABELS`·`ACTION_TYPE_LABELS`를 가져온 것이다. 단위 테스트는 client 경계가 없어서 잡지 못했다.
- 수정 `2b9e205`: 값을 `lib/admin/display-labels.ts`로 옮겼다. 기존 client 모듈은 다시 export한다.
- 회귀 테스트 `tests/admin/server-client-boundary.test.ts`: `app/` 아래 서버 파일이 client 모듈에서 컴포넌트가 아닌 값을 가져오면 실패한다. 수정 전 코드에서 정확히 3건을 잡는 것을 확인했다.
- 문서 `bugs/BUG-01-admin-comment-detail-client-import.md`(fixed, 사용자 검증 후 bug-complete)

## 미검증 · 부분 검증 (통과로 표시하지 않음)

| 항목 | 상태 | 재실행 조건 |
|---|---|---|
| 390px 폭 | 미검증(375px만 확인) | `resize_window 390x844` 후 M1·M2 반복 |
| 200% 확대 | 미검증 | 브라우저 확대 200% 또는 1280→640 폭에서 패널·관리자 폼 |
| 브라우저 두 탭 stale 복구(`stale_target`) | 브라우저 미검증. DB 통합 테스트 7번(두 세션 경합)으로 계약은 확인 | 관리자 두 탭으로 같은 신고에 동시 조치 |
| 댓글 정지·계정 정지 화면 | DB 통합 테스트 8·9번으로 계약 확인, 브라우저 미검증 | 관리자 `댓글 정지` 후 대상 계정 뷰어 확인 |
| 스크린리더 실제 낭독 | 역할·`aria-live`·포커스 이동만 DOM으로 확인 | NVDA 등 |

## 남은 데이터

일회용 DB에 UAT 댓글 9개, 신고 1건(처리됨), `comment_hide` 감사 1행, 작성자 알림 1건(확인됨)이 남는다. `UAT29 댓글 작품`은 현재 **댓글 닫힘** 상태다.
