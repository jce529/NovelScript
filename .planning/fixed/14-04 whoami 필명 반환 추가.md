---
id: 14-04
title: `whoami`가 `userId`와 필명(`penName`)을 반환
fixed: 2026-12-13
files:
  - supabase/migrations/0045_mcp_whoami.sql
  - app/mcp/route.ts
  - tests/mcp/route-auth.test.ts
  - tests/mcp/cross-user.database.test.ts
  - tests/mcp/read-boundary.database.test.ts
  - tests/helpers/mcp-oauth.ts
---

# 14-04: whoami 필명 반환

## 증상
Claude에서 `whoami`를 부르면 `{"userId": "…"}`만 와서 어느 작가 계정인지 사람이 읽을 수 없었다.

## 원인
`app/mcp/route.ts`가 bearer에서 검증한 `userId`만 직렬화했다. `profiles`는 OAuth 클레임에 막힌 테이블이라(D-17) bearer 클라이언트로 읽을 수 없다.

## 수정
- `0045_mcp_whoami.sql`: `public.mcp_whoami()`(definer·stable·인자 없음). `auth.uid()`·`client_id` 클레임·`mcp_grant_is_live()`가 모두 맞을 때만 본인 `(id, pen_name)` 한 행을 돌려주고 아니면 42501. authenticated만 실행.
- `route.ts`: RPC 결과를 엄격 파싱(정확히 1행, `user_id` = bearer)해 `{ userId, penName }`. 실패하면 userId도 없이 `isError` 고정 문구. 이메일은 내보내지 않는다.

## 검증
- 단위 `route-auth`(성공·실패 4종·이메일 비노출), DB `cross-user`·`read-boundary` 카탈로그(일회용 DB).
- 실제 커넥터 4.1 PASS(2026-12-13): `{userId, penName}`, 이메일 없음. 12-06 #9 재호출에서도 동일.
- **0045는 일회용 DB(`anzafn…`)에만 적용됨. 공유 DB에는 병합 전 적용 필요(없으면 whoami 오류).**

## 커밋
- `db85238` 문서화, `f4a533d` 수정·0045, `398bbc9` 판정 기록
