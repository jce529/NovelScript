---
phase: 23
slug: reader-ranking-list
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-13
---

# Phase 23 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> 근거: `23-RESEARCH.md` §Validation Architecture. Per-Task 표는 PLAN 확정 후 task ID로 채운다.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.1.11 (`vitest.config.ts`의 `unit`/`db` 두 project, 파일 내용 기준 자동 분류) |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `node node_modules/vitest/vitest.mjs run tests/ranking tests/reader/navigation.test.ts tests/mcp/migration-oauth-boundary.test.ts` |
| **Full suite command** | `node node_modules/vitest/vitest.mjs run` + `npx tsc --noEmit` |
| **DB suite (게이트)** | `RANKING_DB_TEST=1` + 프로세스 환경변수 `SUPABASE_DB_URL`(일회용 DB 고정, `ymudwg` 포함 URL이면 throw) `node node_modules/vitest/vitest.mjs run tests/ranking/ranking-refresh.database.test.ts tests/mcp/read-boundary.database.test.ts` |
| **Estimated runtime** | unit quick ~30s, full unit ~3–4분, DB suite ~60s |

---

## Sampling Rate

- **After every task commit:** 해당 task의 테스트 파일 + (마이그레이션 변경 시) `tests/mcp/migration-oauth-boundary.test.ts`
- **After every plan wave:** `node node_modules/vitest/vitest.mjs run tests/ranking tests/reader tests/discovery tests/mcp/migration-oauth-boundary.test.ts` + `npx tsc --noEmit`
- **Before `/gsd:verify-work`:** 전체 unit green, 일회용 DB에 0062 적용 후 DB suite·read-boundary 통과, 브라우저 확인
- **Max feedback latency:** 60 seconds (quick)

---

## Per-Task Verification Map

| Req | Behavior | Test Type | Automated Command | File Exists | Status |
|-----|----------|-----------|-------------------|-------------|--------|
| RANK-03 | 0062 정적 계약: 번호·`cron.`/`create extension` 부재·`ranking_config()` 값·EXECUTE 회수·INVOKER·정책 문구 | static unit | `run tests/ranking/ranking-migration.test.ts` | ❌ W0 | ⬜ pending |
| RANK-03 | KST 기간 창(지난주 월~일·지난달·전체) 경계 | DB(게이트) | `run tests/ranking/ranking-refresh.database.test.ts` | ❌ W0 | ⬜ pending |
| RANK-02/03 | 무기간 `ranking_compute_metrics` = `work_reading_metrics` 패리티 | DB(게이트) | 동일 | ❌ W0 | ⬜ pending |
| RANK-02 | 소유자·미인증·삭제 프로필·5명 미만·연독률 null(U-01) 제외 | DB(게이트) + unit | 동일 / `run tests/ranking/ranking.test.ts` | ❌ W0 | ⬜ pending |
| RANK-02 | 점수식(로그 보정)·소수 독자 100% 비우세·타이브레이크 | unit | `run tests/ranking/ranking.test.ts` | ❌ W0 | ⬜ pending |
| RANK-03 | refresh 멱등·보관 정리·authenticated/anon 호출 거부 | DB(게이트) | `run tests/ranking/ranking-refresh.database.test.ts` | ❌ W0 | ⬜ pending |
| RANK-04 | 루키(10화/5만 자, 90일 경계)·완결 플래그 | DB(게이트) + unit | 동일 | ❌ W0 | ⬜ pending |
| RANK-02 | 읽기 변환: 필터·정렬·100위 상한·`hasMore`·순위=인덱스+1·빈 상태 판별 | unit | `run tests/ranking/ranking-list.test.ts` | ❌ W0 | ⬜ pending |
| RANK-01 | `/ranking` variant=reader·활성 탭 ranking·서브 행 4 href·`aria-current` | unit | `run tests/reader/navigation.test.ts tests/reader/reader-header.test.ts` | ✅ 갱신 | ⬜ pending |
| RANK-01/02 | `ListFilterBar` 확장(기간·`statusLocked`·`statusResetsSort=false`·21 회귀 없음) | unit | `run tests/reader/series-list-components.test.ts tests/ranking/ranking-page.test.ts` | ✅/❌ | ⬜ pending |
| RANK-04 | 빈 상태 4종·`hall` 셸·오류 카드 카피 | unit | `run tests/ranking/ranking-page.test.ts` | ❌ W0 | ⬜ pending |
| 경계 | 새 테이블 `oauth_browser_only`·definer 가드 | static unit | `run tests/mcp/migration-oauth-boundary.test.ts` | ✅ | ⬜ pending |
| 경계 | read-boundary 카탈로그(테이블 +2)·OAuth 베어러 0행 | DB(게이트) | `run tests/mcp/read-boundary.database.test.ts` | ✅ 갱신 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/ranking/ranking-migration.test.ts` — 0062 정적 계약
- [ ] `tests/ranking/ranking.test.ts` — 상수 사본 일치·점수 참조 구현·URL 정규화·기간 라벨
- [ ] `tests/ranking/ranking-list.test.ts` — 읽기 변환·상한·빈 상태 판별
- [ ] `tests/ranking/ranking-page.test.ts` — 컴포넌트·카피
- [ ] `tests/ranking/ranking-refresh.database.test.ts` — 실DB(게이트)
- [ ] 기존 갱신: `tests/reader/navigation.test.ts`, `tests/reader/reader-header.test.ts`, `tests/reader/series-list-components.test.ts`, `tests/mcp/read-boundary.database.test.ts`

프레임워크 설치 불필요(기존 vitest).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 데스크톱·모바일(3열) 레이아웃, 순위 숫자·배지 겹침·대비 | RANK-02 | 시각 확인 | 일회용 DB + 3100에서 `/ranking` 데스크톱·375px 확인 |
| 헤더 랭킹 탭·서브 행·홈 `더보기 ›` 이동 | RANK-01 | 실제 내비게이션 | 홈 → `더보기 ›` 3곳, 헤더 탭·서브 행 4개 클릭 |
| pg_cron 월요일 0시(KST) 스케줄 | RANK-03 | 공유 DB 사용자 작업 | `23-USER-SETUP.md` 절차, `cron.job`·`cron.job_run_details` 확인 |
| 키보드·스크린리더(순위 `{n}위` 낭독, 비활성 연재 셀렉트) | RANK-01/02 | 보조기기 | 탭 이동·접근성 트리 확인 |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
