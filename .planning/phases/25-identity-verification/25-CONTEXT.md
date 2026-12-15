---
phase: 25
requirements: [AUTH-09, AUTH-10, AUTH-11]
---

# Phase 25: 본인 확인 수단 연결 (소셜 연결 화면 — 번호 인증은 미룸) - Context

**Gathered:** 2026-12-15
**Status:** Ready for planning

<domain>
## Phase Boundary

이메일로만 가입해 로그인한 사용자가 **자기 계정에 카카오 또는 구글을 연결**해 본인 확인을 마치는 화면과 흐름을 만든다. 연결이 끝나면 `user_is_verified`(0051·0052: `auth.identities`에 google/kakao가 있거나 `phone_confirmed_at`이 있으면 참)가 참이 되어 미인증 제한(완독·조회 집계 제외, 유료 발행 차단)이 풀린다.

**0051 공유 DB 적용 조건.** 0051(미인증 계정의 유료 회차 **발행** 차단, 조회수 집계 제외, `is_verified_account`)은 이메일 전용 가입자가 인증할 방법이 없어 공유 DB 적용이 보류돼 있다. **이 phase가 그 방법(소셜 연결)을 만든다.** Phase 25가 배포되고 소셜 연결이 공유 Supabase에서 동작하는 것(Manual linking 설정 포함)을 확인하면 0051을 적용할 수 있다. 0052는 이미 공유 DB에 적용돼 있어(2026-12-14) 이메일 전용 가입자의 완독은 현재도 집계에서 빠진다.

**이번 범위:** `/account` 본인 확인 섹션(상태 표시 + 카카오·구글 연결), 연결 완료 후 시작한 화면으로 돌아가기, 이미 다른 계정에 연결된 소셜 처리, 발행 설정에서 유료 제한을 미리 안내.
**범위 밖:** 번호(SMS) 인증, 연결 해제, 계정 합치기, 뷰어 안내.

</domain>

<decisions>
## Implementation Decisions

### 인증 수단 범위
- **D-01:** 이번 phase는 **카카오·구글 연결만** 만든다. 번호(SMS) 인증은 미룬다. SMS 공급자 결정(비용)이 선행 조건이었는데, 사용자가 소셜 연결만 먼저 하기로 정했다. 참고 단가(2026-12 조회): Twilio 한국행 약 $0.0524/건, 솔라피 국내 단문 18원/건(월 1만 건 이상 15원, 발신번호 사전 등록·Supabase Send SMS Hook 직접 구현 필요).
- **D-02:** 본인 확인 섹션에 번호 인증 자리는 **"준비 중"으로만 표시하거나 아예 숨긴다**(UI-SPEC에서 결정). 동작하는 번호 인증 UI는 만들지 않는다. 판정 함수 `user_is_verified`의 `phone_confirmed_at` 분기는 그대로 둔다(나중에 번호 인증을 붙일 때 DB 변경 없이 쓸 수 있다).
- **D-03:** Phase 24 결정을 그대로 따른다. 이메일 인증은 본인 확인으로 치지 않고, 이메일이 같아도 자동으로 연결하지 않는다. 연결은 로그인한 사용자가 계정 설정에서 직접 시작한다(Supabase manual identity linking).

### 화면 위치·진입점 (AUTH-09)
- **D-04:** 연결 화면은 **`/account` 안의 '본인 확인' 섹션**으로 둔다. 로그인 계정(이메일) 정보 바로 아래에 둔다. 독자와 작가가 같은 섹션을 쓴다.
- **D-05:** 섹션에는 상태 배지(확인됨 / 확인 필요), 연결된 수단(카카오·구글 각각 연결됨 여부), 연결 버튼을 둔다. 소셜로 가입했거나 이미 연결한 계정은 '확인됨'만 보여 주고 더 연결하라고 권하지 않는다.
- **D-06:** Phase 32(통합 설정 허브)가 동시에 설계 중이다. 이 섹션은 **독립 컴포넌트로 만들어** Phase 32가 허브의 계정 항목으로 옮겨 담을 수 있게 한다. 허브 구조를 이 phase가 정하지는 않는다.
- **D-07:** 연결을 마치면 **시작한 화면으로 돌아간다.** 발행 설정에서 왔으면 그 회차 화면으로, `/account`에서 왔으면 `/account`로 돌아가고, '본인 확인을 마쳤어요' 완료 알림을 띄운다. 돌아갈 주소는 기존 `safeReturnPath`(`lib/auth/redirect.ts`)로 검증한다.

### 연결 해제 (AUTH-10)
- **D-08:** **해제 버튼을 두지 않는다.** 한 번 연결하면 화면에서는 풀 수 없다. 카카오 계정 하나로 여러 NovelScript 계정을 차례로 인증하는(연결 → 해제 → 다른 계정에 연결) 어뷰징을 막기 위해서다. 같은 소셜 계정을 두 계정에 동시에 붙이는 것은 Supabase가 막는다(identity는 provider별로 유일).
- **D-09:** 연결을 풀어야 하는 경우는 문의나 탈퇴로 처리한다(이 phase에 운영 화면은 없다).

### 이미 다른 계정에 붙은 소셜 (AUTH-10)
- **D-10:** 업계 공통 방식대로 **막고 안내한다. 계정을 합치지 않는다.** 안내 문구는 "이 카카오(구글) 계정은 다른 NovelScript 계정에 연결돼 있어요"이고, 다음에 할 일로 ① 다른 소셜로 연결하기 ② 그 계정으로 로그인하기 ③ 필요 없는 계정이면 탈퇴하면 연결이 풀린다는 점을 알린다. 근거: Unity·Medal·Better Auth·Ory 모두 다른 계정의 소셜을 옮겨 붙이지 못하게 막고 이유를 알린다. 이메일이 같다고 자동으로 합치면 탈취 위험이 있다.
- **D-11:** 탈퇴하면 연결이 풀린다는 안내는 `softDeleteAccount`가 `auth.admin.deleteUser(userId, true)`로 identity를 정리한다는 전제를 따른다(BUG-01 주석 "다음 로그인부터는 새 계정으로 가입"). **research에서 soft delete 뒤 같은 소셜을 다른 계정에 연결할 수 있는지 확인한다.** 연결할 수 없으면 ③ 문구를 뺀다.
- **D-12:** 그 밖의 연결 실패(사용자가 소셜 동의 화면에서 취소, 공급자 오류, Manual linking이 꺼져 있음)는 시작한 화면으로 돌아와 계정 상태를 바꾸지 않은 채 짧은 오류 알림만 띄운다. 오류 종류별 문구는 UI-SPEC에서 정한다.

### 미인증 안내 (AUTH-11)
- **D-13:** 미인증 작가에게는 **발행 설정에서 미리 알린다.** 회차 화면 발행 영역(`app/studio/[workId]/chapters/[chapterId]/page.tsx`의 유료 토글·가격 선택)에서 유료 선택지에 잠금 표시를 하고 "본인 확인 후 유료 발행할 수 있어요 · 확인하러 가기" 링크를 보여 준다. 무료 발행은 그대로 할 수 있다. 스튜디오 상단 배너는 두지 않는다.
- **D-14:** 발행을 눌렀다가 실패했을 때 나오는 오류(`VERIFICATION_REQUIRED_PAID_MESSAGE`, 0051 트리거 `verification_required_for_paid`)에도 같은 확인 경로 링크를 붙인다. 지금 문구의 "번호 인증"은 번호 인증이 없으므로 고친다.
- **D-15:** 미인증 독자에게는 **계정 설정에서만** 알린다. 본인 확인 섹션에 "확인하면 내 완독이 랭킹·작품 지표에 반영돼요"를 적는다. 뷰어에는 아무것도 띄우지 않는다.

### 0051 미적용 환경 대응
- **D-16:** 공유 DB에는 아직 `is_verified_account()`(0051)가 없고 `user_is_verified`는 authenticated에서 실행할 수 없다(0052가 권한 회수). 화면의 인증 상태 판단은 **0051 적용 전에도 동작해야 한다.** 판단 방식(세션 사용자 `identities`·`phone_confirmed_at`을 서버에서 읽을지, 새 RPC를 둘지)은 planner가 정한다. 판정 기준은 `user_is_verified`와 같아야 한다(google·kakao identity 또는 `phone_confirmed_at`).

### Claude's Discretion
- 상태 배지·버튼 모양, 연결 버튼 순서(카카오 먼저 권장), 완료·오류 알림의 형태.
- 번호 인증 자리를 '준비 중'으로 보일지 숨길지(D-02) — UI-SPEC에서 정한다.
- 시작 화면 정보를 OAuth 왕복 동안 넘기는 방식(`next` 쿼리 재사용 등).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### 본인 확인 판정·제한 (DB)
- `supabase/migrations/0051_verified_account_gates.sql` — `user_is_verified`, `is_verified_account`, 조회수 제외, 유료 발행 트리거 `verification_required_for_paid`. 공유 DB 미적용(이 phase 뒤 적용)
- `supabase/migrations/0052_verified_completion.sql` — `user_is_verified` 재정의(어떤 역할에도 EXECUTE 없음), `complete_chapter` 미인증 제외. 공유 DB 적용됨(2026-12-14)

### 이전 phase 결정
- `.planning/phases/24-email-password-auth/24-SUMMARY.md` — 이메일 가입·본인 확인 정의·자동 연결 안 함·Supabase 대시보드 설정 항목
- `.planning/REQUIREMENTS.md` AUTH-01~08 — AUTH-07(집계 제외)·AUTH-08(유료 발행 차단)
- `.planning/ROADMAP.md` Phase 25 항목, Phase 32(설정 허브, `/account` 통합 방식은 32의 discuss에서 정함)

### 출시 맥락
- `.planning/gaps/2026-11-05-launch-roadmap.md` — P1 "Phase 25 본인 확인 → 0051 공유 DB 적용", 0051 보류 결정(2026-12-13)
- `.planning/STATE.md` — 2026-12-14 공유 DB 0052~0062 적용, 0051만 보류

### 설계
- `.planning/design/UI-DESIGN-BACKLOG.md` — 독자 계정 설정(14·15번 보드), 통합 설정 허브(29번 보드). 본인 확인 화면은 아직 보드가 없다
- `.planning/design/UI-DESIGN-RESUME.md` — 목업 보드 번호·저장소 사본 규칙

### 외부 문서 (research에서 확인)
- Supabase Auth identity linking(`linkIdentity`, Manual linking 설정, `identity_already_exists` 오류)
- 업계 사례: Better Auth `account_already_linked_to_different_user`, Unity identity management, Medal 지원 문서, Ory 계정 연결 글

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `app/login/page.tsx`: `signInWithOAuth({ provider, options: { redirectTo: /auth/callback?next=… } })` 패턴. 연결은 같은 형식의 `linkIdentity`로 대체할 수 있다.
- `app/auth/callback/route.ts`: 코드 교환 → 탈퇴 계정 처리 → `needsEmailCompletion` → `next`로 이동. 연결 완료·오류 복귀에 재사용할 수 있다(연결 오류는 콜백 쿼리의 `error`/`error_description`로 들어옴).
- `lib/auth/redirect.ts` `safeReturnPath`: 복귀 경로 검증.
- `lib/chapters/actions.ts` `VERIFICATION_REQUIRED_PAID_MESSAGE`: 유료 발행 차단 문구(D-14에서 수정).

### Established Patterns
- `/account`는 서버 컴포넌트에서 `supabase.auth.getUser()`·`profiles`를 읽고 섹션(BYOK 요약 등)을 카드로 둔다.
- 마이그레이션의 SECURITY DEFINER RPC는 첫 문장에 `mcp_reject_oauth_caller` 가드가 필요하다(`tests/mcp/migration-oauth-boundary.test.ts`가 0040 이후를 검사한다). 새 RPC를 두면 같은 규칙을 따른다.

### Integration Points
- `app/account/page.tsx` — 본인 확인 섹션 삽입 위치(이메일 아래).
- `app/studio/[workId]/chapters/[chapterId]/page.tsx` — 유료 토글·가격 선택(`isPaid`, `PRICE_TIERS`)과 `publishChapterAction` 오류 표시.
- Supabase 대시보드(공유·일회용): Auth → Manual linking 허용, Kakao·Google provider의 redirect URL. 대시보드 설정은 사용자가 한다.

</code_context>

<specifics>
## Specific Ideas

- 중복 연결 안내는 "막고, 이유를 설명하고, 그 소셜을 가진 계정으로 로그인하라고 안내"하는 업계 공통 방식을 따른다(사용자가 리서치 결과를 보고 선택).
- 완료 알림 문구: "본인 확인을 마쳤어요".
- 독자용 혜택 문구: "확인하면 내 완독이 랭킹·작품 지표에 반영돼요".

</specifics>

<deferred>
## Deferred Ideas

- **번호(SMS) 인증** — 공급자·비용 결정 뒤 별도 phase. 후보는 국내 업체(솔라피 등, Send SMS Hook) 또는 Twilio. 요구사항 ID는 아직 없다.
- **계정 합치기** — 두 계정의 작품·지갑·소장을 하나로 합치는 기능. 별도 phase 후보.
- **운영자용 소셜 연결 해제 처리**(문의 대응) — 관리자 화면 확장(Phase 35 후보) 때 함께.
- **뷰어 안의 미인증 독자 안내** — 이번에는 넣지 않기로 했다.

### Reviewed Todos (not folded)
- `2026-09-17-phase-07-deferred-browser-checks.md`(Phase 7 관리자 브라우저 검수) — 키워드만 겹쳐 매칭됐고 이 phase와 무관하다.

</deferred>

---

*Phase: 25-identity-verification*
*Context gathered: 2026-12-15*
