---
id: BUG-01
title: 관리자 댓글 신고 상세가 client 모듈 값을 서버에서 호출해 렌더링 실패
status: fixed
severity: high
found: 2026-12-14
found_during: Phase 29 브라우저 UAT(일회용 DB, webpack dev, 관리자 계정)
origin_phase: 29 (526c7a5 feat(29-06))
files:
  - app/admin/comments/[reportId]/page.tsx
  - components/admin/comment-queue.tsx
  - components/admin/report-queue.tsx
---

# BUG-01: 관리자 댓글 신고 상세가 client 모듈 값을 서버에서 호출해 렌더링 실패

## 증상
`/admin?tab=comments`에서 신고 행을 눌러 `/admin/comments/{reportId}`로 가면 "목록을 불러오지 못했습니다. 다시 시도해 주세요." 오류 경계만 보인다. 댓글 신고 상세·조치(CMT-05)를 브라우저에서 전혀 쓸 수 없다.

## 재현
1. 관리자 계정으로 로그인한다.
2. `/admin?tab=comments`에서 아무 신고나 연다.
3. 서버 로그: `Error: Attempted to call commentLocation() from the server but commentLocation is on the client.` (page.tsx:34)

## 기대 / 실제
- 기대: 신고 상세(댓글 본문, 신고 사유 집계, 작성자 이력, 조치 폼)가 렌더링된다.
- 실제: 서버 컴포넌트 렌더링이 예외로 중단된다.

## 원인
서버 컴포넌트 `app/admin/comments/[reportId]/page.tsx`가 `'use client'` 모듈에서 컴포넌트가 아닌 값을 가져온다.
- `commentLocation`(함수), `COMMENT_ROLE_LABELS`(상수): `components/admin/comment-queue.tsx`
- `ACTION_TYPE_LABELS`(상수): `components/admin/report-queue.tsx`

서버 쪽에서 이런 export는 client reference가 되므로 호출하거나 속성을 읽을 수 없다. 단위 테스트는 `renderToStaticMarkup`으로 모듈을 직접 import해 client 경계가 없어서 잡지 못했다.

## 수정 방향
- 순수 값·함수를 `'use client'`가 없는 `lib/admin/display-labels.ts`로 옮긴다. 기존 client 모듈은 그 파일에서 다시 export해 다른 import 경로는 그대로 둔다.
- 서버 페이지는 `lib/admin/display-labels.ts`에서 직접 가져온다.
- 회귀 테스트: `app/` 아래 서버 파일(`'use client'` 없음)이 `'use client'` 모듈에서 PascalCase 컴포넌트가 아닌 이름을 가져오면 실패하는 정적 검사를 추가한다.

## 검증
- 새 정적 검사 테스트, admin unit, tsc, eslint
- 브라우저에서 `/admin/comments/{reportId}`가 렌더링되고 조치까지 진행되는지 확인
