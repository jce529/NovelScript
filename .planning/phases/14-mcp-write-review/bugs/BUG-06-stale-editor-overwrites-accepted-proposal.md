---
id: BUG-06
title: 열려 있던 에디터 탭에서 저장하면 수락한 제안 내용이 경고 없이 덮어써짐
status: open
severity: high
found: 2026-12-13
found_during: Phase 14 수동 인수 14-09, 체크리스트 5.14 (14-VALIDATION.md "추가 기록 — 5.13 · 5.14 · 12-06 #7")
origin_phase: 14 (14-05·14-06 리뷰 큐 수락·되돌리기 RPC 0042/0046이 에디터 밖에서 본문을 바꾸는 경로를 새로 만들었으나, 에디터 저장은 02-12 이후 기준 버전 확인 없이 덮어쓰기)
files:
  - lib/chapters/actions.ts
  - lib/kb/actions.ts
  - lib/studio/editor-session.ts
  - lib/studio/editor-state.ts
  - app/studio/[workId]/chapters/[chapterId]/page.tsx
  - app/studio/[workId]/chapters/[chapterId]/actions.ts
  - app/studio/[workId]/kb/[nodeId]/page.tsx
---

# BUG-06: 열려 있던 에디터 탭에서 저장하면 수락한 제안 내용이 경고 없이 덮어써짐

## 증상

회차 에디터를 연 탭과 별개의 탭에서 MCP 회차 초안 제안을 리뷰 큐로 수락한다. 그 뒤 원래 탭에서 본문을 고쳐 `회차 저장`을 누르면 "저장했어요"가 뜨고, DB 본문은 **수락 전 원문 + 그 탭의 수정**으로 바뀐다. 수락한 내용이 사라지는데 경고가 없고, 제안은 `accepted`로 남아 작가는 반영된 줄 안다. 데이터 손실이다.

같은 구조가 설정집 문서 에디터에도 있다(설정집 수정안 `kb_edit` 수락·되돌리기 뒤 열려 있던 문서 탭에서 저장). 같은 에디터를 두 탭에서 열고 각각 저장하는 경우도 마찬가지로 앞선 저장이 조용히 사라진다.

## 재현

1. 일회용 DB에서 회차 1화 에디터를 탭 A에서 연다.
2. MCP `save_draft`로 1화 초안 제안을 만든다.
3. 탭 B에서 리뷰 큐를 열고 덩어리 1개를 수락한다(본문 변경, `updated_at` 갱신).
4. 탭 A에서 본문 끝에 `STALE-EDIT`을 붙이고 `회차 저장`.
5. 결과: "저장했어요". DB 본문 = 수락 전 원문 + `STALE-EDIT`. (2026-12-13 15:05~15:20 에이전트 관찰, 제안 `12a8a681`)

## 기대 / 실제

- 기대: 에디터가 불러온(또는 마지막으로 저장한) 뒤 다른 곳에서 본문이 바뀌었으면 저장을 그대로 하지 않고 알린다. 작가가 최신 본문을 받을지, 자기 내용으로 덮어쓸지 고른다.
- 실제: 무조건 덮어쓴다.

## 원인

- `saveChapterContent`(`lib/chapters/actions.ts`)는 소유권만 확인하고 `update chapters set content = $1 where id = $2`를 무조건 실행한다. 에디터가 어떤 버전을 기준으로 편집했는지 서버에 전달되지 않는다.
- `saveNodeContent`(`lib/kb/actions.ts`)도 같다.
- 에디터 상태(`lib/studio/editor-state.ts`)는 `savedContent`(불러온/마지막 저장 본문)를 이미 들고 있지만 저장 요청에 쓰지 않는다.
- Phase 14 이전에는 본문을 바꾸는 경로가 에디터뿐이라 드러나지 않았다. 0042·0046의 수락·되돌리기 RPC가 에디터 밖에서 `content`를 바꾸면서 결함이 데이터 손실로 이어진다.
- 에디터의 "대기 제안 n건" 안내도 열린 탭에서는 다시 불러오지 않는다(부수 관찰, 이번 수정 범위에서는 충돌 감지가 본 대책).

## 수정 방향 (2026-12-13 사용자 확정)

**충돌 시 동작: 경고 후 선택. 범위: 회차 + 설정집 문서 에디터 함께.**

1. **기준 버전 전달**: 저장 요청에 에디터의 기준 본문 해시(`savedContent`의 sha256, `lib/proposals/hash.ts`와 같은 정의)를 함께 보낸다.
2. **서버 비교·조건부 갱신(마이그레이션 없음)**: 서버가 현재 본문과 `updated_at`을 읽어 해시를 비교한다. 다르면 갱신하지 않고 `{ ok: false, conflict: true, currentHash }`를 돌려준다. 같으면 `update ... where id = ? and updated_at = <방금 읽은 값>`으로 갱신해 읽기와 쓰기 사이에 끼어든 변경도 놓치지 않는다(0행이면 다시 읽어 충돌로 처리). 이름 변경·이동처럼 본문이 안 바뀐 `updated_at` 변경은 해시가 같으므로 거짓 충돌이 나지 않는다.
3. **충돌 대화상자**: "다른 곳에서 본문이 바뀌었어요"(제안 수락·되돌리기·다른 탭 저장 등) — 
   - `최신 본문 불러오기`: 내 수정 내용을 클립보드에 복사(실패하면 안내)한 뒤 최신 본문으로 에디터를 다시 불러온다.
   - `내 내용으로 덮어쓰기`: 충돌 응답의 `currentHash`를 기준으로 다시 저장한다(그 사이 또 바뀌면 다시 충돌).
   - 닫기: 아무것도 하지 않고 내 수정은 에디터에 dirty 상태로 남는다.
4. 공용 흐름(`performSave`·editor-state)에서 충돌 결과를 실패와 구분해 처리하고, 두 페이지가 같은 대화상자 컴포넌트를 쓴다.
5. MCP 쓰기 경로(제안 RPC)는 이미 `baseHash`로 낡은 기준을 거절하므로 바꾸지 않는다.

## 검증

- 단위: `saveChapterContent`/`saveNodeContent` — 기준 해시 일치 시 저장, 불일치 시 conflict·미갱신, 조건부 갱신 0행 시 conflict, 덮어쓰기 경로. `performSave` — conflict 결과가 저장 성공으로 처리되지 않고 dirty 유지.
- 페이지: 충돌 대화상자 표시·불러오기·덮어쓰기.
- `npx tsc --noEmit` 0, `npx vitest run --project unit` 전부 통과.
- 수동(가능하면 일회용 DB): 5.14 재현 절차로 탭 A 저장 시 대화상자가 뜨고 수락 내용이 남는지.
