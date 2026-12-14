---
phase: 29-comments-and-comment-reports
plan: "03"
subsystem: reader
tags: [comments, server-actions, dto, error-mapping, reports]
requirements: [CMT-01, CMT-02, CMT-03, CMT-04, CMT-06]
requires:
  - "0059 get_chapter_comments / get_comment_replies / create_comment / edit_comment / delete_comment / toggle_comment_like"
  - "0060 report_comment / get_my_comment_restriction"
provides:
  - "lib/reader/comments.ts — 댓글 조회·DTO·오류 코드·순수 UI 헬퍼·RPC 어댑터"
  - "app/works/[workId]/chapters/[chapterId]/comment-actions.ts — 세션 기반 서버 액션 7개"
affects: [29-04, 29-09]
key-files:
  created:
    - lib/reader/comments.ts
    - app/works/[workId]/chapters/[chapterId]/comment-actions.ts
    - tests/reader/comments.test.ts
  modified: []
decisions:
  - "lib 함수는 사용자 ID를 받지 않는다. 세션 쿠키 클라이언트로 RPC를 부르면 DB가 auth.uid()로 행위자를 정한다(T-29-08). 서버 액션은 getUser()로 로그인 여부만 먼저 거른다."
  - "공개 DTO는 RPC JSON에서 화이트리스트로 만든다. 자리표시는 {state, id, parentId, placeholder}뿐이고 형식이 어긋난 행이 하나라도 있으면 페이지 전체를 load_failed로 실패시킨다(fail closed)."
  - "행별 액션 가능 여부는 DTO 필드가 아니라 순수 함수 commentCapabilities(item, viewer, threadParentVisible)로 계산한다 — 답글 더 보기 RPC는 작품 닫힘·부모 상태를 돌려주지 않아서, 뷰어 상태를 한 번 받아 UI가 같은 규칙으로 판정하게 했다."
  - "revalidatePath는 작성·수정·삭제 성공 때만 리터럴 회차 경로(/works/{workId}/chapters/{chapterId}, type 없음)로 호출한다. 좋아요·신고는 페이지 데이터(댓글 N)를 바꾸지 않으므로 액션 응답에 회차 재렌더를 붙이지 않는다."
  - "본문 길이는 코드 포인트로 센다(DB char_length와 같음). trim 후 1~800자, DB comment_normalize_body가 최종 경계."
metrics:
  duration: "약 25분"
  completed: 2026-12-14
---

# Phase 29 Plan 03: 댓글 조회·서버 액션 계약 Summary

회차 댓글 조회(최신순·좋아요순 20개, 부모별 답글 3개 + 나머지 커서)와 작성·답글·수정·삭제·좋아요·신고 서버 액션을 0059/0060 RPC 위에 만들었다. DTO는 화이트리스트로만 만들어 삭제·숨김 글의 본문·작성자·좋아요·신고 정보가 응답에 없고, DB 오류는 안정된 코드와 UI-SPEC 문구로 바뀐다(원문 SQL 비노출).

## 실행한 task

| Task | 내용 | 커밋 |
| ---- | ---- | ---- |
| RED (03-01 + 03-02) | unit 테스트 33개, 구현 부재로 import 실패 확인 | `6e2af29` |
| 03-01 GREEN | `lib/reader/comments.ts` 조회·DTO·헬퍼·어댑터 | `bc4fd40` |
| 03-02 GREEN | `comment-actions.ts` 서버 액션 | `abb22f2` |

## 29-04(UI)가 쓸 계약

### `lib/reader/comments.ts` (클라이언트에서도 import 가능 — `server-only` 없음)

상수
- `COMMENT_REPORT_CATEGORIES = ['욕설·비하·혐오', '스포일러', '광고·도배', '기타'] as const` (0060 CHECK와 동일, 신고 라디오의 원천), 타입 `CommentReportCategory`
- `COMMENT_PAGE_SIZE = 20`, `COMMENT_REPLY_PREVIEW = 3`, `COMMENT_REPLY_PAGE_SIZE = 20`, `COMMENT_BODY_MAX = 800`
- `COMMENT_DELETED_PLACEHOLDER = '삭제된 댓글'`, `COMMENT_HIDDEN_PLACEHOLDER = '관리자에 의해 숨겨진 댓글'`
- `COMMENT_SORTS = ['latest', 'likes']`, 타입 `CommentSort`

**오류 코드 → 문구 매핑 위치: `COMMENT_ERROR_MESSAGES` (`Record<CommentErrorCode, string>`)**. 액션 실패 결과에는 이미 `error`(이 문구)가 들어 있다.

| code | 문구 |
| --- | --- |
| `auth_required` | 로그인이 필요해요. |
| `write_suspended` | (기존 `WRITE_SUSPENDED_MESSAGE`) |
| `comment_suspended` | 댓글 작성이 제한된 계정이에요 |
| `verification_required` | 본인 확인 후 댓글을 쓸 수 있어요 |
| `comments_closed` | 작가가 댓글을 닫았어요 |
| `chapter_unavailable` | 지금은 이 회차의 댓글을 이용할 수 없어요. |
| `parent_unavailable` | 삭제되었거나 숨겨진 댓글에는 답글을 달 수 없어요. |
| `invalid_comment_body` | 댓글 내용을 입력해 주세요. |
| `comment_too_long` | 댓글은 800자까지 쓸 수 있어요. |
| `comment_rate_limited` | 잠시 후 다시 시도해 주세요. 댓글은 1분에 5개까지 쓸 수 있어요. |
| `comment_not_found` | 댓글을 찾을 수 없어요. |
| `not_comment_author` | 본인이 쓴 댓글만 수정·삭제할 수 있어요. |
| `comment_unavailable` | 삭제되었거나 숨겨진 댓글이에요. |
| `own_comment` | 본인 댓글은 신고할 수 없어요. |
| `already_reported` | 이미 신고한 댓글이에요 |
| `invalid_report_reason` | 신고 사유를 선택해 주세요. |
| `invalid_input` | 요청을 처리하지 못했어요. 다시 시도해 주세요. |
| `load_failed` | 댓글을 불러오지 못했어요. |
| `unavailable` | 지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요. |

타입
- `CommentResult<T> = ({ ok: true } & T) | { ok: false; code: CommentErrorCode; error: string }`
- `VisibleComment { state: 'visible', id, parentId, body, authorName, authorRole: 'writer'|'reader', isWorkAuthor, isMine, likeCount, liked, edited, createdAt (ISO) }`
- `PlaceholderComment { state: 'deleted'|'hidden', id, parentId, placeholder }` — 본문·작성자·좋아요·시각·액션 상태 없음
- `CommentItem = VisibleComment | PlaceholderComment`
- `CommentThread = CommentItem & { replyCount, replies: CommentItem[] (첫 3개, 오래된 순), repliesCursor: string|null }` — `답글 {n}개 더 보기`의 n = `replyCount - replies.length`(+ 더 불러온 수)
- `CommentCursor { id, likeCount: number|null }`
- `CommentViewerState { loggedIn, commentsEnabled, blocker: CommentWriteBlocker|null, restriction: {permanent, endsAt}|null }`
- `CommentWriteBlocker = 'auth_required'|'write_suspended'|'comment_suspended'|'verification_required'|'comments_closed'`
- `ChapterCommentsPage { total, viewer, items: CommentThread[], nextCursor: CommentCursor|null }` — `total`은 삭제·숨김 제외 댓글+답글 수(`댓글 N`)
- `CommentRepliesPage { items: CommentItem[], nextCursor: string|null }`

순수 헬퍼
- `mergeCommentPages(existing, incoming)` — 더 보기 결과를 id로 중복 제거해 뒤에 붙인다(좋아요순 드리프트 대응, 답글에도 사용).
- `commentCapabilities(item, viewer, threadParentVisible = true)` → `{canLike, canReply, canReport, canEdit, canDelete}`. 자리표시·닫힌 작품이면 전부 false(D-06/D-14). 비로그인에게도 좋아요·신고·답글은 true(눌렀을 때 로그인 안내용). 답글 행의 `답글`은 스레드 부모가 visible일 때만.
- `commentBlockerNotice(viewer, formatEndsAt?)` → 작성 영역 안내 문구(UI-SPEC 작성 영역 상태 표) 또는 null. 댓글 정지 종료 일시는 `formatEndsAt(iso)`로 로컬 시간대 포맷을 넘긴다. 비로그인은 `로그인하고 댓글을 남겨 보세요`.
- `validateCommentBody(body)` (클라이언트 사전 검사용, 코드 포인트 기준), `commentBodyLength(body)` (`0/800` 표시용), `isCommentUuid`.

서버 쪽 함수(세션 클라이언트를 받는다): `getChapterComments(supabase, {workId, chapterId, sort?, cursor?})` → `CommentResult<{page: ChapterCommentsPage}>`, `getCommentReplies(supabase, {parentId, cursorId?})`, `createComment`, `editComment`, `deleteComment`, `toggleCommentLike`, `reportComment`. **page.tsx(서버 컴포넌트)는 `createClient()` 후 `getChapterComments`를 직접 불러 초기 페이지·`total`·`viewer`를 패널에 넘기면 된다.**

### 서버 액션 `app/works/[workId]/chapters/[chapterId]/comment-actions.ts`

| 액션 | 입력 | 성공 결과 | revalidate |
| --- | --- | --- | --- |
| `loadChapterCommentsAction` | `{workId, chapterId, sort?, cursor?: {id, likeCount}}` | `{ok, page: ChapterCommentsPage}` | 없음 |
| `loadCommentRepliesAction` | `{parentId, cursorId?}` (첫 호출은 `thread.repliesCursor`) | `{ok, page: CommentRepliesPage}` | 없음 |
| `createCommentAction` | `{workId, chapterId, body, parentId?}` | `{ok, id, parentId, createdAt}` — 답글의 답글이면 parentId는 최상위로 정규화된 값 | 회차 경로 |
| `editCommentAction` | `{workId, chapterId, commentId, body}` | `{ok, id, body (trim된 값), editedAt}` | 회차 경로 |
| `deleteCommentAction` | `{workId, chapterId, commentId}` | `{ok, id}` | 회차 경로 |
| `toggleCommentLikeAction` | `{workId, chapterId, commentId}` | `{ok, liked, likeCount}` (DB 값 — 낙관 반영 확정/롤백 기준) | 없음 |
| `reportCommentAction` | `{workId, chapterId, commentId, reasonCategory}` | `{ok, id}` | 없음 |

- 사용자 ID 입력 없음(넘겨도 무시). 쓰기 액션은 비로그인이면 DB 호출 없이 `auth_required`.
- 등록 성공 응답은 새 댓글 DTO를 주지 않는다(RPC가 id만 반환). UI-SPEC "서버 성공 후 목록 맨 위/스레드에 추가"는 성공 뒤 `loadChapterCommentsAction`(최신순 첫 페이지) 또는 `loadCommentRepliesAction`으로 다시 읽어 `mergeCommentPages`로 합치면 된다.
- Next 16 문서: 서버 액션은 클라이언트에서 하나씩 순차 실행된다(병렬 Promise.all 기대 금지). `revalidatePath`가 불린 액션 응답에는 현재 회차의 RSC 재렌더가 같이 온다 — ViewerShell이 재마운트되지 않게 패널 상태를 key 바뀌지 않는 곳에 두어야 한다.

## 검증 (실제 명령·결과)
- RED: 구현 파일을 잠시 스크래치로 옮기고 `node node_modules/vitest/vitest.mjs run tests/reader/comments.test.ts --project unit` → import 실패(1 failed suite, no tests). 원위치 후 RED 커밋.
- GREEN: 같은 명령 → **33 passed, 0 failed, 0 skipped** (unit 프로젝트로 수집됨 — 파일에 DB 마커 없음).
- 타입: `npx tsc --noEmit` → 오류 없음(첫 실행 때 보인 `tests/admin/comment-moderation.test.ts` 오류는 동시 진행 중인 29-05 작업 파일이었고 재실행 시 사라짐).
- DB 테스트는 이 plan에 없다(RPC 실동작은 29-01/29-02 실DB 테스트가 검증). 공유 DB에는 아무것도 하지 않았다.

## Deviations from Plan

### 설계 선택(plan 재량 범위)
1. **액션 가능 상태를 DTO 필드가 아닌 순수 함수로** — plan은 "닫힌 작품에서 상호작용 가능 상태 false"를 요구한다. `get_comment_replies`가 작품 닫힘·부모 상태를 주지 않아 행마다 플래그를 넣으면 답글 더 보기에서 값이 비게 되므로 `commentCapabilities(item, viewer)`로 같은 규칙을 적용하게 했다. 자리표시 DTO에는 액션 관련 필드가 아예 없다.
2. **좋아요·신고는 revalidate하지 않음** — plan의 "성공 시 회차 경로 캐시 갱신"은 페이지가 렌더하는 데이터(댓글 수)가 바뀌는 작성·수정·삭제에만 적용했다. 좋아요마다 회차 RSC 재렌더가 응답에 실리는 비용을 피했다.
3. **lib가 userId를 받지 않음** — 기존 `submitReport`(reporterId 인자)와 달리 RPC가 auth.uid()를 쓰므로 위조 가능한 인자를 아예 두지 않았다.
4. **세션 조회 실패(getUser throw)는 비로그인으로 처리**(fail closed).

### Auto-fixed Issues
없음.

### TDD 순서 메모
구현 초안을 테스트보다 먼저 썼으나, 구현을 치운 상태에서 테스트가 실패하는 것을 확인한 뒤 RED를 먼저 커밋하고 GREEN을 task별로 커밋했다.

### 공용 파일 변경
없음. 기존 `lib/reader/reports.ts`·작품 신고 액션(`actions.ts`)은 바꾸지 않았다.

## Known Stubs
없음.

## Threat Flags
없음 — 새 표면은 서버 액션 7개이며 모두 plan threat model(T-29-08 세션 신원, T-29-09 DTO 필드 제거, T-29-10 오류 매핑) 안에서 처리했다.

## 남은 이슈
- 좋아요순 "더 보기"는 페이지 사이 좋아요 수 변동으로 중복·누락이 생길 수 있다(29-01 W2). 중복은 `mergeCommentPages`로 거르지만 누락은 막지 못한다(알려진 한계).
- 작성 직후 새 댓글을 보여주려면 재조회가 한 번 필요하다(위 계약 참고).
- `graphify update`·요구사항 노드 재연결은 공통 지침상 이 세션에서 하지 않았다(총괄 세션 몫).

## Self-Check: PASSED
- FOUND: lib/reader/comments.ts, app/works/[workId]/chapters/[chapterId]/comment-actions.ts, tests/reader/comments.test.ts
- FOUND commits: 6e2af29, bc4fd40, abb22f2 (삭제된 추적 파일 없음)
- STATE.md·ROADMAP.md·REQUIREMENTS.md·SSOT·graphify-out은 공통 지침대로 건드리지 않았다.

## 교차 검증 (2026-12-14, 오케스트레이터)
- 검증자: Codex `gpt-6-sol`(effort medium, 수정 금지; agy 폴백). 로그 `model: gpt-6-sol` 일치. **BLOCKER 0, WARNING 3.**
- W1 `commentCapabilities`가 미인증·댓글 정지·계정 정지에도 `canReply: true` → 29-04 실행 중 수정(별도 `fix(29-03)` 커밋 `21c08d1`). **반영됨:** `canReply`는 blocker가 없거나 `auth_required`(로그인 안내)일 때만 true. 좋아요·신고는 미인증·댓글 정지 가능, 계정 정지 불가(D-01/D-08/D-12) — 기존 동작이 이미 맞았음을 테스트로 고정(`tests/reader/comments.test.ts` 34 passed).
- W2 수정·삭제 후 revalidate가 호출자가 보낸 workId/chapterId를 쓴다 → DB가 작성자 본인 댓글만 허용하므로 영향은 본인이 다른 회차 ID를 섞어 보낸 경우의 캐시 지연뿐. 수용(INFO로 기록).
- W3 좋아요순 커서의 누락 가능성 → 29-01 W2와 같은 알려진 한계, 수용.
