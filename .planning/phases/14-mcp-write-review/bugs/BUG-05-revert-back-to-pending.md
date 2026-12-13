---
id: BUG-05
title: 반영을 되돌리면 제안이 `되돌림`으로 끝나 다시 골라 반영할 수 없음
status: open
severity: medium
found: 2026-12-13
found_during: 14-09 Task 2 수동 인수(사용자 직접 조작). 1개만 반영하려다 2개를 반영한 뒤 되돌림
origin_phase: 14 (14-04 0042 `revert_mcp_proposal`, 14-06 상세 UI)
files:
  - supabase/migrations/0046_mcp_proposal_revert_requeue.sql (신규)
  - lib/proposals/actions.ts
  - lib/proposals/queries.ts
  - components/proposals/proposal-detail.tsx
  - components/proposals/review-model.ts
  - tests/proposals/accept-revert.database.test.ts
  - tests/proposals/review-ui.test.ts
---

# BUG-05: 되돌린 제안을 다시 검토할 수 없음

## 증상
작가가 덩어리를 잘못 골라 반영한 뒤 `반영 되돌리기`를 누르면 본문은 복원된다. 하지만 제안은 `되돌림`(끝 상태)이 되고 화면도 완료 화면에 머문다. 원래 하려던 선택(예: 1개만 반영)을 다시 할 방법이 없다. AI에게 같은 제안을 다시 요청해야 한다.

## 재현
초안 제안 상세 → 덩어리 2개 모두 반영 → `반영 되돌리기` → 확인 → 상태 `되돌림`, 선택 화면으로 돌아가지 않음.

## 기대 / 실제
- 기대(사용자 확정 2026-12-13: "다시 검토 대기로"): 되돌리면 제안이 **검토 대기**로 돌아가고 화면이 덩어리 선택 화면이 된다. 출처·도착 시각·만료일은 유지한다. 다시 반영하면 **되돌리기는 더 이상 없다**(1회 제한 유지, D-P14-05).
- 실제: `status = 'reverted'`로 끝난다.

## 원인
CONTEXT의 "되돌리기 뒤 상태"는 plan 재량이었다. 0042 `revert_mcp_proposal`은 본문을 복원한 뒤 `status = 'reverted'`로 끝내도록 구현됐다. 상세 UI는 되돌린 뒤 `outcome = reverted`로 화면을 고정한다.

## 수정 방향 (사용자 확정)
DB(0046, 재실행 안전):
- `mcp_proposals.reverted_at timestamptz` 열을 추가한다(한 번 되돌렸다는 표시).
- `revert_mcp_proposal`: 본문 복원(기존과 동일) 뒤 제안을 `status='pending'`, `decided_at=null`, `decision=null`, `undo_content=null`, `undo_until=null`, `applied_hash=null`, `created_node_id=null`, `reverted_at=now()`으로 되돌린다(**requeue**). 아래 경우에는 기존처럼 `reverted`로 끝낸다.
  - 만료일이 이미 지났다.
  - 같은 회차에 같은 내용의 대기 초안이 이미 있다(0043 `mcp_proposals_pending_draft_dedupe` 충돌 방지).
  - 반환 JSON에는 `status`(`pending` 또는 `reverted`)와 `requeued` 불리언을 넣는다.
- 반영 함수 3개(`accept_mcp_chapter_draft`·`accept_mcp_kb_edit`·`accept_mcp_kb_create`): `reverted_at`이 있으면 `undo_until`·`undo_content`를 null로 둔다(되돌리기 1회). 반환 JSON의 `undo_until`도 null이다. 나머지 로직은 0042 그대로 옮긴다.
- 상한(작품 30·작가 100)은 되돌려 다시 대기가 된 1건에는 다시 검사하지 않는다(이미 한 번 센 제안).

앱:
- `revertProposal` 결과에 `requeued`를 싣는다. 상세 화면은 requeued이면 `outcome`·선택을 비우고 새 상세(대기, 현재 본문 기준 재비교)를 그린다. 안내는 "반영을 되돌렸어요. 다시 골라 반영할 수 있어요."(role=status). requeued가 아니면 기존 `되돌림` 완료 화면을 유지한다.
- 상세에 `revertedOnce`(reverted_at 존재)를 싣는다. 한 번 되돌린 제안을 다시 반영하면 완료 화면에 "이미 한 번 되돌린 제안이라 다시 되돌릴 수 없어요."를 보여준다("기간이 지났어요" 대신).
- 큐 목록은 상태 필터가 그대로라 requeued 제안이 `검토 대기` 탭에 다시 나온다.

## 검증
- DB(일회용, skipped 0): 되돌리기 → pending·requeued·본문 복원, 재반영 → undo_until null, 두 번째 되돌리기 → `mcp_undo_expired`, 만료된 제안·중복 대기 초안이 있으면 `reverted`로 끝남, kb_create 되돌리기 → 노드 삭제 후 pending(폴더 다시 선택), bearer 거부 유지.
- 단위: 액션 결과 매핑, 상세 화면 requeued 전환·문구, 재반영 완료 화면 문구.
- 수동: 사용자가 같은 흐름(2개 반영 → 되돌리기 → 1개만 반영)을 다시 해 본다.

## 적용 내용 (2026-12-13, bug-execute)
- `supabase/migrations/0046_mcp_proposal_revert_requeue.sql`: `reverted_at` 열을 추가했다. 반영 함수 3개는 0042 본문을 그대로 옮기고 `v_undo_until`·`undo_content`만 바꿨다(한 번 되돌린 제안이면 null). `revert_mcp_proposal`은 0042 본문을 마지막 update 직전까지 그대로 두고, 그 뒤에 requeue하거나 기존처럼 `reverted`로 끝내도록 했다. 반환 JSON에 `requeued`를 넣었다. **일회용 DB(anzafn)에만 적용했고, 공용 DB에는 병합 전에 0045와 함께 적용해야 한다.**
- `lib/proposals/actions.ts`: `revertProposal`이 `{ status: 'reverted' | 'pending', requeued }`를 돌려준다. `pending`인데 `requeued`가 없으면 실패로 처리한다.
- `lib/proposals/queries.ts`: `reverted_at`을 조회해 `revertedOnce`로 싣는다.
- `components/proposals/proposal-detail.tsx`: requeued이면 완료 화면을 비우고 새 상세(대기)로 돌아가며 "반영을 되돌렸어요. 다시 골라 반영할 수 있어요."를 띄운다. 다시 반영해 완료된 화면에는 "이미 한 번 되돌린 제안이라 다시 되돌릴 수 없어요."를 보여준다.
- 테스트: `accept-revert.database` 28/28(일회용 DB, skipped 0)이 통과했다. requeue, 재반영 후 되돌리기 거부, 만료·중복이면 reverted로 끝나는 경우, kb_create 되돌린 뒤 `created_node_id` null을 확인한다. 단위 테스트(`actions` requeued 매핑, `review-ui` 재반영 문구)도 통과했다.
