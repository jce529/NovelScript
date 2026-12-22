---
phase: 14-mcp-write-review
plan: 09
subsystem: mcp / proposals / oauth
tags: [manual-acceptance, disposable-db, migration-0045, migration-0046]
requires: [14-02, 14-04, 14-07, 14-08, 14-10, 14-11, 14-12, 14-13]
provides: [14-09 자동 게이트 재실행 기록, 실제 Claude 커넥터 수동 인수 판정, 12-06 #7·#8·#9 인수, BUG-01~05 수정]
affects: [app/mcp/route.ts, lib/mcp/tools/proposals.ts, lib/proposals/actions.ts, lib/proposals/queries.ts, components/proposals/proposal-detail.tsx, components/proposals/review-model.ts, app/studio/[workId]/review/[proposalId]/actions.ts, supabase/migrations/0045_mcp_whoami.sql, supabase/migrations/0046_mcp_proposal_revert_requeue.sql]
requirements: [MCP-05, MCP-06, MCP-07]
status: 수동 인수 완료(사용자 판정), 단 Task 1 read-boundary FAIL(Phase 14 밖 원인)
key-decisions:
  - "되돌린 제안은 검토 대기로 돌아간다. 되돌리기는 제안당 1회(사용자 결정, BUG-05)."
  - "whoami는 { userId, penName }을 돌려주고 이메일은 넣지 않는다. profiles 차단은 그대로 두고 definer RPC 0045로 읽는다(BUG-04)."
  - "preview.before/after는 바꾼 구간 앞뒤 문맥이다. 형식은 두고 설명·previewNote만 더했다(BUG-03)."
  - "에이전트가 관찰한 PASS 항목을 사용자가 최종 결과로 인정했다(2026-12-13)."
metrics:
  completed: 2026-12-13
---

# 14-09 요약 — 수동 인수

브랜치 `claude/phase14-accept-90de66`(master `90e3958` 기준). 푸시·master 병합·공유 DB 적용은 하지 않았다. DB 작업은 모두 일회용 DB(`anzafn…`)에서만 했다. 상세 판정은 `14-VALIDATION.md`에 있다.

## 결과

| 묶음 | 결과 |
|------|------|
| Task 1 자동 게이트 | 단위 226개 파일 3772/3772(BUG-05 후), tsc·eslint 깨끗함. DB는 같은 날 유효 실행 2회 모두 Phase 14 자체 11개 파일 green. **read-boundary 3건 FAIL**: 0051~0058(phase 21·24·26·27·28)이 만든 테이블·definer RPC에 D-17 가드가 없다. Phase 14 밖 원인이라 총괄에 보고했고, Task 1은 완료로 표시하지 않는다. |
| 실제 Claude 커넥터(묶음 1) | 4.1~4.9, 5.1~5.18 PASS. 5.14(다른 탭 에디터 덮어쓰기)는 재현됨(기록 전용). |
| 375px·키보드·Dialog·role(묶음 2) | PASS. 스크린리더는 접근성 트리 기준 PASS(실제 음성 미청취). |
| 12-06 잔여(묶음 3) | #7 비로그인·만료 ID·독자·허용 외 호스트·동의 카드·승인 실패·거부 PASS, #8 375px PASS, #9 1시간 뒤 refresh 회전·재호출 PASS. |
| 사이드 채팅(묶음 4) | 과금·실패 문구·정산 1회·주입 방어 PASS. 덩어리당 6회 상한·`empty_answer`·BYOK 경로는 2026-12-22 PASS(`14-VALIDATION.md`). |

## 인수 중 고친 버그 (`.planning/fixed/14-01`~`14-05`)

| ID | 내용 | 커밋 |
|----|------|------|
| 14-01 | 초안 상세 라벨을 상태별로(`지금 본문` / `제안 당시 본문`) | `f4a533d` |
| 14-02 | 반영·거절·되돌리기 직후 헤더·사이드바 대기 배지 즉시 갱신(`refresh()`) | `f4a533d` |
| 14-03 | preview 앞뒤 문맥 의미를 도구 설명·`previewNote`로 안내 | `f4a533d` |
| 14-04 | `whoami` → `{ userId, penName }`, 0045 `mcp_whoami()` | `f4a533d` |
| 14-05 | 되돌리면 검토 대기로 복귀, 되돌리기 1회, 0046 | `a701af6` |

## 병합 전 필요한 일

1. **공유 DB에 0045·0046 적용**(총괄 별도 승인). 0045가 없으면 whoami가 오류를 내고, 0046이 없으면 되돌리기 응답에 `requeued`가 없어 앱이 실패로 처리한다.
2. read-boundary 회귀(0051~0058)를 원인 phase에서 고친 뒤 `tests/mcp/read-boundary.database.test.ts`를 다시 돌린다.

## 남은 이슈

- 스크린리더: 접근성 트리 기준 PASS(2026-12-13). 실제 음성은 미청취. 사소한 관찰 3건(체크박스 이름 중복, 되돌리기 중 포커스 body, 문서 제목 "Create Next App")은 VALIDATION에 기록.
- ~~D-P14-11 6회 상한·`empty_answer`·BYOK 경로 미확인.~~ 2026-12-22 확인.
- 5.14: 수락 뒤 열려 있던 에디터 탭에서 저장하면 수락한 내용이 경고 없이 덮어써진다. 알려진 한계로 기록만 했고, 데이터 손실 위험이 있어 후속 수정 후보다.
- 일회용 DB의 1화 본문 끝에 점검용 `STALE-EDIT`이 남아 있다(일회용이라 정리하지 않음).

## 커밋

| 해시 | 내용 |
|------|------|
| `90e3958` | 11-13 수동 인수 기록 |
| `db85238`·`f4a533d` | BUG-01~04 문서·수정(0045) |
| `3dad282`·`a701af6` | BUG-05 문서·수정(0046) |
| `398bbc9`·`c438586`·`684ae98`·`f69025d`·`e9320cb` | 12-13 자동 게이트·수동 인수 기록 |
| `d5e2dca` | BUG-01~05 완료 정리 |
