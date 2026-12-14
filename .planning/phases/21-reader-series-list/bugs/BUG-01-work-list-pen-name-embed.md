---
id: BUG-01
title: 연재 목록 작가 필명 임베드가 PGRST201로 실패하고, 관계를 지정해도 남의 필명은 RLS로 비어 있음
status: open
severity: high
found: 2026-12-14
found_during: Phase 23 교차 검토(ranking-list가 같은 임베드를 쓰다 실패) 후 일회용 DB 재현
origin_phase: 21 (380d863 feat(21-01) lib/discovery/work-list)
files:
  - lib/discovery/work-list.ts
  - tests/discovery/work-list.test.ts
  - supabase/migrations/0062_reader_ranking.sql (재사용할 RPC, 수정 없음)
---

# BUG-01: 연재 목록 작가 필명 임베드 실패 / 남의 필명 미표시

## 증상

- `/series`(연재 목록)가 작품을 하나도 보여 주지 못하고 오류 상태(`WorkGrid error`)가 된다.
- 임베드가 통과하더라도 비로그인 독자나 다른 사용자에게는 작가 필명이 모두 "작가"로 나온다.

## 재현

일회용 DB(anzafn), anon 키, `supabase.from('works').select('id, title, profiles(pen_name)')`:

- 결과: `PGRST201 Could not embed because more than one relationship was found for 'works' and 'profiles'`
- 후보 관계 5개: `works_owner_id_fkey`, 그리고 `reading_progress`·`work_bookmarks`·`work_likes`·`work_subscriptions`를 거치는 다대다 관계(모두 0003부터 있음 → 공유 DB도 같은 구조일 것으로 보지만, 규칙상 공유 DB에서는 확인하지 않음).
- FK를 지정한 `profiles!works_owner_id_fkey(pen_name)`도 시도함: 오류는 사라지지만 `profiles`가 전부 `null`.

## 기대 / 실제

- 기대: 공개 작품 목록이 나오고, 각 카드에 작가의 공개 필명이 보인다(빈 필명·탈퇴 작가는 "작가").
- 실제: 목록 전체가 오류. 관계를 지정해도 필명은 본인 작품에서만 보인다.

## 원인

1. `listWorkSeries`(lib/discovery/work-list.ts:551)의 select가 관계 이름 없이 `profiles(pen_name)`를 임베드한다. works↔profiles 경로가 5개라 PostgREST가 하나를 고를 수 없다 → `error` → `throw`(:565).
2. `profiles` RLS는 `profiles_select_own`(0001, `auth.uid() = id`)뿐이라, 임베드로는 남의 프로필 행을 읽을 수 없다. 단위 테스트는 가짜 클라이언트라 둘 다 잡지 못했다.

## 수정 방향 (2026-12-14 사용자 확정: Phase 23 RPC 재사용)

- select에서 `profiles(pen_name)`을 빼고 `owner_id`를 받는다.
- 모은 작품의 고유 `owner_id`를 100개씩 나눠 `supabase.rpc('ranking_public_pen_names', { p_owner_ids })`를 호출해 `Map<owner_id, pen_name>`을 만든다. 이 RPC는 0062에 있고 공개 작품이 있는 작가·탈퇴 제외·빈 필명 제외·OAuth 호출 차단·입력 100개 상한이다.
- RPC 오류는 목록 오류로 던진다(기존 오류 상태 유지). 맵에 없는 작가는 지금처럼 "작가".
- `RawWorkListRow.profiles`·`resolveAuthorPenName`을 owner_id 기반으로 정리하고 주석(:533)도 고친다.
- **의존성**: 이 수정은 Phase 23 브랜치(0062)가 병합된 뒤에만 동작한다. 그래서 Phase 23 브랜치(`claude/phase23-ranking-1f91b2`)에서 고치고, 병합 순서는 총괄에 알린다.
- 범위 밖: 다른 곳(`lib/search`는 0058 RPC로 필명을 받아 해당 없음, `app/studio`·`lib/works/actions`·`lib/mcp/tools/works`는 본인 작품 조회)은 수정하지 않는다.

## 검증

- `tests/discovery/work-list.test.ts`: 가짜 클라이언트에 `rpc()`를 넣고, select 문자열에 `profiles(`가 없고 `owner_id`가 있는지, 100개 초과 작가가 청크로 나뉘는지, RPC 오류 시 throw, 누락 작가 "작가" 대체를 확인.
- 일회용 DB에서 anon으로 `listWorkSeries` 호출 → 오류 없이 목록, 다른 작가 필명 표시.
- `/series` 브라우저 확인(일회용 DB 서버).

## 적용한 수정 (2026-12-14, bug-execute)

- `lib/discovery/work-list.ts`
  - select의 `profiles(pen_name)`를 `owner_id`로 바꿨다.
  - `WORK_AUTHOR_NAME_BATCH_SIZE = 100`을 추가했다.
  - 고유 작가 ID를 100개씩 `ranking_public_pen_names`로 조회해 `profiles: { pen_name }` 모양으로 채운 뒤 기존 `buildWorkSeriesResult`에 넘긴다. 순수 함수와 기존 테스트는 바꾸지 않았다.
  - RPC 오류는 throw하고, 맵에 없는 작가는 "작가"로 둔다. 상단 주석도 고쳤다.
- `tests/discovery/work-list-query.test.ts` (신규, 4개)
  - select에 `owner_id`가 있고 `profiles(`가 없다.
  - RPC 이름과 고유 ID, 필명 매핑, 누락 작가의 "작가" 대체를 확인한다.
  - 105명이면 100+5로 나눠 호출한다.
  - RPC 오류 시 throw한다.
  - 작품이 없으면 RPC를 호출하지 않는다.
- 결과
  - `tests/discovery`: 39 통과. DB 파일 2개(feed, public-read-rls)는 env 없이 수집 실패하며, 이는 이번 수정 전에도 같은 기존 동작이다.
  - `tsc --noEmit`: 0 오류.
  - 일회용 DB(anzafn)에서 anon으로 `listWorkSeries` 실호출: 오류 없이 total 41, 첫 페이지 24개 모두 공개 필명이 채워졌다.
- 남은 것
  - `/series` 브라우저 화면은 따로 열어 보지 않았다(화면 코드 변경 없음, 데이터 경로만 수정).
  - 이 수정은 0062가 있는 DB에서만 동작한다. 공유 DB에는 0062 적용 뒤 배포해야 한다.
