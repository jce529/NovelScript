---
id: BUG-04
title: 0067 BYOK 생성 잠금 테이블·RPC에 MCP OAuth 경계(D-17) 누락
status: open
severity: low
found: 2026-12-21
found_during: Phase 25 master 병합 뒤 전체 unit 실행(총괄 세션)
origin_phase: 11 (BUG-02 수정 커밋 dee7ddf, `supabase/migrations/0067_byok_generation_locks.sql`)
files:
  - supabase/migrations/0067_byok_generation_locks.sql
  - tests/mcp/migration-oauth-boundary.test.ts
  - tests/mcp/read-boundary.database.test.ts
  - lib/ai/paid-generation.ts
---

# BUG-04: 0067 BYOK 생성 잠금 테이블·RPC에 MCP OAuth 경계(D-17) 누락

## 증상

`npx vitest run` 정적 경계 검사 2건이 실패한다(`tests/mcp/migration-oauth-boundary.test.ts`).

- `every new public table gets the restrictive oauth_browser_only policy` → `0067_byok_generation_locks.sql: byok_generation_locks`
- `every SECURITY DEFINER function starts with mcp_reject_oauth_caller() …` → `acquire_byok_generation_lock`, `release_byok_generation_lock` (no mcp_reject_oauth_caller())

일회용 DB에서 `tests/mcp/read-boundary.database.test.ts`를 돌려도 실패할 것으로 본다. 새 테이블이 `EXPECTED_PUBLIC_TABLES` 목록(53개)에 없어서 카탈로그 비교가 어긋나기 때문이다. 공유 DB 거부 때문에 이번에는 실행하지 않았다.

## 재현

```
npx vitest run tests/mcp/migration-oauth-boundary.test.ts
```

## 기대 / 실제

- 기대: 0039 이후 새 public 테이블은 같은 마이그레이션이나 이후 마이그레이션에서 restrictive `oauth_browser_only` 정책을 받는다. 새 SECURITY DEFINER 함수는 첫 문장에서 `perform public.mcp_reject_oauth_caller();`를 부르거나 `DEFINER_EXCEPTIONS`에 분류돼 있다(D-17, 12-13 0051~0058 회귀 뒤 만든 재발 방지 검사).
- 실제: 0067은 RLS를 켜고 `public`·`anon`·`authenticated` 권한을 모두 회수해 service_role 전용으로 만들었다. 하지만 정책과 가드는 넣지 않았고, 예외 분류도 하지 않았다.

## 원인

Phase 11 BUG-02(BYOK 재전송 중복 호출 방지) 수정이 0067을 추가하면서 D-17 경계 관례를 따르지 않았다. 수정 당시 전체 unit을 돌리지 않았거나 이 검사의 실패를 놓친 것으로 보인다. 0067은 공유 DB에 이미 적용돼 있다.

**실제 노출은 없음 (2026-12-21 공유 DB 확인):**
- `byok_generation_locks`: RLS 켜짐, 정책 0개, 테이블 권한은 `postgres`·`service_role`만 있음
- 두 RPC: `anon`·`authenticated` EXECUTE false, `service_role`만 true
- 행 0개

OAuth bearer는 `authenticated` 역할로 들어오므로 지금도 테이블과 RPC 어디에도 접근할 수 없다. 저장소 규칙을 어긴 것과 카탈로그 테스트가 어긋난 것이 문제이고, 나중에 누가 권한을 다시 주면 경계가 비는 구조이므로 심각도는 low로 둔다.

## 수정 방향

**권장 A — 새 마이그레이션 0068로 보강.** 0067은 공유 DB에 적용돼 있으므로 파일은 그대로 둔다. 12-13의 "번호 그대로 제자리 수정"은 미적용 마이그레이션에만 썼던 방식이다.

1. `supabase/migrations/0068_byok_generation_locks_oauth_boundary.sql`
   - `byok_generation_locks`에 0057과 같은 형식의 restrictive `oauth_browser_only` 정책(`for all to authenticated`, `client_id is null`)을 추가한다.
   - 두 RPC를 `create or replace`로 다시 정의한다. 본문은 0067과 같고, 첫 문장에 `perform public.mcp_reject_oauth_caller();`를 넣는다. service_role JWT에는 `client_id`가 없으므로 앱 동작은 그대로다.
   - 권한 회수와 service_role 부여를 다시 적고 `notify pgrst, 'reload schema'`로 끝낸다.
2. `tests/mcp/migration-oauth-boundary.test.ts`
   - `DEFINER_EXCEPTIONS`에 두 함수를 `onlyIn: '0067_byok_generation_locks.sql'`로 넣는다. 0040 `soft_delete_kb_node`와 같은 방식으로, 0067 정의만 예외로 두고 0068 정의는 가드를 검사한다.
3. `tests/mcp/read-boundary.database.test.ts`
   - `EXPECTED_PUBLIC_TABLES`에 `byok_generation_locks`를 추가(53 → 54)하고 머리 주석 카운트를 고친다. RPC는 API 역할이 실행할 수 없으므로 `EXPOSED_DEFINER_RPCS`에는 넣지 않는다.
4. 공유 DB에 0068을 적용하는 것은 사용자 승인 뒤에 한다(`scripts/apply-migration.mjs`).

대안(채택하지 않음):
- B: 0067을 제자리 수정하고, 공유 DB에는 차이만 손으로 적용한다. 적용된 파일과 DB가 어긋나서 권하지 않는다.
- C: 함수는 service_role 전용 예외(새 kind `service-only`)로만 분류하고 정책만 0068로 추가한다. 변경은 가장 작지만 RPC 쪽 이중 방어가 없다.

### 적용한 변경 (2026-12-21, 방향 A)

- `supabase/migrations/0068_byok_generation_locks_oauth_boundary.sql`
  - `byok_generation_locks`에 restrictive `oauth_browser_only` 정책을 추가했다.
  - `acquire/release_byok_generation_lock`를 첫 문장 가드와 함께 다시 정의했다. 본문은 0067과 같다.
  - EXECUTE 권한 회수와 service_role 부여를 다시 적었다.
- `tests/mcp/migration-oauth-boundary.test.ts`
  - 예외 kind `superseded`를 새로 만들고, 두 함수를 `onlyIn: '0067_byok_generation_locks.sql'`로 등록했다.
- `tests/mcp/read-boundary.database.test.ts`
  - `EXPECTED_PUBLIC_TABLES`에 `byok_generation_locks`를 추가했다(53 → 54).
  - 차단 테이블 수를 49 → 50으로 고쳤다.
- 일회용 DB(novelscript-p2)에 0068 적용 끝.
- **공유 DB(NovelScript-DB)에도 2026-12-21 0068 적용 끝(사용자 승인).** 적용 뒤 확인: `oauth_browser_only` 정책 1개(RESTRICTIVE, authenticated), 두 함수 본문에 가드 있음, `anon`·`authenticated` EXECUTE는 false, service_role은 true, API 역할의 테이블 권한 0.

## 검증

**결과 (2026-12-21):**
- 정적 검사 `migration-oauth-boundary.test.ts`: 5/5 통과
- 일회용 DB의 `read-boundary.database.test.ts`와 `byok-generation-lock.database.test.ts`: 27/27 통과
- tsc: 0
- 전체 unit: 5080 통과. 실패 1건(`tests/admin/comment-notices.test.ts`)은 Phase 29의 날짜 의존 테스트로 이 버그와 무관하다. DB 파일 2개는 공유 프로젝트를 거부해서 실행되지 않았다.
- 공유 DB 적용과 적용 뒤 확인까지 끝났다. 남은 일은 `/bug-complete`로 문서를 정리하는 것이다.


- `npx vitest run tests/mcp/migration-oauth-boundary.test.ts` 전부 통과
- 일회용 DB(`env.disposable`)에 0068을 적용한 뒤 `tests/mcp/read-boundary.database.test.ts` 통과, 관련 BYOK 잠금 테스트(`tests/ai` 중 BUG 11-02 회귀) 통과
- 공유 DB 적용 뒤 `pg_policies`에 `oauth_browser_only`가 있는지, 두 함수 본문에 가드가 있는지, `authenticated` EXECUTE가 false로 남았는지 확인
- 전체 unit·tsc 통과
