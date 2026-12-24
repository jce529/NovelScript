---
phase: 24
status: complete
completed: 2026-12-24
requirements: [AUTH-04, AUTH-05, AUTH-06, AUTH-07, AUTH-08]
files_modified:
  - lib/auth/email-password.ts
  - lib/auth/password-actions.ts
  - components/auth/EmailAuthForms.tsx
  - app/login/page.tsx
  - app/signup/page.tsx
  - app/auth/forgot-password/page.tsx
  - app/auth/reset-password/page.tsx
  - lib/chapters/actions.ts
  - supabase/migrations/0051_verified_account_gates.sql
  - tests/auth/email-password.test.ts
  - tests/auth/password-actions.test.ts
  - tests/chapters/publish-verification.test.ts
---

# Phase 24 요약: 이메일 가입·비밀번호 로그인 + 미인증 계정 제한

GSD plan 없이 사용자와의 대화로 범위를 확정해 구현했다(정식 phase로 사후 등록).

## 결정 (2026-11-11)
- 이메일 인증 메일 필수 · 비밀번호 재설정 포함 · 소셜과 같은 이메일은 자동 연결하지 않고 "이미 가입" 안내.
- 본인 확인 = 카카오·구글 연결 또는 번호 인증(이메일 인증은 별개). 번호 인증 화면은 Phase 25로 분리.
- 미인증 계정: 랭킹 입력 지표(조회·완독)를 새로 집계하지 않음(기존 누적 유지), 유료 회차 발행 불가. 무료 발행·초안·AI 작성은 허용.

## 구현
- 서버 액션 `signInWithPasswordAction` / `signUpWithPasswordAction` / `requestPasswordResetAction` / `updatePasswordAction`. 인증·재설정 링크는 기존 `/auth/callback` 재사용. 소프트 삭제 계정은 소셜 경로와 같은 정책.
- 0051: `user_is_verified`, `is_verified_account`, `increment_chapter_view`·`complete_chapter` 미인증 제외, `chapters` 유료 발행 트리거(`verification_required_for_paid`).

## 검증
- 단위 테스트(`tests/auth`, `tests/chapters/publish-verification.test.ts`), `tsc`, eslint 통과.
- 일회용 DB: 미인증/인증 로그인, `handle_new_user`(프로필·지갑), 유료 발행 차단·허용, 조회수 집계 제외를 스크립트로 확인.

## 실제 메일 확인 (2026-12-23, 공유 DB + next dev, 사용자가 휴대폰으로 진행)

커스텀 SMTP(Gmail)를 설정하고 임시 외부 주소로 진행했다. 결과는 인증 서버 로그와 DB로 대조했다.

| 항목 | 결과 |
|---|---|
| 가입·인증 메일 수신 | PASS |
| 이메일 인증, 프로필·지갑 생성 | PASS |
| 인증 링크 뒤 자동 로그인(메일 앱에서 열었을 때) | FAIL: 인증은 됐지만 "로그인에 실패했습니다" 표시. BUG-01로 수정, 2026-12-24 새 링크로 재확인 PASS |
| 이메일·비밀번호 로그인 | PASS |
| 재설정 메일 → 새 비밀번호 저장 | PASS (유효한 재설정 링크, 코드 교환 성공) |
| 로그아웃 뒤 재로그인 | PASS |

AUTH-07·08의 공유 DB 상태(0051 미적용):
- AUTH-07: 완독 기록은 0052·0053, 랭킹 집계는 0062가 미인증 계정을 뺀다. 랭킹은 `view_count`를 쓰지 않는다. 화면용 조회수에는 미인증 계정의 조회도 더해지며, 그대로 두기로 했다(2026-12-23 사용자 결정).
- AUTH-08: 서버 액션(`publishChapterAction`)이 막지만 DB 트리거는 없었다. 일회용 DB에서 트리거를 뺀 상태로 시험해 보니 로그인 권한의 직접 UPDATE로 유료 발행이 됐다. 0070(0051의 유료 발행 차단만 분리)이 이를 막는다. 2026-12-23 공유 DB에 적용했다(사용자 지시). DB 테스트: 새 테스트 8건, 유료 회차·DB 경계 관련 기존 8개 파일 통과.

## 완료 (2026-12-24)
사용자가 메일 템플릿을 바꾼 뒤 가입·재설정을 실제 메일로 다시 확인했다. BUG-01은 닫았다(`.planning/fixed/24-01 메일 링크 다른 브라우저 인증 수정.md`).

## 남은 일
- 배포할 때 Supabase Site URL을 실제 도메인으로 바꾼다(메일 링크가 Site URL로 열린다).
- 0051은 공유 DB에 적용하지 않는다: 그 안의 `complete_chapter`가 0052·0053보다 오래된 버전이다.
- Supabase 대시보드: Email provider 허용·Confirm email·Redirect URLs·SMTP.
- 번호(SMS) 인증은 미룸. 소셜 연결 화면은 Phase 25에서 완료.
