---
phase: 29-comments-and-comment-reports
plan: "04"
subsystem: reader
tags: [comments, viewer, ui, sheet, a11y]
requirements: [CMT-01, CMT-02, CMT-03, CMT-04, CMT-06]
requires:
  - "29-03 lib/reader/comments.ts (DTO·commentCapabilities·commentBlockerNotice·mergeCommentPages·getChapterComments)"
  - "29-03 comment-actions.ts 서버 액션 7개"
provides:
  - "components/reader/comment-panel.tsx — 댓글 N 진입 버튼 + 우측 400px 패널/모바일 하단 시트, 상태 리듀서·컨트롤러"
  - "뷰어 하단 바 댓글 진입, page.tsx initialComments"
affects: [29-09]
key-files:
  created:
    - components/reader/comment-panel.tsx
    - tests/reader/comment-panel.test.ts
  modified:
    - components/reader/viewer-shell.tsx
    - app/works/[workId]/chapters/[chapterId]/page.tsx
    - lib/reader/viewer-chrome.ts
    - tests/reader/viewer-wiring.test.ts
    - lib/reader/comments.ts (29-03 교차 검증 W1 fix)
    - tests/reader/comments.test.ts (29-03 교차 검증 W1 fix)
decisions:
  - "목록 상태는 ViewerShell이 항상 렌더하는 CommentPanel(useReducer, 초기 props 1회만 읽음)에 둔다. 시트 개폐·revalidate 재렌더가 목록을 초기화하거나 뷰어를 재마운트하지 않는다. 상단 작성 초안도 시트를 닫아도 유지."
  - "시트는 modal='trap-focus' — 포커스 트랩·Esc 닫기는 유지하되 페이지 스크롤 잠금을 걸지 않아 읽기 위치·reading-progress에 손대지 않는다. finalFocus는 하단 바 댓글 버튼."
  - "revalidate가 붙은 액션 응답으로 page가 같은 key로 재렌더될 때 저장 위치 복원이 다시 돌지 않도록 ViewerShell에서 initialReadingState를 useState로 고정."
  - "오버레이(댓글·목차)가 열린 상태의 Esc는 하단 바를 숨기지 않는다(닫힌 뒤 포커스가 inert 바 안 버튼으로 돌아가야 하므로)."
  - "작성은 낙관 삽입 없이 성공 후 재조회: 최상위는 최신순 첫 페이지 다시 읽기(좋아요순이었으면 최신순으로 전환), 답글은 마지막으로 보인 답글 뒤부터 다시 읽어 merge."
  - "답글 버튼은 같은 스레드 부모로 보낸다(@ 자동 삽입 없음). 숨김·삭제 부모 아래 답글 행에는 답글 버튼 없음."
metrics:
  duration: "약 45분"
  completed: 2026-12-14
---

# Phase 29 Plan 04: 독자 댓글 패널·하단 바 연결 Summary

뷰어 하단 바 `댓글 (준비 중)`을 `댓글 N` 진입으로 바꾸고, 데스크톱 우측 400px 패널·768px 미만 약 80% 하단 시트로 댓글 조회·작성·답글·좋아요·수정·삭제·신고와 모든 비활성 상태(비로그인·본인 확인·댓글 정지·계정 정지·작품 닫힘·스팸 제한)를 UI-SPEC 문구대로 구현했다.

## 실행한 task

| Task | 내용 | 커밋 |
| ---- | ---- | ---- |
| (오케스트레이터 추가) 29-03 W1 | `commentCapabilities.canReply`를 blocker 없음/`auth_required`만 true로, 테스트 추가 | `21c08d1`, `410adc9`(29-03-SUMMARY 기록) |
| 04-01 RED | 상태·작성 영역 안내·목록 렌더 테스트(import 실패 확인) | `09a593b` |
| 04-01 GREEN | `comment-panel.tsx` 패널·시트·리듀서·컨트롤러 | `798cbfa` |
| 04-02 RED | 행 상호작용·하단 바·page 전달 테스트(viewer-wiring 3개 실패 확인) | `68b250c` |
| 04-02 GREEN | viewer-shell·page.tsx 연결, overlay `comments` | `d62621a` |

## 구현 요점
- 헤더 `댓글 {N}` · `최신순`/`좋아요순`(aria-pressed) · `닫기`(44px), 상단 고정 작성 영역(`댓글을 입력하세요`, `n/800`, 빈 입력·800자 초과 비활성), 목록 `ul/li`, 답글은 중첩 `ul` + `CornerDownRight` 1단, 부모별 `답글 {n}개 더 보기`, 하단 `댓글 더 보기`(id 중복 제거 merge).
- 행: 닉네임 · `작가` 배지(`authorRole==='writer'` 또는 `isWorkAuthor`) · 상대 시각(`<time>`) · `(수정됨)` · 본문(텍스트 노드, `whitespace-pre-wrap`, `overflow-wrap:anywhere`) · 액션 줄(`commentCapabilities` 그대로). 본인 글은 `수정`/`삭제`, 신고 없음. 좋아요 버튼은 `aria-pressed` + `aria-label="좋아요 n"`.
- 자리표시 행은 자리표시 문구만(작성자·좋아요·액션·원문 없음), 답글은 그대로.
- 작품 닫힘: 입력창 없이 `작가가 댓글을 닫았어요`, 목록은 읽기 전용(좋아요 수는 정적 텍스트, 좋아요·답글·신고·수정·삭제 버튼 없음).
- 비로그인: 입력창 비활성 + `로그인하고 댓글을 남겨 보세요` + `로그인`(`/login?next=<회차 경로>`). 좋아요·신고·답글을 누르면 `로그인이 필요해요.` 토스트(로그인 액션).
- 본인 확인 없음: `본인 확인하기` → `/account`. 댓글 정지: 종료 시각을 `Intl.DateTimeFormat('ko-KR')` 로컬 시간대로. 계정 정지: `WRITE_SUSPENDED_MESSAGE`.
- 실패 시 입력 유지 + aria-live 오류(스팸 제한 포함), pending 중 버튼 비활성·스피너. 좋아요는 낙관 토글 → 서버 값으로 확정, 실패·예외 시 롤백 + 토스트, 처리 중 중복 클릭 무시.
- 삭제 확인 `이 댓글을 삭제할까요? 답글은 남아요.` → `삭제`(destructive) → 자리표시로 교체, N 감소. 신고 대화상자 4종 라디오 + `신고하기`, 성공 토스트 `신고가 접수됐어요`, 중복이면 대화상자 안에 `이미 신고한 댓글이에요`(이후 같은 댓글 재신고 시 바로 안내).
- 다크: 시트·대화상자가 포털이라 `dark` 클래스를 직접 붙인다(설정 팝오버와 같은 방식).
- 모바일 시트 상단 손잡이를 96px 이상 끌어내리면 닫힘(`닫기` 버튼 병행).

## 검증 (실제 명령·결과)
- `node node_modules/vitest/vitest.mjs run tests/reader/comment-panel.test.ts --project unit` → **22 passed** (unit 수집 확인).
- `node node_modules/vitest/vitest.mjs run tests/reader/viewer-wiring.test.ts tests/reader/comment-panel.test.ts --project unit` → **37 passed**.
- `node node_modules/vitest/vitest.mjs run tests/reader/comments.test.ts --project unit` → **34 passed** (W1 케이스 포함).
- `node node_modules/vitest/vitest.mjs run tests/reader --project unit` → **31 files, 452 passed, 0 failed** (viewer-chrome·reading-progress*·chapter-open 등 회귀 포함).
- `npx tsc --noEmit` → 오류 없음. `npx eslint`(변경 파일) → 경고 없음.
- DB 테스트 없음(이 plan은 UI). 공유 DB 미접촉.

### 브라우저로 확인하지 않은 항목 (미검증)
테스트는 renderToStaticMarkup와 순수 리듀서/컨트롤러로만 했다(testing-library·jsdom 없음). 다음은 실제 브라우저에서 확인되지 않았다.
- 시트 실제 개폐·애니메이션, 데스크톱 400px/모바일 80dvh 배치, 375/390px 가로 스크롤 없음, 200% 확대.
- Esc·닫기 후 포커스가 `댓글 N` 버튼으로 돌아가는지, 트랩 동작, 끌어내려 닫기 제스처.
- 패널을 연 채/작성 후 revalidate 재렌더에서 본문 스크롤·reading-progress가 그대로인지(코드상 근거: 스크롤 잠금 없음, 상태 비재마운트, initialReadingState 고정).
- `modal="trap-focus"`에서 바깥 클릭 시 닫힘·배경 오버레이 표시 방식, 다크 모드 대비.

## Deviations from Plan

1. **[지침] 테스트 파일 확장자** — plan의 `tests/reader/comment-panel.test.tsx` 대신 `.test.ts`(createElement). vitest가 `.test.ts`만 수집하기 때문(공통 지침).
2. **[Rule 3] `lib/reader/viewer-chrome.ts`** (files_modified 밖, 공용) — `ChromeOverlay`에 `'comments'` 한 단어 추가. 댓글 시트를 목차·설정과 같은 overlay로 다뤄 열려 있는 동안 하단 바를 고정하기 위함. 리듀서 로직 변경 없음.
3. **[Rule 1] ViewerShell `initialReadingState` 고정** — open 스냅샷이 null인 경우 revalidate 재렌더로 새 객체가 들어오면 `useReadingProgress`의 복원 effect가 다시 돌 수 있었다. `useState`로 첫 값만 쓰게 했다.
4. **[Rule 1] 오버레이를 닫는 Esc가 하단 바를 숨기던 문제** — 기존 window Esc 핸들러가 시트 닫힘과 같은 키 이벤트로 바를 숨겨(inert) 포커스 복귀 대상이 사라질 수 있었다. 마지막 커밋 시점 overlay를 ref로 보고, overlay가 열려 있었으면 hide하지 않는다(목차 시트에도 적용).
5. **오케스트레이터 추가 지시(29-03 W1)** — `lib/reader/comments.ts` `commentCapabilities` 최소 수정 + `tests/reader/comments.test.ts` 케이스, 29-03-SUMMARY 기록. 처음 SUMMARY 편집이 `python3`(Windows Store 스텁)로 조용히 실패해 별도 docs 커밋(`410adc9`)으로 반영.
6. **viewer-wiring 기존 단언 변경** — `댓글 (준비 중)` 포함 단언을 미포함으로 바꾸고, page/shell 댓글 테스트 2개를 추가.

## 공용 파일 변경 (병렬 phase 주의)
- `lib/reader/viewer-chrome.ts` (`ChromeOverlay` 유니언 확장), `components/reader/viewer-shell.tsx`(Esc 가드·initialReadingState 고정), `app/works/[workId]/chapters/[chapterId]/page.tsx`(댓글 첫 페이지 조회 추가 — 회차 요청마다 RPC 1~2회 추가).

## Known Stubs
없음.

## Threat Flags
없음 — 새 네트워크 표면 없음(29-03 서버 액션 사용). T-29-11(텍스트 노드), T-29-12(자리표시 DOM 비노출, 테스트로 고정), T-29-13(pending 비활성·좋아요 중복 클릭 무시) 반영.

## 남은 이슈
- 위 "브라우저로 확인하지 않은 항목" 전부(UAT/29-09에서 확인 필요).
- 최상위 등록 후 최신순 첫 페이지로 교체되므로 그 전에 `더 보기`로 불러온 목록은 사라진다(의도: 새 댓글을 맨 위에 보여줌).
- 답글이 많은 스레드(미로드 답글 존재)에서 새 답글은 다음 `답글 더 보기` 페이지에 있을 수 있다.
- 시트를 닫으면 답글·수정 입력 중이던 내용은 사라진다(상단 작성 초안만 유지).
- `graphify update`·요구사항 노드 재연결은 공통 지침상 하지 않음(총괄 세션 몫). STATE/ROADMAP 미수정.

## Self-Check: PASSED
- FOUND: components/reader/comment-panel.tsx, tests/reader/comment-panel.test.ts
- FOUND commits: 21c08d1, 410adc9, 09a593b, 798cbfa, 68b250c, d62621a (삭제된 추적 파일 없음)

## 교차 검증 (2026-12-14, 오케스트레이터)
- 검증자: Codex `gpt-6-sol`. **BLOCKER 0, WARNING 3** → 전부 `ef79ada` fix(29-04)로 반영.
- W1 (revalidate 뒤 옛 권한·본문): `CommentPanel`이 새 `initial`을 렌더 중 감지해 `server-sync`를 보낸다(`syncWithServer`). viewer(commentsEnabled·blocker·restriction)와 `total`은 서버 값을 따르고, 첫 페이지 스레드는 id로 서버 값으로 바뀐다(숨김·삭제는 자리표시가 되고 로컬 본문은 남지 않음). 로컬 `더 보기` 페이지·펼친 답글·초안·패널 상태는 유지된다. 최신순이면 서버에만 있는 새 스레드를 맨 위에 붙이고, 좋아요순이면 알려진 스레드만 갱신한다. 첫 로드에 실패했던 상태라면 서버 페이지로 채운다.
- W2 (등록 성공 + 재조회 실패): `submit`이 `{ ok: true, refreshFailed: true }`를 돌려준다. 입력은 비우고, 목록·이전 정렬은 그대로 둔 채 `댓글을 등록했어요. 목록을 불러오지 못했어요.`(답글은 `답글을 …`) 배너(role=alert)와 `다시 시도`(`retryRefresh`, 재조회만 하고 재제출은 없음)를 띄운다.
- W3 (남은 답글 20개 초과 스레드의 새 답글): 답글 등록 뒤 마지막으로 보인 답글부터 새 답글 id가 나올 때까지 최대 `REPLY_FOLLOW_PAGES`=10페이지(200개)를 이어 읽는다. 그보다 많으면 `답글 더 보기`로 남는다(한계).
- 검증: `tests/reader/comment-panel.test.ts` 27 passed(+5). `tests/reader` unit 31개 파일 **457 passed**. `npx tsc --noEmit` 0. eslint 경고 없음.
- 미검증: prop 재수신 자체(렌더 중 동기화)는 DOM이 없어 재렌더 테스트를 못 했고, 리듀서(`server-sync`)와 SSR 스모크만 확인했다.
