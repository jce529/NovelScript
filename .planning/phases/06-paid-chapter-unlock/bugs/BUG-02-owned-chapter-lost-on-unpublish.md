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
(사용자 확인 후 확정)
- 발행 취소: A 구매자에게는 계속 보이고 새 독자에게만 숨김 / B 판매된 회차는 발행 취소 불가 / C 취소하면 환불
- 회차·작품 삭제와 작가 탈퇴에 같은 규칙을 적용할지
- 관리자 블라인드는 소장자에게도 막을지(현행 0009 D-13)

## 검증
- 발행 취소·회차 삭제·작품 삭제·블라인드 각각에서 구매자, 비구매자, 비로그인, 작가, OAuth 호출자의 접근을 DB 테스트로 확인한다.
- 비공개 회차의 제목·본문이 구매자가 아닌 호출자에게 나가지 않는다.
- 타입 검사, 린트, 관련 단위 테스트.
