---
phase: 03-reader-core-reading-loop-no-payment
plan: "20"
type: requirement-reconcile
written: 2026-12-22
global_sync: done (2026-12-22 총괄 반영)
owner: 10-09(요구사항) / 후속 통합 sync(로드맵) — 2026-12-22 현재 공통 문서는 총괄 세션이 단일 소유
blocked_on: none
---

# Phase 3 요구사항·로드맵 문구 인계안

global_sync: pending → 2026-12-22 총괄이 REQUIREMENTS·ROADMAP·SSOT에 반영했다.

이 문서는 공통 문서(`.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`)를 **읽기만 해서** 만든 개정안이다. 03-20 실행에서는 공통 문서를 고치지 않았다. 반영은 공통 문서 소유자가 한다. 원래 소유자는 10-09였고, 지금은 총괄 traceability-sync가 맡는다.

## 1. READ-09 — Superseded/Removed

- **근거:**
  - 2026-10-12 Reopen 결정: "READ-09는 대체/삭제 처리"(03-CONTEXT "Reopen 논의 결정")
  - 03-10에서 홈 배너를 제거했다.
  - 03-REOPEN-UAT #1에서 홈에 배너 요소가 없음을 확인했다.
- **ID 이력은 유지한다.** 제거된 기능을 "신규 구현 완료"로 기록하지 않는다. 새 요구사항 ID나 phase는 만들지 않는다.

| 위치 | 현행 문구 | 대체 문구 |
|---|---|---|
| REQUIREMENTS v1 목록(53행 부근) | `- [x] **READ-09**: Home/discovery screen displays a promotional banner slot above the "최근 읽은 작품" section — a static content slot (no scheduling/targeting system implied).` | `- [x] ~~**READ-09**~~: **Superseded/Removed** — 2026-10-12 결정으로 홍보 배너를 제거했다. 홈 구조는 READ-01 보완(03-10 홈 4구역)으로 대체한다. ID는 이력용으로 유지한다.` |
| REQUIREMENTS traceability(368행 부근) | `\| READ-09 \| Phase 3 \| Complete \|` | `\| READ-09 \| Phase 3 \| Superseded/Removed (2026-10-12, 03-10 배너 제거) \|` |

## 2. READ-03 / READ-04 — 국소 개정

| ID | 현행 문구 | 대체 문구 |
|---|---|---|
| READ-03 | Reader can adjust font size and toggle a dark/alternate theme in the viewer | Reader can adjust 5 viewer settings (글꼴·모드 라이트/다크/시스템·크기·여백·줄간격) in the viewer; settings persist in a 1-year cookie (`ns_viewer`) |
| READ-04 | Reader's last-read chapter is remembered and resumed on return (이어보기) | Reader's last-read chapter **and in-chapter scroll position** are remembered and resumed on return (이어보기). Per-chapter scroll/active-time state is the completion source (0024·0025, server-judged `complete_chapter`) |

- traceability 상태 제안:
  - READ-01~04는 `Code complete (03-19 터치 기기 pending)`
  - 사용자가 03-19 승인과 터치 기기의 Phase 20 이관을 정하면 `Complete`로 올린다.

## 3. ROADMAP Phase 3

| 위치 | 현행 | 대체 |
|---|---|---|
| Success Criteria 8 | `Home/discovery screen shows a static promotional banner slot above "최근 읽은 작품"` | `Home/discovery shows the blueprint 4 sections (이어 읽기·주간 랭킹·루키 쿼터존·명예의 전당) with no promotional banner (READ-09 superseded 2026-10-12)` |
| Plans 목록 | 03-19·03-20 `[ ]` | 03-20 `[x]` (SUMMARY 작성됨). 03-19는 사용자 승인 뒤 `[x]` |
| Progress 표 | `18/20` | 03-20 반영 시 `19/20`. 03-19 승인 시 `20/20` |

- **Phase 18 선행 계약:** 상세 화면 세계관 탭 셸은 03-08이 만든 lore-shell이다. 18-11이 이 셸을 독자용 세계수로 채웠다. 가지가 없으면 "준비 중"으로 보인다(18 BUG-03, 2026-12-22 사용자 결정 A).
- 정밀 지표(완독률·연독률) 산출, 새 phase, 새 요구사항 ID는 추가하지 않는다.

## 검증 상태

- Phase 3 검증은 `03-VERIFICATION.md`의 Reopen 재판정 절에서 human_needed다.
- Phase 3 검증이 passed가 되어도, 공통 문서 반영이 끝나기 전까지 글로벌 동기화가 끝났다고 보지 않는다(global_sync: pending).
