---
phase: 30-author-dashboard
plan: 03
subsystem: studio-dashboard
tags: [dashboard, pure-functions, charts, tdd]
requires: [26-03 reading-metrics DTOs]
provides: [lib/studio/dashboard-derive.ts]
affects: [30-04, 30-05, 30-06]
requirements: [HUB-01, HUB-02]
key-files:
  created:
    - lib/studio/dashboard-derive.ts
    - tests/studio/dashboard-derive.test.ts
metrics:
  completed: 2026-12-15
  tests: 25
---

# Phase 30 Plan 03: 대시보드 파생 순수 함수 Summary

작품 카드 칩·표본 문구·소유자 KPI·두 그래프(회차별 완독률 / 회차 내 이탈 구간)의 수학을 렌더링 없는 순수 함수로 고정했다. 테스트 25개 통과, tsc 오류 없음.

## Exported API (`lib/studio/dashboard-derive.ts`)

입력 회차 타입(30-04 로더가 비공개·삭제·블라인드 포함 전체 회차로 채운다):
`DashboardChapter = { id; orderIndex; published; deleted; adminBlinded; priceTier?: string|number|null; viewCount }`

- `isLiveChapter(c)`, `sortChapters(chapters)`(order_index,id), `listLiveChapters(chapters): LiveChapter[]`(공개 회차에 1부터 `number`)
- `deriveSerialChip(chapters, serialStatus): Chip` — 임시저장/연재중/완결
- `derivePriceChip(chapters): Chip & { firstPaidNumber }` — 무료/`유료 N화~`/미정
- `deriveCardRates(summary: WorkReadingMetrics|null): { completionRate, retentionRate, completionPercent, retentionPercent }` — 표본 부족/null이면 null(UI는 `—`)
- `deriveSampleNote(readerCount): { label, low } | null` — `독자 N명 기준 · 표본 적음` / `독자 N명 기준`
- `deriveOwnerKpis({ chapters, chapterMetrics: WorkChapterMetric[], summary? }): OwnerKpis` — `{ readerCount, completionRate, retentionRate, completionPercent, retentionPercent, totalViews, sample }`
- `deriveCompletionChart(chapters, chapterMetrics): CompletionChart` — `points`(number, value, valuePercent, reached, completed, x, y), `segments`(null로 끊긴 연속 인덱스 구간), `markerIndex`, `dropRounded`, `insight`({chip, note}), `nullCount`, `highest`, `lowest`, `empty`
- `deriveDropoffChart(dropoff: ChapterDropoff, chapterNumber): DropoffChart` — 21점 `points`(k, positionPercent, remaining, remainingRounded, x, y), `drops`, `markerIndex`(k+1), `markerBucket`, `markerPositionPercent`, `dropRounded`, `insight`, `tableRows`(sr-only 표), `empty`(reached=0)

좌표는 0~100 단위(SVG viewBox 비율), 반올림은 `*Percent`/`*Rounded`/문구에만 적용한다.

## 정의 요약
- 공개 회차 = published && !deleted && !adminBlinded. 표시 번호 `N화` = 공개 회차 정렬(order_index,id) 기준 1부터.
- 연독률 = 유효 인접쌍(전체 회차 정렬상 바로 다음 회차도 live) `sum(nextOpened)/sum(completed)`. 건너뛰기 없음, 분모 0이면 null.
- 완독률 = 공개 회차 `sum(completed)/sum(reached)`. 독자 수 = `summary.reachedReaders`, 없으면 공개 회차 reached 최댓값(합산 아님).
- 인사이트 임계: 반올림 하락 1%p 미만이면 마커 없음 + `뚜렷한 하락이 없어요`(회차별, 비교 가능한 점 쌍이 2개 이상일 때) / `뚜렷한 이탈 구간이 없어요`(이탈). 동률은 앞쪽.
- 이탈 곡선은 UI-SPEC A3대로 21점.

## Deviations from Plan
None - 계획대로 실행. (TDD를 RED/GREEN 분리 커밋 없이 단일 feat 커밋으로 묶음.)

## Known Stubs
None.

## Self-Check: PASSED
