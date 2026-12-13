---
id: BUG-04
title: `whoami`가 `userId`만 반환해 Claude가 어느 작가 계정인지 사람이 읽을 수 있게 말하지 못함
status: open
severity: low
found: 2026-11-13
found_during: 14-09 Task 2 수동 인수, 관찰 4(14-13 후속으로 기록돼 있던 것을 이번 세션에서 처리하기로 함)
origin_phase: 12 (12-03 `whoami`, D-16) — 사용자 결정으로 Phase 14 인수 범위에서 처리, 문서도 14에 둔다
files:
  - app/mcp/route.ts
  - supabase/migrations/0045_mcp_whoami.sql (신규)
  - tests/mcp/read-boundary.database.test.ts
---

# BUG-04: whoami에 필명 없음

## 증상
Claude에서 `whoami`를 부르면 `{"userId":"…uuid…"}`만 온다. 동의 화면은 "○○ 님 계정으로 연결돼요"라고 필명을 보여주는데 연결 뒤 도구는 사람이 알아볼 정보를 주지 않는다.

## 기대 / 실제
- 기대(사용자 확정 2026-12-13): `{ userId, penName }`. 이메일은 넣지 않는다.
- 실제: `{ userId }`.

## 원인
`app/mcp/route.ts:31`이 bearer에서 검증한 `identity.userId`만 직렬화한다. `profiles`는 0038/0039 경계에서 OAuth 클레임에 막힌 테이블이라(`read-boundary` BLOCKED_TABLES) bearer 클라이언트로 읽을 수 없다.

## 수정 방향 (사용자 확정 2026-12-13: 새 DB 함수 0045)
- `0045_mcp_whoami.sql`: `public.mcp_whoami() returns table(user_id uuid, pen_name text)` — `security definer`, `stable`, `search_path = ''`. `auth.uid()`와 `client_id` 클레임이 있고 `public.mcp_grant_is_live()`가 참일 때만 본인 `profiles` 한 행(`deleted_at is null`)의 `id, pen_name`을 돌려준다. 아니면 `42501 'live MCP grant required'`. 인자 없음(남의 ID를 넣을 수 없음). `revoke all … from public, anon, service_role; grant execute … to authenticated`. 재실행 안전(`create or replace`).
- `profiles` 테이블 차단은 그대로 둔다(테이블 정책 변경 없음).
- `route.ts` `whoami`: `createMcpDbClient(info.token).rpc('mcp_whoami')` 결과를 엄격 파싱해 `{ userId, penName }`. `userId`는 계속 검증된 bearer 값을 쓰고, RPC의 `user_id`가 다르면 실패. RPC 실패 시 `isError` 고정 문구(필명 없이 userId만 돌려주는 부분 성공은 하지 않는다 — 열린 실패 방지). 설명 문구를 "사용자 ID와 필명"으로 갱신.
- `read-boundary.database.test.ts`의 definer RPC 분류(D-17 카탈로그)에 `mcp_whoami`를 OAuth 허용·live grant 필수로 추가하고, 브라우저 세션(클레임에 client_id 없음)·해제된 연결은 거부되는지 DB 테스트를 둔다.
- 0045는 **일회용 DB(`anzafn…`)에만** 적용한다. 공유 DB 적용은 총괄이 별도 승인으로 한다(병합 전 반드시 알림 — 공유 DB에 없으면 whoami가 실패한다).

## 적용 내용 (2026-12-13, bug-execute)
- `supabase/migrations/0045_mcp_whoami.sql`: `public.mcp_whoami()`(definer·stable·인자 없음). `auth.uid()`·`client_id` 클레임·`mcp_grant_is_live()`가 모두 맞을 때만 본인 `profiles`의 `(id, pen_name)` 한 행을 돌려주고, 아니면 42501을 낸다. authenticated만 실행할 수 있다. **일회용 DB(`anzafn…`)에만 적용**(2026-12-13, 적용 후 `prosecdef=true`, anon 실행 불가, authenticated 실행 가능 확인). 공유 DB는 미적용 → 총괄이 병합 전 별도 승인으로 적용해야 한다(없으면 실제 whoami가 오류를 낸다).
- `app/mcp/route.ts` whoami: bearer 클라이언트로 `rpc('mcp_whoami')` → 엄격 파싱(정확히 1행, `user_id`가 검증된 bearer와 같아야 함) → `{ userId, penName }`. RPC 오류·불일치·0행·2행이면 `isError` 고정 문구를 내고 userId도 돌려주지 않는다. 행에 다른 열(이메일 등)이 있어도 출력하지 않는다.
- 테스트: `tests/mcp/route-auth.test.ts`(성공·실패 4종·이메일 비노출·인자 무시), `tests/mcp/cross-user.database.test.ts`(실제 필명, 브라우저 세션·익명 REST 거부, OAuth REST는 `user_id`·`pen_name` 2열 1행), `read-boundary` 카탈로그에 `mcp_whoami()` guard 분류 추가, `tests/helpers/mcp-oauth.ts`의 `callWhoami`가 `penName`도 반환.

## 검증
- 단위: whoami 성공·RPC 오류·user_id 불일치·penName 형식.
- DB(일회용, skipped 0): live grant → 본인 필명 1행, 브라우저 세션 거부, 해제 후 거부, 다른 사용자 행 반환 불가.
- 수동: 실제 Claude `whoami`(14-09 재판정 4.1).
