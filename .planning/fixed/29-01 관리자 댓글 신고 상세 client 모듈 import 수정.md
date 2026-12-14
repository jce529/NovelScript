---
id: 29-01
title: 관리자 댓글 신고 상세가 client 모듈 값을 서버에서 호출해 렌더링 실패
fixed: 2026-12-14
files:
  - app/admin/comments/[reportId]/page.tsx
  - components/admin/comment-queue.tsx
  - components/admin/report-queue.tsx
  - lib/admin/display-labels.ts
  - tests/admin/server-client-boundary.test.ts
---

# 29-01: 관리자 댓글 신고 상세가 client 모듈 값을 서버에서 호출해 렌더링 실패

## 증상
Phase 29 브라우저 UAT에서 `/admin?tab=comments`의 신고 행을 열면 `/admin/comments/{reportId}`에 "목록을 불러오지 못했습니다. 다시 시도해 주세요." 오류 경계만 보였다. 관리자가 댓글 신고를 처리할 수 없었다(CMT-05).

## 원인
서버 컴포넌트 `app/admin/comments/[reportId]/page.tsx`가 `'use client'` 모듈에서 컴포넌트가 아닌 값을 가져왔다: `commentLocation`·`COMMENT_ROLE_LABELS`(comment-queue), `ACTION_TYPE_LABELS`(report-queue). 서버에서는 이 export가 client reference가 되어 호출하거나 읽을 수 없다. 단위 테스트는 모듈을 직접 렌더링해 client 경계를 거치지 않으므로 잡지 못했다.

## 수정
- 세 값을 `'use client'`가 없는 `lib/admin/display-labels.ts`로 옮겼다. 기존 client 모듈은 그 파일에서 다시 export한다.
- 서버 페이지는 `lib/admin/display-labels.ts`에서 직접 가져온다.
- `tests/admin/server-client-boundary.test.ts`: `app/` 아래 서버 파일이 client 모듈에서 컴포넌트(PascalCase)가 아닌 이름을 가져오면 실패하는 정적 검사.

## 검증
- 새 정적 검사가 수정 전 코드에서 정확히 3건을 잡고, 수정 후 통과
- 전체 unit 통과, tsc·eslint 0
- 브라우저(일회용 DB): 상세 렌더링, 숨김·댓글 정지·계정 정지 조치, 두 탭 stale 복구까지 통과. 사용자 "검증 끝"(2026-12-14)

## 커밋
- `2b9e205` fix(29-06): BUG-01 관리자 댓글 신고 상세의 client 모듈 값 import 분리
