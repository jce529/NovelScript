---
phase: 25
slug: identity-verification
status: validated
validated: 2026-12-21
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-15
---

# Phase 25 — Validation Strategy

> 실행 중 피드백 샘플링을 위한 phase별 검증 계약. 근거: `25-RESEARCH.md` §Validation Architecture, `25-01/02/03-PLAN.md`의 task별 `<automated>` 명령.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest (`package.json` `"test": "vitest run"`) |
| **Config file** | `vitest.config.ts` — `tests/**/*.test.ts`를 내용 기반으로 `unit`/`db` 프로젝트에 자동 분류(DB 마커 포함 파일만 `db`). 새 테스트 파일은 설정 수정 없이 `unit`에 들어간다. |
| **Quick run command** | `npx vitest run --project unit tests/auth tests/chapters/publish-verification.test.ts tests/studio/paid-publish-lock.test.ts` |
| **Full suite command** | `npx vitest run --project unit` + `npx tsc --noEmit` + `npm run lint` |
| **Estimated runtime** | quick 약 20초, full 약 120초 |

이 phase의 신규 테스트는 모두 순수 함수·`renderToStaticMarkup`·모킹 기반이라 공유 Supabase에 접근하지 않는다(`unit` 프로젝트 전용).

---

## Sampling Rate

- **After every task commit:** 해당 task의 `<automated>` 명령(아래 지도). 필요 시 Quick run command.
- **After every plan wave:** Full suite command (`unit` 전체 + `tsc --noEmit` + `lint`).
- **Before `/gsd:verify-work`:** Full suite green + 수동 게이트 통과.
- **Max feedback latency:** 60초.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 25-01-01 | 01 | 1 | AUTH-09, AUTH-10 | T-25-01 | 이메일 identity는 인증 근거 제외, google/kakao identity 또는 `phone_confirmed_at`만 확인됨. TS 기준이 0052 SQL(`provider in ('google','kakao')`, `phone_confirmed_at is not null`)과 일치(드리프트 가드) | unit | `npx vitest run --project unit tests/auth/verification.test.ts` | task 안에서 생성 | ✅ green |
| 25-01-02 | 01 | 1 | AUTH-09, AUTH-10 | T-25-02 | `intent=link` 성공 시 `identity=linked` 부착·쿼리/해시 보존, `identity_already_exists`→already_linked, `access_denied`(코드 없음)→cancelled, 그 외 failed, 외부·무효 `next`는 `/account`, 내 identity에 이미 있는 provider는 오류 아님, 기존 로그인·탈퇴 분기 유지 | unit(모킹) | `npx vitest run --project unit tests/auth/identity-link.test.ts tests/auth/identity-link-callback.test.ts tests/auth/account-deletion-ui.test.ts` | task 안에서 생성 (`account-deletion-ui.test.ts`는 기존) | ✅ green |
| 25-01-03 | 01 | 1 | AUTH-09, AUTH-10 | T-25-03 | 서버 `verified`가 참일 때만 성공 토스트, cancelled 중립·failed 오류, already_linked는 인라인에 위임, 소비 후 identity 쿼리만 제거·재알림 없음 | unit | `npx vitest run --project unit tests/auth/link-result-toast.test.ts` | task 안에서 생성 | ✅ green |
| 25-02-01 | 02 | 2 | AUTH-09, AUTH-10 | T-25-05, T-25-06 | 상태 1/2/3 렌더(배지·버튼·번호 인증/해제 UI 없음), 중복 안내 3줄·`role=alert`, `id="identity-verification"` section·`aria-labelledby`·`scroll-mt`, `linkIdentity` provider 화이트리스트(kakao·google) | unit(`renderToStaticMarkup` + 모킹) | `npx vitest run --project unit tests/auth/identity-verification-section.test.ts tests/auth/identity-link-buttons.test.ts` | task 안에서 생성 | ✅ green |
| 25-02-02 | 02 | 2 | AUTH-09, AUTH-10 | T-25-04 | 서버 `getUser()` 결과만 배지에 사용, 섹션은 이메일 바로 아래, `next` 정리·`/account` 기본값, 기존 비로그인·탈퇴 차단과 BYOK/탈퇴 UI 유지 | unit | `npx vitest run --project unit tests/auth/identity-verification-section.test.ts tests/auth/account-deletion-ui.test.ts` | 25-02-01에서 생성 / 기존 | ✅ green |
| 25-02-03 | 02 | 2 | AUTH-09, AUTH-10 | T-25-04, T-25-05 | 대시보드 설정·실제 소셜 왕복(수동). 직전 자동 회귀만 실행 | unit + 수동 | `npx vitest run --project unit tests/auth` | ✅ | ✅ green |
| 25-03-01 | 03 | 2 | AUTH-11 | T-25-07 | 미확인 유료 `publishChapterAction`은 0051 미적용에서도 가격 변경 없이 `verificationRequired:true`, 무료 통과, 0051 `verification_required_for_paid` 오류 동일 신호, 메시지에 "번호 인증" 없음, `getChapterAction`이 `isVerified` 반환 | unit(모킹) | `npx vitest run --project unit tests/chapters/publish-verification.test.ts` | 기존 파일 수정 또는 task 안에서 생성 | ✅ green |
| 25-03-02 | 03 | 2 | AUTH-11 | T-25-08, T-25-09 | `derivePublishToolbar` 네 상태(미확인 새 무료 / 미확인 저장 유료 / 확인 후 / 서버 오류), 저장된 `price_tier`를 null로 조용히 바꾸지 않음, `PaidLockNotice` 확인 링크 `/account?next=…#identity-verification` | unit | `npx vitest run --project unit tests/studio/paid-publish-lock.test.ts tests/chapters/publish-verification.test.ts` | task 안에서 생성 | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

### 요구사항 → task 커버리지

| Req ID | 자동 검증 task | 수동 검증 |
|--------|----------------|-----------|
| AUTH-09 (소셜 확인 상태 판정·표시) | 25-01-01, 25-01-02, 25-01-03, 25-02-01, 25-02-02 | 아래 1·2·3 |
| AUTH-10 (연결 플로우·취소·중복) | 25-01-02, 25-01-03, 25-02-01, 25-02-02 | 아래 3·4·5·7 |
| AUTH-11 (미인증 유료 발행 잠금) | 25-03-01, 25-03-02 | 아래 6 (0051 DB 방어선은 일회용 DB 기존 통합 테스트 참조) |

---

## Wave 0 Requirements

신규 테스트 파일은 모두 해당 task 안에서(`tdd="true"`, RED 먼저) 생성되며, 별도 사전 스캐폴드·프레임워크 설치·설정 변경은 필요 없다. 모든 task가 자신의 `<automated>`를 직접 갖는다.

- [x] `tests/auth/verification.test.ts` — 25-01-01 안에서 생성
- [x] `tests/auth/identity-link.test.ts`, `tests/auth/identity-link-callback.test.ts` — 25-01-02 안에서 생성
- [x] `tests/auth/link-result-toast.test.ts` — 25-01-03 안에서 생성
- [x] `tests/auth/identity-verification-section.test.ts`, `tests/auth/identity-link-buttons.test.ts` — 25-02-01 안에서 생성
- [x] `tests/chapters/publish-verification.test.ts` — 25-03-01 안에서 수정/생성
- [x] `tests/studio/paid-publish-lock.test.ts` — 25-03-02 안에서 생성 (`derivePublishToolbar` 순수 함수 단위 테스트 + `PaidLockNotice` 렌더)
- [x] 프레임워크 설치 불필요 (vitest 기존)

Wave 0 선행 없이도 연속 task 무자동검증 구간이 없으므로 `wave_0_complete: true`.

---

## Manual-Only Verifications

공유 Supabase는 **설정 확인 + 최소 연결 왕복**만 한다. 취소·중복·탈퇴 후 재연결처럼 계정/데이터를 소모·변경하는 시나리오는 **일회용 환경에서만** 수행한다. 대부분 25-02-03(checkpoint:human-action)에서 수행한다.

| Behavior | Requirement | Why Manual | Test Instructions | Result (2026-12-21, 공유 DB, 사용자 직접 확인·총괄 세션 기록) |
|----------|-------------|------------|-------------------|--------|
| 1. Supabase 대시보드 Authentication → **Enable Manual Linking** 켜짐(공유·일회용 각각) | AUTH-09, AUTH-10 | 대시보드 설정은 CLI/API 자동화 불가 | 켠 뒤 버튼 동작 확인. 일회용에서 한 번 끄고 버튼을 눌러 `failed` 토스트(Pitfall 3) 확인 후 다시 켠다. | **PASS.** 처음엔 꺼져 있어 `404 manual_linking_disabled` → 앱이 failed 토스트(설계대로, Pitfall 3 실증). 사용자가 공유 프로젝트에서 켬. |
| 2. Kakao·Google provider 활성, **Redirect URLs 허용 목록**에 `…/auth/callback`(쿼리 포함) 허용, Kakao `account_email` 동의 항목 또는 "Allow users without an email" 설정 | AUTH-09, AUTH-10 | 외부 대시보드·카카오 개발자 콘솔 설정 | 공유·일회용 모두 설정값 확인(스크린샷/목록 대조). Pitfall 4·5. | **PASS.** google·kakao 활성(`/auth/v1/settings`). Redirect URL은 localhost:3000 왕복 성공으로 간접 확인. |
| 3. 이메일 가입 테스트 계정으로 카카오·구글 각각 연결 → 복귀 토스트·`확인됨` 배지 | AUTH-09, AUTH-10 | 실제 OAuth 동의 화면 왕복 | 공유 Supabase에서는 **최소 1회 연결·복귀 왕복만** 확인. 반복 시나리오는 일회용에서. | **PASS (구글).** 이메일 전용 계정 `p25-uat-1221@novelscript.test`에 구글 연결 → 상태 3(로그인 방식 이메일·확인됨·구글 연결됨·버튼 없음). 회차 화면 유료 잠금 해제·가격 셀렉트 노출 확인(발행 안 함). 복귀 토스트는 사용자 Chrome에서 진행돼 에이전트가 직접 보지 못함. |
| 4. 두 번째 이메일 계정으로 같은 소셜 연결 시도 → `already_linked` 인라인 블록 | AUTH-10 | 실제 identity 유일성 충돌 필요, 계정 오염 위험 | **일회용 환경만.** 인라인 `role=alert` 블록과 3줄 안내 확인. | **PASS.** 카카오·구글 둘 다 인라인 `role=alert` 블록 확인. 계획(일회용만)과 달리 공유 DB에서 수행(사용자 판단). |
| 5. 동의 화면에서 취소 → `cancelled` 중립 토스트 | AUTH-10 | 실제 provider 취소 응답(`access_denied`) 필요 | **일회용 환경만.** 오류 콜백의 `error`/`error_code` 값이 분류 표와 맞는지 확인. | **생략** (사용자 결정). 분류 표는 unit(`identity-link`·`identity-link-callback`)으로만 검증. |
| 6. 0051 공유 DB 적용 | AUTH-11 | 공유 DB 마이그레이션은 배포(발행 영역 잠금 안내 포함) 이후 별도 사람 단계. 적용 직후 이메일 전용 기존 가입자는 유료 발행 불가가 됨 | **이 phase 실행 범위 밖.** 위 1·2·3이 공유 Supabase에서 통과하고 잠금 UI가 배포된 뒤 별도 수동 단계로 적용. 서버 트리거 자체 검증은 일회용 DB의 기존 `tests/comments/phase29-integration.database.test.ts` 등을 사용(공유 DB 금지). | **범위 밖 — 미적용 그대로.** |
| 7. 탈퇴 계정의 소셜 재연결(D-11 실증): 계정 A에 카카오 연결 → A 탈퇴 → 계정 B에 같은 카카오 연결 성공 | AUTH-10 | 실제 탈퇴·identity 해제 동작은 GoTrue 서버 동작 | **일회용 환경만.** 성공하면 3번째 안내문 문구가 사실과 일치함을 확인. | **PASS.** 구글로 가입한 기존 계정을 탈퇴한 뒤 같은 구글을 p25 계정에 연결 성공 → 3번째 안내문이 사실과 일치. 공유 DB에서 수행(사용자 판단). |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify (8/8 task, 25-02-03은 `tests/auth` 회귀 + `human-check`)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify (실행 순서 01-01 → 01-02 → 01-03 → 02-01 → 02-02 → 02-03 → 03-01 → 03-02 전부 자동 명령 보유, 최대 공백 0)
- [x] Wave 0 covers all MISSING references (신규 테스트는 모두 task 안에서 생성, 사전 스캐폴드 불필요)
- [x] No watch-mode flags (`vitest run`만 사용)
- [x] Feedback latency < 60s
- [x] `nyquist_compliant: true` set in frontmatter

**추가 수동 확인 (2026-12-21, 공유 DB):** 상태 2(구글 가입·카카오 가입 각각 확인됨, 연결 버튼 없음) PASS. 미확인 작가 유료 잠금(Lock 아이콘, `aria-disabled`, `aria-describedby`, `확인하러 가기` → `/settings/account?next=…`) PASS.

**자동 검증 (실행 세션, 2026-12-17):** tsc 0, unit 279파일 4533/4533, lint는 Phase 28 기존 경고 1건만. 일회용 DB 테스트는 사용자 결정으로 미실행(이 phase는 DB 변경 없음).

**Approval:** validated 2026-12-21 — 수동 1·2·3·4·7 PASS, 5 생략(사용자 결정), 6 범위 밖. 코드 수정 없음.
