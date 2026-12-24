---
id: BUG-02
title: 작가가 발행을 취소하거나 삭제하면 소장한 회차를 읽을 수 없음
status: open
severity: high
found: 2026-12-24
found_during: 공개 전 점검 A-05 (.planning/gaps/2026-12-24-prelaunch-audit.md)
origin_phase: 06 (57e1c8e, 0005_commerce.sql의 can_view가 소장 여부보다 발행 여부를 먼저 요구)
files:
  - supabase/migrations/0005_commerce.sql
  - supabase/migrations/0039_mcp_read_boundary.sql
  - lib/chapters/actions.ts
  - lib/reader/library-owned.ts
  - app/studio/[workId]/chapters/[chapterId]/page.tsx
  - supabase/migrations/0072_owned_chapter_retention.sql
  - lib/reader/retained-chapters.ts
---

# BUG-02: 작가가 발행을 취소하거나 삭제하면 소장한 회차를 읽을 수 없음

## 증상
소장함은 "소장한 회차는 기간 제한 없이 언제든 다시 볼 수 있어요"라고 안내한다. 그러나 작가가 발행을 취소하면 토큰을 낸 독자도 본문을 읽지 못하고, 소장함에서도 회차가 사라진다. 발행 취소 창은 구매자가 있다는 사실을 알리지 않는다.

## 재현
1. 독자가 유료 회차를 소장한다(`entitlements` 행, `expires_at` null).
2. 작가가 `발행 취소`를 누른다(`is_published=false`). 또는 API로 `chapters.deleted_at`·`works.deleted_at`을 채운다(0006의 열 단위 UPDATE 권한으로 가능).
3. 독자가 `/works/{workId}/chapters/{chapterId}`를 연다 → 404. 소장함에서도 빠진다.

## 기대 / 실제
- 기대: 유효한 소장권이 있으면 계속 읽을 수 있다.
- 실제: 소장권 행은 남아 있지만 읽을 수 없다. 공유 DB의 피해는 2026-12-24 기준 소장 5건 중 0건이다.

## 원인
- `can_view`(최종 0039)는 `world_work_reader_visible`(발행 회차가 하나 이상 있는 작품)과 `is_published`, `deleted_at is null`을 모두 요구한 뒤에야 `chapter_entitled`를 본다.
- `read_chapter_content`, `get_chapter_access_state`, `list_chapter_access`(0039)와 works/chapters 공개 읽기 정책(0050)도 발행·미삭제를 요구한다.
- 앱의 `getPublicChapter`, `listPublicChapters`, `getPublicWork`, `listLibraryOwned`가 같은 조건을 되풀이한다.
- 작가 탈퇴(`purge_account_data`, 0028)는 작품·회차를 건드리지 않으므로 지금도 소장 회차가 유지된다.

## 수정 방향
2026-12-24 사용자 결정:
- 발행 취소: **구매자에게는 계속 보이고 새 독자에게만 숨긴다.** 발행 취소 창에서 작가에게 소장 독자 수와 결과를 알린다.
- 회차 삭제, 작품 삭제, 작가 탈퇴에도 같은 규칙을 적용한다.
- 관리자 블라인드는 소장자에게도 막는다. 발행 취소·삭제와 겹쳐도 블라인드가 우선한다.
- 블라인드된 소장 회차는 A-04 환불과 연계해 환불이나 보상을 한다.

### 적용한 변경
- `0072_owned_chapter_retention.sql`(일회용 DB에만 적용, 공유 DB 미적용)
  - `chapter_retained`(내부용): 공개 상태가 아니지만 호출자가 유효한 소장권을 가진 회차인지 판정한다.
  - `can_view`, `read_chapter_content`, `get_chapter_access_state`에 위 판정을 더했다. 작가 경로, 구매, 댓글 조건은 그대로다.
  - `list_retained_chapters`: 본인이 소장한 비공개 회차의 메타데이터. RLS는 넓히지 않았다.
  - `count_chapter_holders`: 작가 본인 회차의 소장 독자 수(숫자만).
  - `list_blinded_chapter_purchases`: 블라인드된 소장 회차의 구매 건(service_role 전용, 읽기만). A-04가 쓴다.
- 뷰어·목차·이전/다음 화: 소장한 비공개 회차를 원래 순서에 `비공개` 표시로 넣는다. 뷰어 위에 안내 문구를 보이고 댓글은 닫는다.
- 작품 전체가 비공개면 작품 화면은 제목과 소장 회차 목록만 보여 준다.
- 소장함과 이어 읽기에서 계속 열 수 있다. 소장함 행에 비공개 회차 수를 표시한다.

### 남은 부분
- 실제 환불·보상(독자 토큰 반환, 작가 크레딧 처리, 소장권 취소, 화면)은 A-04 몫이며 이 커밋에 없다.
- 0072를 공유 DB에 적용하기 전에는 앱이 이전 동작을 유지한다.

## 검증
- 발행 취소·회차 삭제·작품 삭제·블라인드 각각에서 구매자, 비구매자, 비로그인, 작가, OAuth 호출자의 접근을 DB 테스트로 확인한다.
- 비공개 회차의 제목·본문이 구매자가 아닌 호출자에게 나가지 않는다.
- 타입 검사, 린트, 관련 단위 테스트.
