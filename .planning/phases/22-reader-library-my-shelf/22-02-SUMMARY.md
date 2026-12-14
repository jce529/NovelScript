---
phase: 22-reader-library-my-shelf
plan: "02"
subsystem: reader-library
tags: [reading-progress, library, hidden]
requirements: [LIB-02]
requires: [22-01]
provides:
  - listLibraryReading(supabase,{userId,page}) -> LibraryReadingPage
  - setLibraryReadingHidden(supabase,{workId,hidden}) -> boolean
  - listRecentlyRead hidden_at filter; upsertReadingProgress hidden_at null
key-files:
  created:
    - lib/reader/library-reading.ts
    - tests/reader/library-reading.test.ts
  modified:
    - lib/reader/progress.ts
    - tests/reader/reading-progress.test.ts
decisions:
  - "진도 = 마지막 읽은 회차 order_index+1 / 공개 회차 수(0~100 클램프). 블라인드·미발행·삭제 회차는 총 수에서만 빠지고 순번은 재번호화하지 않는다."
  - "마지막 회차가 공개 회차 집합에 없으면 unavailable=true, totalChapters·progressPercent·readHref는 null, 회차 번호는 유지."
  - "정렬 updated_at DESC, work_id ASC; hidden_at IS NULL·공개 작품 필터는 limit(page*24) 전에 적용, total은 count exact."
metrics:
  completed: 2026-12-13
  tasks: 2
  commits: 2
---

# Phase 22 Plan 02: 이어 읽기 데이터·숨김 복귀 Summary

내서재 이어 읽기 DTO와 24개 누적 페이지 조회, 숨김 RPC 래퍼를 추가했고, 홈 최근 읽기(`listRecentlyRead`)도 같은 숨김 기준을 쓰게 했다. 다시 읽기는 upsert의 `hidden_at: null`과 0061 트리거가 함께 보장한다.

## Commits

- 56cef63 feat(22-02): 이어 읽기 조회·진도 계산·숨김 함수
- c48de65 feat(22-02): 최근 읽기 hidden_at 제외와 다시 읽기 시 숨김 해제

## 검증

- `tests/reader/library-reading.test.ts`: 11/11 통과(동률 정렬, 진도, 완독, 블라인드·미발행 총 수 제외, 볼 수 없음, 숨김·블라인드·삭제 작품 제외, page=3 → 72행, 잘못된 page, RPC 래퍼).
- `tests/reader/reading-progress.test.ts`(일회용 DB, `--env-file`): 12/12 통과. 신규: 숨김 후 홈 limit 전 제외, 상세 이어보기 유지, 다시 읽기 복귀, 쿼리 호출 형태·upsert payload.

## Deviations from Plan

None - plan executed as written. (UI 연결·액션은 후속 plan 범위라 `setLibraryReadingHidden`만 제공.)

## Open Issues

- 마지막 회차 접근 판정은 공개(is_published, 비블라인드, 비삭제) 기준이다. 유료 잠금 여부는 "볼 수 없음"과 무관하다고 보았다(UI-SPEC 기준 블라인드·비공개만).

## Self-Check: PASSED

## 리뷰 수정

- `setLibraryReadingHidden`: `checkWriteAccess` 사전 점검과 `write_access_denied` DB 오류 분기를 추가했다. 시그니처는 `(supabase, { workId, userId, hidden }) => Promise<{ updated?: boolean; denied?: ToggleDenial; error?: string }>`이며 DB 원문 메시지는 노출하지 않는다. 호출부는 아직 없다.
- `LibraryReadingItem.chapterNumber`를 `number | null`로 변경했다. RLS로 순번을 알 수 없으면 null이고 `unavailable=true`다(기존에는 1화로 표시됨). 후속 UI(22-05)는 null이면 회차 번호를 표시하지 않아야 한다.
- 테스트: 순번 null, 정지 계정 denied, DB 예외 변환, 일반 오류 케이스 추가.
