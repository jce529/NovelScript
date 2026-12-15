# Phase 25: 본인 확인 수단 연결 - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-15
**Phase:** 25-identity-verification
**Areas discussed:** SMS 공급자, 화면 위치·진입점, 연결 해제, 이미 다른 계정에 붙은 소셜, 미인증 안내, 요구사항 ID

---

## SMS 공급자 (선행 조건)

| Option | Description | Selected |
|--------|-------------|----------|
| 소셜 연결만 먼저 | 번호 인증은 미룸, SMS 비용 0 | ✓ |
| 국내 업체(솔라피 등) | 건당 약 18원, 발신번호 등록·Send SMS Hook 구현 | |
| Twilio | 건당 약 75원($0.0524), 대시보드 설정만 | |

**User's choice:** 소셜 연결만 먼저

## 화면 위치·진입점

| Option | Description | Selected |
|--------|-------------|----------|
| /account 안 '본인 확인' 섹션 | 독자·작가 공용, Phase 32가 옮겨 담음 | ✓ |
| 별도 페이지 /account/verify | 단독 화면, /account엔 요약+링크 | |

| Option | Description | Selected |
|--------|-------------|----------|
| 온 곳으로 복귀 | 발행 화면 또는 /account로, 완료 알림 | ✓ |
| 항상 /account | 단순 | |

## 연결 해제

| Option | Description | Selected |
|--------|-------------|----------|
| 해제 버튼 없음 | 순차 재사용 어뷰징 차단 | ✓ |
| 해제 허용 + 경고 | 재사용 어뷰징 남음 | |
| 해제 허용, 재사용 잠금 | 기록 테이블 필요 | |

## 이미 다른 계정에 붙은 소셜

첫 질문에 사용자가 "다른 업계에선 어떻게 하는지 리서치하고 결정"이라고 답해 웹 검색(Unity·Medal·Better Auth·Ory·챌린지클래스)을 한 뒤 다시 물었다. 결과: 막고 이유를 알리며 그 소셜을 가진 계정으로 로그인하라고 안내하는 방식이 공통이고, 합치기는 드물다.

| Option | Description | Selected |
|--------|-------------|----------|
| 막고 안내 (업계 공통) | 다른 소셜 / 그 계정으로 로그인 / 탈퇴 시 풀림 안내 | ✓ |
| 막고 안내 + 문의 경로 | 운영 수동 처리 | |
| 계정 합치기 | 별도 phase | |

## 미인증 안내

| Option | Description | Selected |
|--------|-------------|----------|
| 발행 설정에서 미리 | 유료 선택지 잠금 + 확인 링크, 실패 오류에도 링크 | ✓ |
| 위 + 스튜디오 배너 | | |

| Option | Description | Selected |
|--------|-------------|----------|
| 계정 설정에서만 | 뷰어엔 표시 없음 | ✓ |
| 뷰어에서도 한 번 | | |

## 요구사항 ID

AUTH-09(소셜 연결·상태 표시), AUTH-10(중복 연결 차단·해제 없음), AUTH-11(발행 설정 사전 안내) — 사용자 승인 "이대로 작성". 번호 인증은 ID 없이 미룸.

## Claude's Discretion

배지·버튼 모양, 연결 버튼 순서, 알림 형태, 번호 인증 자리 표시 여부(UI-SPEC), OAuth 왕복 중 복귀 경로 전달 방식.

## Deferred Ideas

번호(SMS) 인증, 계정 합치기, 운영자용 연결 해제, 뷰어 안의 미인증 안내.
