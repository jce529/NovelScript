# Phase 25: 본인 확인 수단 연결 - Research

**Researched:** 2026-12-15
**Domain:** Supabase Auth manual identity linking(`linkIdentity`) + Next.js 16 App Router 계정 화면
**Confidence:** HIGH (GoTrue 소스·설치된 auth-js 소스·저장소 코드로 확인). 단 공유 Supabase의 호스팅 GoTrue 버전·대시보드 설정은 원격 접속 금지라 미확인(MEDIUM, 수동 확인 항목으로 분리).

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- D-01 카카오·구글 연결만. 번호(SMS) 인증은 미룸.
- D-02 번호 인증 자리는 "준비 중" 또는 숨김 — UI-SPEC에서 **숨김**으로 확정. `user_is_verified`의 `phone_confirmed_at` 분기는 그대로.
- D-03 이메일 인증은 본인 확인이 아님. 이메일이 같아도 자동 연결 없음. 연결은 로그인한 사용자가 직접 시작(manual identity linking).
- D-04 `/account` 안 '본인 확인' 섹션, 이메일 바로 아래. 독자·작가 공용.
- D-05 상태 배지, 연결 수단 행, 연결 버튼. 이미 확인된 계정에는 더 연결하라고 권하지 않음.
- D-06 섹션은 독립 컴포넌트(Phase 32가 허브로 옮겨 담음).
- D-07 연결 후 시작한 화면으로 복귀 + '본인 확인을 마쳤어요' 알림. 복귀 주소는 `safeReturnPath`로 검증.
- D-08 해제 버튼 없음. D-09 해제는 문의·탈퇴로.
- D-10 이미 다른 계정에 붙은 소셜은 막고 안내(계정 합치기 없음). 안내 ① 다른 소셜 ② 그 계정으로 로그인 ③ 탈퇴하면 풀림.
- D-11 ③은 research에서 soft delete 뒤 재연결 가능 여부 확인 후 결정.
- D-12 그 밖의 연결 실패는 시작 화면 복귀 + 계정 상태 불변 + 짧은 오류 알림.
- D-13 발행 설정에서 유료 잠금 + "확인하러 가기" 링크. 스튜디오 상단 배너 없음.
- D-14 발행 실패 오류(`VERIFICATION_REQUIRED_PAID_MESSAGE`)에도 같은 경로 링크, "번호 인증" 문구 제거.
- D-15 미인증 독자에게는 계정 설정에서만 안내(뷰어 안내 없음).
- D-16 0051 미적용 환경에서도 화면 판정이 동작해야 함. 판정 기준은 `user_is_verified`와 동일(google·kakao identity 또는 `phone_confirmed_at`). 방식은 planner 결정.

### Claude's Discretion
- 상태 배지·버튼 모양, 연결 버튼 순서(카카오 먼저 권장), 완료·오류 알림 형태.
- 번호 인증 자리 표시 여부(UI-SPEC에서 숨김으로 확정).
- 시작 화면 정보를 OAuth 왕복 동안 넘기는 방식(`next` 쿼리 재사용 등).

### Deferred Ideas (OUT OF SCOPE)
- 번호(SMS) 인증, 계정 합치기, 운영자용 소셜 연결 해제, 뷰어 안의 미인증 독자 안내.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AUTH-09 | `/account` 본인 확인 섹션에서 카카오·구글 연결, 확인 상태 표시, 연결 후 시작 화면 복귀 | `linkIdentity` PKCE 왕복(§Q2·Q3), `next` 복귀(§Q5), 서버 판정(§Q4), 독립 컴포넌트(§Q7) |
| AUTH-10 | 이미 다른 계정에 연결된 소셜은 막고 안내, 해제·합치기 없음 | `identity_already_exists` 콜백 쿼리 판별(§Q2), D-11 결론(§Q1) |
| AUTH-11 | 미인증 작가에게 발행 설정에서 유료 잠금 안내 + 링크, 서버 오류 문구에도 링크 | 변경 지점·문구 사용처(§Q6) |
</phase_requirements>

## Summary

**마이그레이션은 필요 없다(0063 미사용).** 화면의 인증 판정은 서버에서 이미 호출하는 `supabase.auth.getUser()`의 `user.identities`(provider google/kakao)와 `user.phone_confirmed_at`만으로 `user_is_verified`와 같은 결과를 낸다. 0051 적용 여부와 무관하게 동작하고, 새 SECURITY DEFINER RPC가 없어 `mcp_reject_oauth_caller` 가드·read-boundary 분류 부담도 없다. DB의 최후 방어선(0051 트리거)은 그대로다.

**D-11은 "탈퇴하면 같은 소셜을 다른 계정에 연결할 수 있다"로 확정**한다(HIGH). 근거는 두 겹이다. (1) 이 저장소 `softDeleteAccount`는 `deleteUser(userId, true)` **앞에** `purge_account_data`(0028)를 호출하고, 이 함수가 `delete from auth.identities where user_id = p_owner`로 identity 행을 **물리 삭제**한다(`tests/auth/account-deletion.test.ts:46,87`이 삭제 후 0행을 검증). 따라서 GoTrue 동작과 무관하게 연결이 풀린다. (2) GoTrue 자체의 soft delete도 `SoftDeleteUserIdentities`로 identity의 `provider_id`를 해시로 덮어써 같은 소셜 계정과 매칭되지 않게 한다. 그러므로 UI-SPEC의 조건부 3번 안내문은 **표시한다**. 단 탈퇴는 되돌릴 수 없으므로 문구에 "되돌릴 수 없어요"를 유지한다.

`linkIdentity`는 설치된 `@supabase/auth-js` 2.112.4에서 PKCE로 동작하며, 기존 `/auth/callback`의 `exchangeCodeForSession`을 그대로 재사용한다. 단 **오류 경로는 `code`가 없이 `error`/`error_code`/`error_description` 쿼리로 오므로** 현재 콜백(`code` 없으면 곧바로 `/auth/auth-code-error`)을 고쳐야 한다. 가장 중요한 판별: 중복 연결은 `error_code=identity_already_exists`(`error=server_error`), 동의 취소는 `error=access_denied`이면서 `error_code` 없음, Manual linking 꺼짐은 콜백이 아니라 `linkIdentity()` 호출 자체의 `error.code === 'manual_linking_disabled'`(HTTP 404)로 즉시 돌아온다.

**Primary recommendation:** 마이그레이션 없이 `lib/auth/verification.ts`(순수 판정 함수) + `lib/auth/identity-link.ts`(오류 분류·쿼리 조립) + 독립 컴포넌트 4개로 구현하고, `/auth/callback`에 `intent=link` 분기를 추가해 결과를 `?identity=linked` / `?identity_error=…`로 `next`에 붙여 돌려보낸다.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| 인증 상태 판정(`verified`, `providers`) | Frontend Server (RSC / server action) | — | `getUser()`는 서버에서 인증 서버에 확인된 값. 클라이언트 `getSession()` 신뢰 금지 |
| `linkIdentity` 시작 | Browser / Client | — | PKCE code verifier를 브라우저 쿠키에 저장하고 `window.location.assign`으로 이동하는 SDK 동작(`createBrowserClient`, 로그인 페이지와 같은 방식) |
| 코드 교환·오류 분류·복귀 리다이렉트 | Frontend Server (route handler `/auth/callback`) | — | 쿠키 세션 갱신, 탈퇴 계정 처리, `safeReturnPath` 검증이 이미 여기 있음 |
| 완료·오류 토스트 | Browser / Client | — | sonner `toast`, URL 정리(`router.replace`) |
| 유료 발행 최종 차단 | Database (0051 트리거) | API(`publishChapter` 오류 매핑) | UI 잠금은 미리 알리는 용도일 뿐 신뢰 경계가 아님 |
| 발행 영역 잠금 표시 | Browser / Client (회차 페이지는 `'use client'`) | Frontend Server(`getChapterAction`이 `isVerified` 제공) | 페이지가 클라이언트 컴포넌트라 서버 액션 응답으로 받아야 함 |
| 공급자 설정(Manual linking, Kakao 이메일) | 외부(Supabase 대시보드) | — | 사용자가 대시보드에서 설정 |

## Standard Stack

신규 패키지 없음. 설치된 버전만 쓴다.

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@supabase/supabase-js` | 2.112.4 [VERIFIED: node_modules/@supabase/supabase-js/package.json] | `auth.linkIdentity`, `auth.getUser` | 프로젝트 기존 사용 |
| `@supabase/auth-js` | 2.112.4 [VERIFIED: node_modules/@supabase/auth-js/package.json] | `linkIdentity` 구현(`GoTrueClient.ts:4555-4636`) | supabase-js 내장 |
| `@supabase/ssr` | ^0.12.5 [VERIFIED: package.json] | 브라우저 클라이언트 `flowType: 'pkce'`(`createBrowserClient.js:44`) | 기존 `lib/supabase/client.ts` |
| `next` | 16.3.2 [VERIFIED: package.json] | App Router, `searchParams`는 Promise(`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md:67-96`) | 기존 |
| `sonner` | ^2.0.8 | 토스트(`app/layout.tsx`에 `Toaster` 있음) | 기존 |

### Supporting
기존 shadcn `Button`·`Badge`·`Separator`, lucide-react 아이콘만 사용(UI-SPEC "신규 shadcn 추가 없음").

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `getUser()` 서버 판정 | 새 RPC 0063(`is_verified_account` 재사용 포함) | 아래 §Q4. RPC는 가드·분류·공유 DB 적용 순서 부담. 이득은 판정 로직이 SQL 한 곳에 있다는 점뿐 |

**Installation:** 없음. **Package Legitimacy Audit:** 신규 외부 패키지가 없으므로 해당 없음(slopcheck 불필요).

## Architecture Patterns

### System Architecture Diagram

```
[/account (RSC)] --getUser()--> verified/providers 계산 --props--> IdentityVerificationSection
        |                                                             |
        |                                              IdentityLinkButtons ('use client')
        |                                                             | linkIdentity({provider, redirectTo})
        |                                                             v   (PKCE verifier -> 쿠키)
        |        GoTrue GET /user/identities/authorize  --404 manual_linking_disabled--> 즉시 error 토스트(failed)
        |                                                             | 200 url -> window.location.assign
        |                                                             v
        |                                              Kakao / Google 동의 화면
        |                     취소(access_denied) / 승인 --> GoTrue /callback (linkIdentityToUser)
        |                                                             |
        |        성공: redirect_to?code=...        실패: redirect_to?error=..&error_code=..&error_description=..
        |                                                             v
        +<-------------------------- /auth/callback (route handler) ----------------------------+
              intent=link:  error 쿼리 분류 -> identity_error=already_linked|cancelled|failed
                            code 교환 -> 탈퇴계정 검사 -> identity=linked
              redirect: safeReturnPath(next) + 결과 쿼리 (already_linked는 /account#identity-verification)
                                  |
                                  v
                    LinkResultToast (client): 쿼리 1회 읽고 toast -> router.replace로 쿼리 제거
```

### Recommended Project Structure
```
lib/auth/
├── verification.ts        # getIdentityVerification(user): {verified, providers}  (순수, 서버·클라 공용)
├── identity-link.ts       # classifyLinkError(), LINK_QUERY 키 상수, appendQuery(path, params)
components/account/
├── IdentityVerificationSection.tsx   # 프레젠테이션(서버 렌더 가능, 'use client' 아님)
├── IdentityLinkButtons.tsx           # 'use client' — linkIdentity 호출·대기 상태
├── IdentityLinkNotice.tsx            # 'use client' — already_linked 인라인 블록(닫기)
├── LinkResultToast.tsx               # 'use client' — 쿼리 읽고 토스트·URL 정리
components/studio/PaidLockNotice.tsx  # 발행 영역 잠금 안내 한 줄
```

### Pattern 1: 서버 판정 (D-16, §Q4)
```typescript
// lib/auth/verification.ts  — user_is_verified(0052)와 같은 기준
// SQL: identities.provider in ('google','kakao') OR users.phone_confirmed_at is not null
import type { User } from '@supabase/supabase-js';

export const VERIFYING_PROVIDERS = ['google', 'kakao'] as const;
export type VerifyingProvider = (typeof VERIFYING_PROVIDERS)[number];

export function getIdentityVerification(user: Pick<User, 'identities' | 'phone_confirmed_at'>) {
  const providers = VERIFYING_PROVIDERS.filter((p) => user.identities?.some((i) => i.provider === p));
  const verified = providers.length > 0 || Boolean(user.phone_confirmed_at);
  return { verified, providers };
}
```
`phone_confirmed_at?: string`은 `User` 타입에 있다(`auth-js/src/lib/types.ts:508`). 빈 문자열 방어로 `Boolean()`.

### Pattern 2: 콜백 오류 판별 (§Q2)
```typescript
// lib/auth/identity-link.ts
export type LinkFailure = 'already_linked' | 'cancelled' | 'failed';
export function classifyLinkError(q: { error?: string|null; error_code?: string|null }): LinkFailure {
  if (q.error_code === 'identity_already_exists') return 'already_linked';
  if (q.error === 'access_denied' && !q.error_code) return 'cancelled'; // 공급자에서 사용자가 거부
  return 'failed';
}
// Source: supabase/auth internal/api/external.go getErrorQueryString (아래 §Q2 근거)
```

### Pattern 3: 클라이언트 버튼
```typescript
// IdentityLinkButtons.tsx ('use client')
const supabase = createClient(); // lib/supabase/client.ts
const redirectTo = `${window.location.origin}/auth/callback?${new URLSearchParams({ next: safeReturnPath(returnTo), intent: 'link', provider })}`;
const { error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo } });
if (error) { /* manual_linking_disabled 등: 대기 해제 + toast.error(failed 문구) */ }
// 성공하면 브라우저가 이미 공급자로 이동 중(auth-js가 window.location.assign 호출)
```
`provider`는 클라이언트 입력이므로 콜백은 `intent=link`에서 받은 `provider`를 **화이트리스트(`google|kakao`)** 로만 사용한다.

### Anti-Patterns to Avoid
- **쿼리 `?identity=linked`만 믿고 성공 토스트:** UI-SPEC대로 서버 판정 `verified === true`를 함께 요구.
- **콜백에서 오류 쿼리가 있는데 `code`가 없다고 `/auth/auth-code-error`로 보내기:** 연결 오류가 일반 오류 화면으로 간다(현 코드 `route.ts:33`).
- **`next`에 `identity=…`를 문자열로 이어붙이기:** `next`에 `?`·`#`이 있으면 깨진다. `new URL(path, origin)`의 `searchParams.set`으로 조립하고 해시는 보존.
- **`getSession()`으로 identities 읽기:** 서버에서는 `getUser()`만.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| 소셜 연결 OAuth 왕복 | 직접 OAuth state/코드 교환 | `auth.linkIdentity` + 기존 `exchangeCodeForSession` | PKCE verifier·state·identity 중복 검사를 GoTrue가 처리 |
| 복귀 경로 검증 | 새 정규식 | `safeReturnPath`(`lib/auth/redirect.ts:2-28`) | 이미 `//`, `\`, `@`, 이중 인코딩 방어 |
| 토스트 | 새 배너 | sonner `toast` | UI-SPEC 결정 |
| 계정 중복 연결 방지 | 자체 테이블 | GoTrue의 `(provider, provider_id)` 유일 | `identity_already_exists`가 같은 정보를 준다 |

## Runtime State Inventory

해당 없음(rename/refactor/migration phase 아님).

## Common Pitfalls

### Pitfall 1: 오류가 `code` 없이 콜백에 도착
**What goes wrong:** 중복 연결·취소 시 콜백이 `?error=...`만 받는다. 현 `route.ts`는 `code`가 없으면 `/auth/auth-code-error`로 보낸다.
**How to avoid:** `intent=link`일 때 `error` 쿼리를 **`code` 분기보다 먼저** 검사해 `identity_error`로 매핑.
**Warning signs:** 취소하면 일반 "인증 오류" 화면이 뜸.

### Pitfall 2: `identity_already_exists`가 "내 계정에 이미 있음"에도 쓰인다
**What goes wrong:** GoTrue는 같은 identity가 *현재 사용자*에 이미 있어도 동일 코드(메시지만 "Identity is already linked")로 거절한다(`identity.go:180-185`). 다른 탭·뒤로 가기로 재시도하면 "다른 계정에 연결돼 있어요"가 잘못 표시된다.
**How to avoid:** `already_linked` 처리 전 콜백에서 `getUser()`(세션 쿠키는 살아 있음)로 해당 provider가 내 `identities`에 있는지 확인하고, 있으면 오류가 아니라 성공 흐름(`identity=linked` 없이 그냥 `next`로, 서버 판정이 verified)으로 보낸다. UI는 연결된 provider 버튼을 아예 숨기므로 드문 경우지만 비용이 작다.

### Pitfall 3: Manual linking 꺼짐은 콜백이 아니라 호출 오류
`requireManualLinkingEnabled`가 `/user/identities/authorize`에서 HTTP 404 `manual_linking_disabled`를 반환(`middleware.go:401-405`, `api.go:296-298`). `linkIdentity()`가 `error`로 즉시 돌려주고 페이지를 떠나지 않는다 → 버튼 대기 해제 + `failed` 토스트(UI-SPEC "연결 호출 즉시 실패"). `error.code`는 `AuthApiError.code`(`errors.ts:64-73`).

### Pitfall 4: Kakao 이메일 없음 → 500 `server_error`
GoTrue 콜백은 공급자에서 이메일을 못 받고 provider의 `Allow users without an email`이 꺼져 있으면 `Error getting user email from external provider`(HTTP 500)로 실패한다(`external.go:184-186`). Kakao는 `account_email` 동의 항목이 **Biz App 전용**이다(Supabase 문서). 이 경우 `error=server_error`, `error_code` 없음 → `failed`로 분류됨. 이메일 로그인 사용자에게 연결할 때도 이 검사가 먼저 실행되므로 **공유 Supabase의 Kakao 설정 확인**이 수동 게이트다(§Validation). 기존 `email-guard.ts` 주석(Kakao 이메일 미제공 가능)과 같은 계열 문제.

### Pitfall 5: Redirect URL 허용 목록이 쿼리 문자열까지 비교될 수 있다
auth-js 주석: "redirect URLs are validated against the project's allow list including the query string"(`GoTrueClient.ts:5718-5724`). 로그인이 이미 `/auth/callback?next=…`를 쓰므로 현재 허용 패턴은 쿼리를 허용하는 형태(예: `…/auth/callback**` 또는 `/**`)여야 동작한다. 새로 `intent=link&provider=…` 쿼리가 늘어도 같은 패턴이면 통과하지만, **정확 일치 항목만 있다면 실패**한다. 수동 확인 항목. 허용 목록 매칭 규칙: `*`는 `.`·`/` 제외, `**`는 전부(https://supabase.com/docs/guides/auth/redirect-urls). 허용되지 않으면 Site URL로 폴백되어 `code`·`error` 모두 엉뚱한 곳으로 간다.

### Pitfall 6: `safeReturnPath`는 실패 시 `'/'`를 돌려준다
`/account?next=`가 없거나 무효면 `'/'`가 나오므로 `/account` 기본값으로 바꾸려면 `next ? (safeReturnPath(next) === '/' ? '/account' : …)` 같은 처리가 필요하다. `'/'`를 복귀지로 쓰면 사용자가 홈으로 튕긴다.

### Pitfall 7: 탈퇴 안내(③) 전제 — 구형 반쪽 탈퇴 계정
`deleted_at`만 찍히고 auth가 남은 BUG-01 이전 계정은 identity가 남아 있다. 그 계정은 **다음 로그인 때**(`route.ts:18-25`) 정리된다. 로그인 없이 방치된 경우 소셜이 풀리지 않을 수 있어 ③은 "탈퇴하면 연결이 풀려요"가 정확히 맞지만 아주 드문 예외는 있다(Open Question 아님, 문구 유지).

### Pitfall 8: 발행 영역의 기존 유료 회차
`getChapterAction`이 불러온 회차가 `price_tier != null`이면 `setIsPaid(true)`(page.tsx:86). 미인증 작가에게 `isPaid`를 강제 false로 하면 발행 시 가격이 조용히 무료로 바뀐다. 아래 Open Questions (RESOLVED) 1의 결정을 따른다.

## Code Examples

### 콜백 흐름 변경 골격 (`app/auth/callback/route.ts`)
```typescript
const intent = searchParams.get('intent');           // 'link' 만 특별 취급
const provider = ['google','kakao'].includes(searchParams.get('provider') ?? '') ? searchParams.get('provider') : null;

if (intent === 'link' && searchParams.get('error')) {
  const kind = classifyLinkError({ error: searchParams.get('error'), error_code: searchParams.get('error_code') });
  // already_linked: 내 identity에 이미 있는지 먼저 확인(Pitfall 2) -> 있으면 성공처럼 next로
  // already_linked: /account?next=<next>&identity_error=already_linked&provider=<p>#identity-verification
  // cancelled/failed: <next>에 ?identity_error=<kind> 부착
}
// 기존: code 교환 -> 탈퇴 계정 -> needsEmailCompletion -> next
// intent === 'link' 성공 시: <next>에 ?identity=linked 부착(appendQuery)
```
오류 쿼리 형태 근거 — GoTrue `getErrorQueryString`(external.go:919-962): `identity_already_exists`는 HTTP 422이고 `oauthErrorMap`에 422가 없어 `error=server_error`, `error_code=identity_already_exists`, `error_description=Identity is already linked to another user`. 공급자 취소는 `OAuthError`라 `error=access_denied`(공급자 값), `error_description`만 있고 `error_code` 없음. 오류 리다이렉트는 `redirect_to`의 기존 쿼리(`next` 등)를 보존하고(`q`가 `u.Query()`에서 시작) 같은 값을 URL 프래그먼트에도 싣는다(콜백 route handler는 쿼리만 읽으면 된다).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| 이메일 일치 자동 연결 | 로그인 사용자의 manual linking(beta) | D-03 | Dashboard에서 "Enable Manual Linking" 필요 |
| 오류를 URL 프래그먼트로만 전달 | 쿼리+프래그먼트 동시(프래그먼트는 deprecation 예정, external.go:897 TODO) | 현재 master | 서버(route handler)는 쿼리만 사용 — 프래그먼트 의존 금지 |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | 카카오 동의 화면 취소 시 Kakao가 `error=access_denied`로 GoTrue 콜백에 돌려보낸다(그래서 `cancelled` 분류) | Q2 | 취소가 `failed` 토스트(오류 스타일)로 보임 — 문구만 어긋남, 계정 상태 영향 없음. 수동 확인 시 한 번 취소해 보고 `error` 값을 로그로 확인 |
| A2 | 호스팅 Supabase의 GoTrue가 master와 같은 오류 코드·`manual_linking_disabled` 동작을 한다(현재 호스팅은 master 추종) | Q2 | 코드명이 다르면 `failed`로 떨어질 뿐 — 안전한 쪽으로 퇴화 |
| A3 | 공유 Supabase Redirect URL 허용 목록이 쿼리를 허용하는 패턴이다(기존 소셜 로그인이 `?next=`를 이미 쓰므로 가능성 높음) | Pitfall 5 | 연결 왕복 실패 — 수동 게이트로 확인 |

## Open Questions (RESOLVED)

1. **이미 유료로 저장된 회차 + 미인증 작가**
   - 아는 것: 0051 트리거는 `is_published`가 새로 켜지거나 `price_tier`가 바뀔 때만 막는다. UI-SPEC은 `isPaid`를 항상 false로 고정한다고 적었다.
   - 이전 쟁점: 0051 이전에 유료로 발행된 회차를 다시 발행(취소→재발행)하려는 미인증 작가를 조용히 무료로 바꿀지.
   - RESOLVED: 25-03 Task 2가 저장된 유료 가격을 보존하고 미인증 작가에게는 명시적 무료 전환만 허용(조용히 무료로 바꾸지 않음).
2. **Phase 32 병합 후 `/account` → `/settings/account` 리다이렉트**
   - `next`·`identity*` 쿼리를 리다이렉트가 보존해야 한다. Phase 32 plan에 "리다이렉트는 쿼리 보존"을 명시하도록 총괄에 알릴 것(25는 `/account` 기준으로 구현).
   - RESOLVED: 각 관련 PLAN `<output>`에 Phase 32 인계 문구(리다이렉트 시 `next`·`identity` 쿼리 보존) 명시.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node/npm, vitest | 단위 테스트 | ✓ | package.json `vitest` | — |
| 일회용 Supabase DB(`SUPABASE_DB_URL` 등) | DB 테스트(선택) | 환경 의존(`.env*` 미조회) | — | 단위 테스트만으로 코드 검증, 연결 왕복은 수동 |
| 공유 Supabase 대시보드(Manual linking, Kakao/Google provider, Redirect URLs) | 연결 실제 동작 | 사용자만 접근 | — | 없음 — 수동 게이트 |

**Missing with no fallback:** 실제 `linkIdentity` end-to-end(대시보드 설정 + 실제 Kakao/Google 계정)는 자동화 불가 → 수동 확인.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest(`package.json` `"test": "vitest run"`), `vitest.config.ts`가 파일을 `unit`/`db` 프로젝트로 자동 분류(DB 마커 포함 파일은 `db`) |
| Config file | `vitest.config.ts` |
| Quick run command | `npx vitest run --project unit tests/auth tests/chapters/publish-verification.test.ts` |
| Full suite command | `npx vitest run` (+ `npx tsc --noEmit`, `npm run lint`) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AUTH-09 | `getIdentityVerification`: identities(email만)→미확인, google/kakao→확인, `phone_confirmed_at`→확인, providers 목록 | unit | `npx vitest run tests/auth/verification.test.ts` | ❌ Wave 0 |
| AUTH-09 | TS 판정 기준이 `0052` SQL의 `provider in ('google', 'kakao')` + `phone_confirmed_at`과 같다(드리프트 방지, SQL 정규식 읽기) | unit | `npx vitest run tests/auth/verification.test.ts` | ❌ Wave 0 |
| AUTH-09 | 콜백 `intent=link` 성공 → `next`에 `identity=linked` 부착, 해시·기존 쿼리 보존 | unit(모킹, `account-deletion-ui.test.ts` 패턴) | `npx vitest run tests/auth/identity-link-callback.test.ts` | ❌ Wave 0 |
| AUTH-09 | `IdentityVerificationSection` 상태 1/2/3 렌더(배지·버튼 유무·번호 인증 숨김·해제 버튼 없음) | unit(`renderToStaticMarkup`) | `npx vitest run tests/auth/identity-verification-section.test.tsx`(파일 확장자는 기존 규칙 `*.test.ts` + `React.createElement`로) | ❌ Wave 0 |
| AUTH-09 | 비로그인·소프트 삭제 계정은 `/account`에서 기존대로 `/login` | 기존 | 기존 테스트 | ✅ |
| AUTH-10 | `classifyLinkError` 표(`identity_already_exists`→already_linked, `access_denied`+코드 없음→cancelled, `access_denied`+코드 있음/`server_error`/빈 쿼리→failed) | unit | `npx vitest run tests/auth/identity-link.test.ts` | ❌ Wave 0 |
| AUTH-10 | already_linked + 내 identity에 이미 있음 → 오류 아님(Pitfall 2) | unit(모킹) | 위 callback 테스트 | ❌ Wave 0 |
| AUTH-10 | `next`가 `//evil`·절대 URL이면 `/`(account 기본)로 복귀 | unit | 위 callback 테스트(`safeReturnPath`는 기존 테스트 존재) | ❌ |
| AUTH-10 | 3번 안내문 표시(D-11 확정) / 해제 UI 없음 | unit | section 렌더 테스트 | ❌ Wave 0 |
| AUTH-11 | `VERIFICATION_REQUIRED_PAID_MESSAGE`에 "번호 인증" 없음, 오류 결과에 `verificationRequired: true` | unit | `npx vitest run tests/chapters/publish-verification.test.ts` | ✅ 수정 필요 |
| AUTH-11 | `getChapterAction`이 `isVerified` 반환(모킹), 미인증이면 유료 버튼 disabled·가격 셀렉트 없음·링크 `/account?next=…#identity-verification` | unit | `npx vitest run tests/studio/…` | ❌ Wave 0 |
| AUTH-11 | 서버 트리거 차단 자체(0051) | db(일회용 DB) | `tests/comments/phase29-integration.database.test.ts` 등 기존 | ✅ (공유 DB 금지) |

### Sampling Rate
- **Per task commit:** 위 Quick run 명령.
- **Per wave merge:** `npx vitest run --project unit` + `npx tsc --noEmit` + `npm run lint`.
- **Phase gate:** 전체 green, 그리고 수동 게이트 통과 후 `/gsd:verify-work`.

### Wave 0 Gaps
- [ ] `tests/auth/verification.test.ts`, `tests/auth/identity-link.test.ts`, `tests/auth/identity-link-callback.test.ts`, `tests/auth/identity-verification-section.test.ts`
- [ ] 회차 페이지 잠금 표시 테스트(기존 `tests/studio/*-wiring.test.ts` 패턴: 소스 정적 확인 또는 컴포넌트 분리 후 렌더) — 가능하면 `PaidLockNotice`를 별도 컴포넌트로 빼서 렌더 테스트
- [ ] 프레임워크 설치 필요 없음

### 수동 확인 항목 (공유 DB·대시보드, 사용자 수행)
1. Supabase 대시보드 → Authentication → **Enable Manual Linking** 켜짐(공유·일회용 각각). 꺼짐 상태 확인용으로 한 번 끈 채 버튼을 눌러 `failed` 토스트가 뜨는지 보면 Pitfall 3 검증됨.
2. Kakao·Google provider 활성, **Redirect URLs 허용 목록**이 `…/auth/callback` + 쿼리를 허용(Pitfall 5). Kakao: `account_email` 동의 항목 여부 또는 "Allow users without an email" 설정(Pitfall 4).
3. 이메일 가입 테스트 계정으로 카카오·구글 각각 연결 → 복귀 토스트·`확인됨` 배지.
4. 두 번째 이메일 계정으로 같은 소셜 연결 시도 → `already_linked` 인라인 블록(D-10).
5. 동의 화면에서 취소 → `cancelled` 토스트, A1의 `error` 값 확인.
6. **0051 적용 전 체크(공유 DB):** 0051 적용은 위 1·2·3이 공유 Supabase에서 통과한 뒤에만. 적용 직후 이메일 전용 기존 가입자는 즉시 유료 발행 불가가 되므로 사전에 이 안내(발행 영역 잠금)가 배포돼 있어야 함. 0051이 새 SECURITY DEFINER 함수 `is_verified_account`를 만들지만 이 phase는 호출하지 않는다(미사용).
7. 탈퇴 계정의 소셜 재연결(D-11 실증): 테스트 계정 A에 카카오 연결 → A 탈퇴 → 계정 B에 같은 카카오 연결 성공 확인(일회용 DB 권장).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Supabase `linkIdentity`(로그인 사용자만), 이메일 자동 연결 금지(D-03) |
| V3 Session Management | yes | `exchangeCodeForSession` 쿠키 세션, 서버는 `getUser()` |
| V4 Access Control | yes | 유료 발행 최종 차단은 0051 트리거(`auth.uid()` 기준). UI 잠금은 신뢰 경계 아님 |
| V5 Input Validation | yes | `next`는 `safeReturnPath`, `provider`는 `google|kakao` 화이트리스트, `identity*` 쿼리는 열거값만 수용 |
| V6 Cryptography | no | PKCE는 SDK |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| 오픈 리다이렉트(`next`) | Tampering | `safeReturnPath` + 결과 쿼리 조립 시 `new URL(path, origin)` 후 상대 경로만 반환 |
| 결과 쿼리 위조(`?identity=linked`로 거짓 성공 토스트) | Spoofing | 서버 판정 `verified`와 AND(UI-SPEC) |
| 소셜 계정 하나로 여러 계정 인증(어뷰징) | Elevation | D-08 해제 없음 + GoTrue identity 유일성. 탈퇴로 풀리는 경로는 존재(계정 비용 발생) — 수용 |
| 이메일 일치 계정 탈취 | Spoofing | 자동 연결 안 함(D-03) |
| `error_description`을 화면에 그대로 표시 | Info disclosure/XSS | 표시하지 않고 `identity_error` 열거값만 사용 |

## Q별 상세 답변

### Q1. D-11 — soft delete와 identity (확정)
- **저장소 경로(결정적):** `lib/auth/account.ts` `softDeleteAccount`는 ① `admin.rpc('purge_account_data')` ② `admin.auth.admin.deleteUser(userId, true)` 순서. ①은 `supabase/migrations/0028_account_deletion_purge.sql`에서 `delete from auth.identities where user_id = p_owner;`(주석: "소셜 연결을 끊어야 같은 소셜 계정의 다음 로그인이 새 계정 가입으로 이어진다"). `tests/auth/account-deletion.test.ts:46,87`이 DB에서 0행을 단언. 콜백(`route.ts:18-25`)도 같은 함수로 반쪽 탈퇴를 마무리한다.
- **GoTrue 경로(보강):** `adminUserDelete`는 `should_soft_delete=true`일 때 `user.SoftDeleteUser(tx)`와 `user.SoftDeleteUserIdentities(tx)`를 호출한다(supabase/auth `internal/api/admin.go`). 후자는 identity의 `identity_data`를 비우고 `provider_id`를 `obfuscateIdentityProviderId`로 덮어쓴다(`internal/models/user.go:1181-1210`). 즉 행이 남더라도 `(provider, provider_id)`가 사라져 같은 Kakao/Google 계정과 매칭되지 않는다. 연결 시 중복 검사는 `FindIdentityByIdAndProvider(subject, provider)`이고(`identity.go:173-185`) 없으면 새 identity를 만든다. 설치된 SDK 문서도 "Soft deletion allows user identification from the hashed user ID but is not reversible"(`GoTrueAdminApi.ts:808`).
- **결론:** 탈퇴 후 같은 카카오·구글 계정은 다른 NovelScript 계정에 `linkIdentity`로 연결할 수 있고, 그 소셜로 새 가입도 된다. **③ 문구 표시(HIGH).** 호스팅 GoTrue 버전은 미확인이지만 저장소의 물리 삭제가 선행하므로 결론은 버전과 무관하다.
- 단서: 탈퇴는 즉시 로그아웃·되돌릴 수 없음(문구 유지), 지갑·작품 등은 append-only로 남는다(0028 주석).

### Q2. `linkIdentity` 동작
- 시그니처(설치 2.112.4 `GoTrueClient.ts:4555-4560`): `linkIdentity(credentials: SignInWithOAuthCredentials): Promise<OAuthResponse>` / id-token 오버로드. 브라우저에서 `skipBrowserRedirect` 아니면 `window.location.assign(data.url)`(4616-4618). `GET {auth}/user/identities/authorize?provider&redirect_to&code_challenge…&skip_http_redirect=true`를 세션 JWT로 호출(4604-4614).
- PKCE: `flowType==='pkce'`면 verifier를 storage(@supabase/ssr 쿠키)에 저장(`_getUrlForProvider` 5687-5690). 로그인 페이지와 같은 브라우저 클라이언트라 **`/auth/callback`의 `exchangeCodeForSession(code)` 재사용 가능**. 연결 성공 시에도 `code`로 돌아오고 같은 사용자의 새 세션이 발급된다.
- 중복: 422 `identity_already_exists`, 메시지 "Identity is already linked to another user"(`identity.go:183-185`). 콜백 쿼리: `error=server_error&error_code=identity_already_exists&error_description=…`(Q-코드 예 참조). 취소: `error=access_denied&error_description=…`(코드 없음). Manual linking 꺼짐: 콜백이 아니라 호출 오류(404 `manual_linking_disabled`).
- 판별: `classifyLinkError`(Pattern 2). `error_description` 문자열 매칭에 의존하지 않는다.

### Q3. Kakao 지원
`linkIdentity`는 공급자 무관(`providerType`만 다름, `linkIdentityToUser`가 공통). 내장 kakao provider 존재(`internal/api/provider/kakao.go`, 기본 scope `account_email, profile_image, profile_nickname`). Supabase 문서의 identity linking 페이지는 `linkIdentityWithIdToken`이 Kakao 지원이라 명시(Flutter), Kakao 문서 페이지에는 `linkIdentity` 언급 없음 → 웹 OAuth 경로는 GoTrue 코드로 확인(HIGH 코드, 실동작은 수동 게이트 3). 콜백 후 `getUser()`의 `identities`에 `provider:'kakao'` 행이 생긴다(`createNewIdentity` + `UpdateAppMetaDataProviders`). 이메일 미제공 위험은 Pitfall 4.

### Q4. D-16 비교와 권고
| 방안 | 장점 | 단점 |
|------|------|------|
| **A. `getUser()`의 identities·phone_confirmed_at (권고)** | 마이그레이션 0개, 0051 적용 순서 무관, 두 호출 지점(account page, `getChapterAction`)이 이미 `getUser()` 호출 → 추가 왕복 없음, 단위 테스트 쉬움 | 기준이 TS·SQL 두 곳(→ SQL 정규식 드리프트 테스트로 방지). UI 판정일 뿐 DB 게이트는 별개 |
| B. 새 RPC(0063) | 기준이 SQL 한 곳 | SECURITY DEFINER면 첫 문장 `perform public.mcp_reject_oauth_caller()` 필수(`tests/mcp/migration-oauth-boundary.test.ts`가 0040+ 검사), read-boundary 카탈로그 분류, 공유 DB 적용 선행(순서 의존 — 0051과 같은 문제를 반복), 번호는 다른 phase(30·31·32)와 총괄 배정 필요 |
| C. 0051의 `is_verified_account()` 호출 | 기준 SQL 일치 | 공유 DB에 없음(D-16 정면 위배) |

**권고: A. 0063 미사용, 마이그레이션 없음.** 0051 적용 후에도 A 유지(분기 코드 없음). 사실관계: 0052는 `user_is_verified`에서 authenticated의 EXECUTE를 회수(`0052…sql` revoke), `is_verified_account`는 0051 전용·미적용이므로 B/C는 모두 막혀 있음.

### Q5. 시작 화면 복귀(D-07)
- 발행 영역 링크: `/account?next=<encodeURIComponent(현재 회차 경로)>#identity-verification`. `/account` 서버 컴포넌트가 `searchParams`(Promise, Next 16 문서 page.md:67-96)에서 `next`를 읽어 `returnTo`로 사용(Pitfall 6 처리).
- 버튼: `redirectTo = ${origin}/auth/callback?next=<returnTo>&intent=link&provider=<p>`(Pattern 3). 로그인 페이지와 같은 조립이라 허용 목록 영향은 "쿼리가 `intent`·`provider` 두 개 늘어남" 뿐(Pitfall 5, 같은 패턴이면 무영향).
- 콜백은 `safeReturnPath(next)`를 재검증한 뒤 `appendQuery(next, { identity: 'linked' })`로 조립(해시 보존). 도착 페이지의 `LinkResultToast`가 토스트 후 `router.replace`로 `identity`·`identity_error`·`provider` 쿼리만 제거. 회차 페이지는 `'use client'` + `use(params)`라 `useSearchParams` 사용 시 `Suspense` 경계 필요(로그인 페이지 선례 `app/login/page.tsx:42-48`).
- `already_linked`는 시작 화면과 무관하게 `/account?next=<원래 next>&identity_error=already_linked&provider=…#identity-verification`(UI-SPEC §3 + `next` 유지로 다른 소셜로 재시도해도 원래 화면에 복귀 — UI-SPEC의 소소한 보강).

### Q6. AUTH-11 변경 지점·문구 사용처
- 회차 페이지: `app/studio/[workId]/chapters/[chapterId]/page.tsx` — 토글(226-258), `isPaid` 초기화(86), 발행 오류 토스트(`publish`, 162-170: `toast.error(result.error ?? …)`). 이 페이지는 클라이언트 컴포넌트이므로 `isVerified`는 `getChapterAction`(`actions.ts:26-44`)에 추가해 전달. 해당 함수는 이미 `getUser()`를 호출하므로 `getIdentityVerification(user).verified`를 반환 객체에 얹으면 됨.
- 발행 오류: `lib/chapters/actions.ts:184-186`이 `verification_required_for_paid`를 `VERIFICATION_REQUIRED_PAID_MESSAGE`(12-13)로 매핑. 토스트 액션 버튼을 위해 결과에 `verificationRequired: true` 필드 추가(`ChapterMutationResult` 확장; 문자열 비교 금지). `publishChapterAction`(`actions.ts:67-74`)은 결과를 그대로 반환하므로 별도 변경 없음.
- **문구 사용처 전부(grep 결과):** 정의 `lib/chapters/actions.ts:12`, 사용 `lib/chapters/actions.ts:185`, 테스트 `tests/chapters/publish-verification.test.ts:8,25`(상수를 import해 비교 → 문구 변경에 안전). DB 문자열 `verification_required_for_paid`는 `supabase/migrations/0051…sql:113`과 `tests/comments/phase29-integration.database.test.ts:294`(예외 메시지 비교, 무관). "번호 인증" 문구는 상수 하나뿐이고(주석 `actions.ts:183`의 "(카카오·구글·번호)"도 갱신 권장).
- 개정 문구(UI-SPEC): `카카오·구글 계정을 연결해 본인 확인을 마친 계정만 유료 회차를 발행할 수 있어요. 무료로 발행하거나 본인 확인 후 다시 시도해 주세요.`

### Q7. Phase 32 이전용 컴포넌트 구조
- `IdentityVerificationSection`(서버 렌더 가능, props `{ verified, providers, returnTo, isWriter, linkError? }`만 — UI-SPEC 1절). 내부에서 `IdentityLinkButtons`(클라이언트)와 `IdentityLinkNotice`(클라이언트)를 렌더. 데이터(`getUser` 판정)는 부모가 계산 → 허브로 옮길 때 부모만 바뀜. `LinkResultToast`는 섹션 밖(페이지 최상위)에 두어 허브 레이아웃에서도 한 번만 마운트. `returnTo`의 기본값 `/account`는 부모가 정해 넘기므로 `/settings/account`로 바꿔도 컴포넌트 수정 불필요. 섹션 내부에 `/account` 문자열을 하드코딩하지 않는다(앵커 `#identity-verification`만).

## Sources

### Primary (HIGH confidence)
- supabase/auth `internal/api/external.go`(getErrorQueryString·redirectErrors·LinkingTarget), `identity.go`(linkIdentityToUser, `identity_already_exists`), `middleware.go`(requireManualLinkingEnabled), `api.go:296-298`, `apierrors/errorcode.go`, `models/user.go`(SoftDeleteUser·SoftDeleteUserIdentities), `admin.go`(adminUserDelete), `provider/kakao.go` — https://github.com/supabase/auth/tree/master/internal (raw.githubusercontent.com, 2026-12-15 조회)
- 설치된 `@supabase/auth-js` 2.112.4 소스: `GoTrueClient.ts`(linkIdentity 4555-4636, `_getUrlForProvider` 5673-5715, flow id 5717-5724), `GoTrueAdminApi.ts:808`, `lib/errors.ts:64`, `lib/types.ts:416,508`
- 저장소: `supabase/migrations/0028`·`0051`·`0052`, `lib/auth/account.ts`, `app/auth/callback/route.ts`, `lib/auth/redirect.ts`, `app/account/page.tsx`, `lib/chapters/actions.ts`, `app/studio/[workId]/chapters/[chapterId]/{page,actions}.ts(x)`, `tests/auth/account-deletion.test.ts`, `tests/mcp/migration-oauth-boundary.test.ts`, `vitest.config.ts`
- https://supabase.com/docs/guides/auth/auth-identity-linking (Manual linking 설정·`linkIdentity`)
- https://supabase.com/docs/guides/auth/redirect-urls (와일드카드 규칙)
- https://supabase.com/docs/guides/auth/social-login/auth-kakao (`account_email` Biz App, "Allow users without an email")
- Next.js 16 로컬 문서 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md`

### Secondary / Tertiary
- 호스팅 GoTrue 버전·대시보드 설정은 원격 접속 금지로 미확인(A2·A3). Kakao 취소 시 `access_denied` 반환은 일반 OAuth 관례에 근거(A1, 수동 확인).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — 신규 패키지 없음, 설치 버전 직접 확인
- D-11: HIGH — 저장소 물리 삭제(0028+테스트)와 GoTrue 소스가 일치
- 오류 판별: HIGH(GoTrue 소스), 취소 시 Kakao 응답은 MEDIUM(A1)
- 공유 Supabase 설정: 미확인(수동 게이트)

**Research date:** 2026-12-15
**Valid until:** 30일(Supabase manual linking은 beta이므로 대시보드 UI·오류 코드 변동 시 재확인)
