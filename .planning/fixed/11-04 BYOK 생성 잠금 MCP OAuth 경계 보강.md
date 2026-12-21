---
id: 11-04
title: BYOK 생성 잠금 테이블·RPC에 MCP OAuth 경계(D-17) 보강
fixed: 2026-12-21
files:
  - supabase/migrations/0068_byok_generation_locks_oauth_boundary.sql
  - tests/mcp/migration-oauth-boundary.test.ts
  - tests/mcp/read-boundary.database.test.ts
---

# 11-04: BYOK 생성 잠금 테이블·RPC에 MCP OAuth 경계(D-17) 보강

## 증상

정적 경계 검사 `tests/mcp/migration-oauth-boundary.test.ts`가 2건 실패했다.
- `0067_byok_generation_locks.sql`의 `byok_generation_locks` 테이블에 restrictive `oauth_browser_only` 정책이 없었다.
- SECURITY DEFINER 함수 `acquire/release_byok_generation_lock`의 첫 문장에 `mcp_reject_oauth_caller()`가 없었다.

카탈로그 테스트 `read-boundary.database.test.ts`의 공개 테이블 목록에도 이 테이블이 빠져 있었다.

## 원인

Phase 11 BUG-02(BYOK 재전송 중복 호출 방지, `dee7ddf`)가 0067을 추가하면서 D-17 경계 관례를 따르지 않았다. 0067은 권한을 회수해 service_role 전용으로 만들었기 때문에 실제로 노출된 적은 없다. 하지만 규칙 위반이었고, 누가 나중에 권한을 다시 주면 경계가 비게 되는 구조였다.

## 수정

방향 A를 택했다. 0067은 이미 공유 DB에 적용돼 있어서 고치지 않고, 새 마이그레이션으로 보강했다.
- `0068_byok_generation_locks_oauth_boundary.sql`
  - restrictive `oauth_browser_only` 정책을 추가했다.
  - 두 RPC를 다시 정의했다. 본문은 0067과 같고, 첫 문장에 가드를 넣었다.
  - EXECUTE 권한 회수와 service_role 부여를 다시 적었다.
- 정적 검사에 예외 kind `superseded`를 만들고, 0067 정의만 예외로 등록했다.
- `EXPECTED_PUBLIC_TABLES`를 53에서 54로, 차단 테이블 수를 49에서 50으로 고쳤다.

## 검증

- 정적 검사: 5/5 통과.
- 일회용 DB(novelscript-p2): `read-boundary`·`byok-generation-lock` database 테스트 27/27 통과.
- tsc: 0.
- 전체 unit: 5080 통과. 실패 1건은 Phase 29의 날짜 의존 테스트로, 이 수정과 무관하다.
- 공유 DB(NovelScript-DB): 2026-12-21 0068을 적용했다. 적용 뒤 다음을 확인했다.
  - 정책 1개(RESTRICTIVE, authenticated).
  - 두 함수 본문에 가드가 있다.
  - `anon`·`authenticated`의 EXECUTE는 false, service_role은 true.
  - API 역할의 테이블 권한은 0.

## 커밋

- `f12897b` fix(11): BUG-04 BYOK 생성 잠금 테이블·RPC에 MCP OAuth 경계 보강(0068)
- `c89a5cb` docs(11): BUG-04 공유 DB 0068 적용·확인 기록
