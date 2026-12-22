# Roadmap: NovelScript

## Overview

NovelScript ships as one Next.js app with two loops that must both work: writers drafting with mention-injected AI assistance, and readers discovering/consuming what gets published — bound together by a real-money token wallet. The build order follows the strongest cross-cutting signal from research: the wallet/ledger must be built and concurrency-proven with fake credits before any real AI spend or real payment code touches it, so a payment bug can never block AI validation and vice versa. Concretely: prove auth + the ledger first (Phase 1), build the writer's non-AI loop and the reader's non-payment loop independently on top of it (Phases 2-3), wire AI generation against the still-fake wallet with cost guardrails built in from day one (Phase 4), swap in real Toss Payments behind the same wallet interface (Phase 5), let the paid-chapter-unlock feature use both proven pieces together (Phase 6), and close the trust/safety loop last with the admin moderation surface (Phase 7). PG paperwork (사업자등록, Toss merchant application) should start in parallel from Phase 1's kickoff — it runs on an external ~2+ week clock independent of the engineering sequence below.

### v1.1 Overview (멀티 프로바이더 AI · BYOK · 구독형 AI MCP)

v1.1은 새 제품이 아니라 기존 `lib/ai/` 모듈의 증축 마일스톤이다 — 새 배포 단위도, 새 서비스도 없다. 마일스톤은 방향이 반대인 2단 구조와 마무리 품질 페이즈를 가진다: 1단계(Phase 8~11)는 "NovelScript가 LLM을 호출한다"(멀티 프로바이더 어댑터 + BYOK), 2단계(Phase 12~14)는 "LLM이 NovelScript를 호출한다"(원격 MCP 서버), 마지막 Phase 15는 기존 AI 문서 제안 흐름을 Jev 선계획·템플릿 기반 생성·명시적 저장 위치 선택으로 재설계한다. 앞의 두 단계는 공유 코드가 사실상 없으므로 하나의 '인증 페이즈'로 묶지 않는다. 빌드 순서는 리서치 4건이 독립적으로 도출한 동일한 결론을 따른다 — 벤더를 늘리기 전에 어댑터 추상화를 Gemini로 회귀 증명하고(Phase 8), 같은 페이즈에서 현존하는 멱등 차감 버그를 먼저 고친 뒤(재시도 로직이 이중 차감을 만들지 않도록), 플랫폼 키로 새 벤더를 증명하고(Phase 9), BYOK 키 보관·검증과 그 검증이 생산하는 모델 피커를 함께 올리고(Phase 10), BYOK 호출 경로를 엮은 뒤(Phase 11), 하드 경계를 넘어 MCP OAuth → 읽기 도구 → 쓰기 도구+리뷰 큐 순으로 간 다음(Phase 12~14), BUG-01에서 드러난 문서 생성·분류·저장 경계 전체를 Phase 15에서 고친다. 외부 리드타임(OpenAI Organization Verification, Anthropic 빌링 tier)은 v1.0 Phase 5의 PG 심사와 같은 모양의 외부 큐이므로 Phase 8 킥오프와 **병행** 착수한다.

**v1.0 잔여 트랙:** Phase 5(Toss 결제) / Phase 6(작가 90:10 정산) / Phase 7(운영자 도구)은 v1.0 트랙에 그대로 남으며 v1.1 범위가 아니다.

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation & Wallet Infrastructure** - Auth works, and the token wallet/ledger is proven safe with fake credits before anything real touches it (completed 2026-08-29)
- [x] **Phase 2: Studio Core (Writer Loop, No AI)** - Writers build a knowledge base and draft/publish chapters without AI involved (completed 2026-08-29) — 재개(청사진 갭, 2026-10-12: 기본 템플릿 정책·우클릭·패널 접기) 보완 완료 2026-10-19
- [x] **Phase 3: Reader Core (Reading Loop, No Payment)** - Readers discover and read published chapters end-to-end, all free at this stage (completed 2026-08-30; 재개 보완 완료 2026-12-22, 실제 터치 기기 확인은 Phase 20)
- [x] **Phase 4: AI Gateway (Mention-Based Generation)** - Writers generate AI-assisted prose from mentioned KB docs, with cost guardrails from the start (completed 2026-08-30 — live GEMINI_API_KEY round-trip deferred, see 04-VERIFICATION.md) — **재개(청사진 갭, 2026-10-12): EDIT-03 자유형 지시 입력 없음(문서와 코드 불일치)·⚙ 모달**, 보완 completed 2026-12-22
- [x] **Phase 04.1: 사용자 정의 폴더 기능 (KB 커스텀 폴더 + 회차 폴더 트리)** (INSERTED) - Custom folder creation anywhere in the KB tree, 회차 as a fixed tree folder, account-shared folder space mentionable from any work (completed 2026-08-31)
- [x] **Phase 5: Real Payment Integration** (8/8 plans) (completed 2026-12-13) - Users convert real money into tokens via a verified, non-spoofable Toss Payments flow
- [ ] **Phase 6: Paid Chapter Unlock** - Users spend real tokens to unlock paid chapters (completed 2026-10-01; shipped outside GSD, live-DB/E2E verification pending — see Phase 6 detail) — **재개(청사진 갭, 2026-10-12): 대여·정주행·소장함** (정산 화면은 2026-12-15 Phase 31로 이관, Phase 6에는 정산 DB 동시성·E2E 검증만 남음)
- [x] **Phase 7: Admin Moderation Surface** - Admins review reports and take corrective action, closing the loop opened by reader reports (completed 2026-09-17, 재개 보완 completed 2026-12-22) — **재개(청사진 갭, 2026-10-12): 관리자 탭 4개·제재 이력·프리셋**

**v1.1 (멀티 프로바이더 AI · BYOK · 구독형 AI MCP) — 1단계: NovelScript가 LLM을 호출한다**

- [x] **Phase 8: 프로바이더 어댑터 기반 · 멱등 차감 수정** - Gemini가 공통 어댑터로 이관된 뒤에도 동작이 그대로이고, 같은 AI 호출을 재시도해도 토큰이 두 번 빠지지 않는다
- [x] **Phase 9: OpenAI · Anthropic 어댑터 + 제공자별 단가** - 작가가 플랫폼 키로 OpenAI·Anthropic 모델을 골라 집필하고, 그 모델의 실제 단가가 반영된 비용 추정을 본다
- [x] **Phase 10: BYOK 키 등록 · 검증 · 관리 + 모델 피커 배지** - 작가가 자기 API 키를 안전하게 맡기고, 피커에서 실제 호출 가능한 모델과 누가 비용을 내는지를 본다 — **재개(청사진 갭, 2026-10-12): PROV-05·failed 키 전체 은닉 결함**, 보완 completed 2026-12-22
- [x] **Phase 11: BYOK 호출 경로 · 사용 기록 · 실패 UX** (13/13 plans) - 지갑 잔액이 0인 작가도 자기 키로 생성하고, 실패는 원인별로 구분돼 보이며, 이번 달 내 키 사용량을 확인한다 (completed 2026-12-22)

**v1.1 — 하드 경계 — 2단계: LLM이 NovelScript를 호출한다**

- [x] **Phase 12: MCP OAuth 기반 · 연결/해제** (completed 2026-12-13) - 작가가 Claude에 NovelScript를 커넥터로 연결하고, 해제하면 그 즉시 접근이 실제로 끊긴다
- [x] **Phase 13: MCP 읽기 도구 + 집필 컨텍스트 번들** - 연결된 AI가 작가 본인의 작품·회차·설정집을 읽고, 앱과 동일한 구성의 집필 컨텍스트를 한 번에 받는다 (2026-11-03 master 병합, 일회용 DB 실제 Claude 인수 통과)
- [ ] **Phase 14: MCP 쓰기 도구 + 스튜디오 리뷰 큐** - 외부 AI가 '제안된 초안·설정 변경안'만 되돌리고, 작가가 스튜디오에서 출처와 함께 수락/거절한다

**v1.1 — 마무리 품질 페이즈**

- [x] **Phase 15: Jev 선계획 기반 AI 문서 생성 · 저장 위치 선택** - AI가 문서를 만들기 전에 작업·카테고리·폴더·템플릿을 계획하고, 작가가 결과와 저장 위치를 확인한 뒤 안전하게 저장한다 (code complete 2026-09-27 — activation blocked on data-policy review / real-vendor eval / shadow samples; browser UAT pending)
- [ ] **Phase 16: 스튜디오 작업 흐름 확장 (BYOK 요약 · 설정 문서 AI · 파일 업로드 · 모바일)** - 작가가 계정 설정에서 BYOK 현황을 보고, 설정 문서에서도 AI와 대화하며, 로컬 작업물을 업로드해 Jev가 제안한 배치를 트리에서 수정·승인해 저장하고, 모바일 세로 화면에서도 스튜디오를 쓴다 (completed 2026-10-02; shipped outside GSD, live Jev/browser/mobile verification pending — see Phase 16 detail) — **재개(청사진 갭, 2026-10-12): 검증 gaps_found·모바일 탭/설정 허브 결정 충돌**
- [ ] **Phase 18: 세계수 (셀프 가지 · 연표 · 세계수 보기)** - 작가가 자기 세계관을 가지 쳐 If·확장 가지 작품을 연재하고, 연표로 작품을 배치하며, 독자가 작품 상세 세계관 탭에서 세계수를 본다
- [x] **Phase 19: 작가용 작품 홈 디자인 (`/studio/[workId]`)** - 제목·시놉시스·밑줄 링크 3개뿐인 작가용 작품 홈을 디자인한다 (UI phase — UI-SPEC → 예시 목업 Artifact까지)

**v1.1 확장 — 공개 출시 범위 (2026-11-13 배정, 최소 플랫폼형 + 작가 허브)**

- [ ] **Phase 20: 최종 모바일 실기기 확인** (plan 없음, Phase 3·16·17·18 실기기 항목 이관)
- [x] **Phase 21: 독자용 연재 목록 (무료·유료 연재, 서브 행 필터)**
- [x] **Phase 22: 독자용 내서재 (이어 읽기 · 선호작 · 알림 구독 · 소장함)**
- [x] **Phase 23: 독자용 랭킹 목록 (주간 랭킹 · 루키 쿼터존 · 명예의 전당 · 완결작)**
- [ ] **Phase 24: 이메일 가입 · 비밀번호 로그인** (GSD plan 없이 구현, 커스텀 SMTP 필요)
- [x] **Phase 25: 본인 확인 수단 연결 (소셜 연결, 번호 인증 미룸)**
- [x] **Phase 26: 독자 읽기 진도 · 완독 데이터 (스크롤 진도 · 완독 판정 · 완독률 · 연독률)**
- [x] **Phase 27: 독자 검색 (작품 · 태그 · 작가, 최근·추천 검색어)**
- [x] **Phase 28: 작가 페이지 · 작가 알림 구독**
- [x] **Phase 29: 댓글 · 댓글 신고 처리**
- [x] **Phase 30: 작가 대시보드 (작품 카드 · 완독률 · 이탈 구간)**
- [x] **Phase 31: 작가 경제 관리 · 정산 화면**
- [x] **Phase 32: 통합 설정 허브 (계정 · AI · 작품)**

**v1.2 후보 — 공개 출시 이후 (2026-11-13 배정)**

- [ ] **Phase 33: 소장 · 대여 · 정주행 (Phase 6 확장)**
- [ ] **Phase 34: 구독 플랜 · 결제 내역 · 영수증 · 환불**
- [ ] **Phase 35: 관리자 확장 (제재 이력 · 조기 해제 · 정산 보류)**
- [ ] **Phase 36: Lore 위키 · 세계관 공개 설정 · AI 시각화 에셋**
- [ ] **Phase 37: 에셋 스토어 · 판매자 대시보드**
- [ ] **Phase 38: 설정 동기화 큐 (문서 링크 그래프 · 회차 저장 시 변경 감지 · 연결 문서 수정 제안 인박스)**

## Phase Details

### Phase 1: Foundation & Wallet Infrastructure

**Goal**: Users can create and access an account, and the token wallet's ledger logic is proven correct under concurrent load using fake/stubbed credits — before any AI spend or real payment code exists.
**Depends on**: Nothing (first phase)
**Requirements**: AUTH-01, AUTH-02, AUTH-03
**Success Criteria** (what must be TRUE):

  1. User can sign up/log in via Kakao or Google social login
  2. A single account serves both reader and writer roles — a "글쓰기 시작하기" entry point upgrades the same account, with no separate signup flow
  3. User's session persists across visits and browser refresh

**Plans**: 5 plans (Wave 0: env/service setup; Wave 1: wallet+profile schema, auth session infra; Wave 2: OAuth login flow, writer upgrade + account settings)

Plans:

- [x] 01-01-PLAN.md — Create Supabase project, register Google/Kakao OAuth apps, install deps + Vitest
- [x] 01-02-PLAN.md — Wallet/profile schema + apply_wallet_delta function, concurrency-proof test
- [x] 01-03-PLAN.md — Supabase client wrappers + proxy.ts session refresh
- [x] 01-04-PLAN.md — Login page, OAuth callback, D-02 email-completion fallback
- [x] 01-05-PLAN.md — Writer upgrade flow + account settings/deletion

### Phase 2: Studio Core (Writer Loop, No AI)

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: 기본 템플릿 정책·우클릭·패널 접기. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 2 절.
>
> **보완 완료 (2026-10-19)** — 02-07~13 완료. 1회용 Supabase 프로젝트에서 실DB 게이트(14 files / 66 tests)와 브라우저 게이트를 통과했고(사용자 지시로 승인), 게이트 중 발견된 레이아웃 버그 2건은 `fixed/02-02`·`fixed/02-03`으로 수정됐다. 실제 touch 기기·실제 AI 응답은 에이전트가 독립 검증하지 못한 잔여 항목이다(`02-VERIFICATION.md`).

**Goal**: Writers can build a knowledge base and draft/publish chapters, independent of AI assistance.
**Depends on**: Phase 1
**Requirements**: KB-01, KB-02, CONT-01, CONT-02, CONT-03
**Success Criteria** (what must be TRUE):

  1. Writer can create, edit, and delete KB documents across all 5 templates (인물/장소/사건/세력/아이템)
  2. Writer can view their KB documents in an IDE-style folder/file tree, organized by template type, scoped per work
  3. Writer can create and save a chapter draft with a title and order
  4. Writer can publish a chapter, marking it free or paid with a price
  5. Writer can edit or unpublish a chapter after publishing

**Plans**: 6 plans (Wave 0: dependencies + schema + template-substitution library; Wave 1: work CRUD, KB tree/node business logic, chapter business logic — all parallel; Wave 2: KB tree UI, chapter UI — parallel)

Plans:

- [x] 02-01-PLAN.md — @dnd-kit + shadcn components + indigo accent; works/kb_nodes/chapters schema migration; template-substitution library
- [x] 02-02-PLAN.md — Work CRUD business logic + 작품 목록/새 작품 만들기 UI + /studio writer-role gate
- [x] 02-03-PLAN.md — KB tree query + node CRUD business logic (template resolution, locked-folder + ownership guards)
- [x] 02-04-PLAN.md — Chapter business logic (draft/publish/unpublish/reorder + ownership guards)
- [x] 02-05-PLAN.md — KB tree UI + document editor + create/rename/delete dialogs
- [x] 02-06-PLAN.md — Chapter list (drag-reorder) + chapter editor/publish UI
- [x] 02-07-PLAN.md — (보완) 수정된 기본 템플릿 보존 이관(0022)과 DB 잠금·이름 유일성(0023); 실DB 적용·integration은 02-13
- [x] 02-08-PLAN.md — (보완) 템플릿 사본·불변성·중복 이름 서버 계약
- [x] 02-09-PLAN.md — (보완) 템플릿 열기·사본 이름 입력·새 문서 연결 계약
- [x] 02-10-PLAN.md — (보완) 템플릿 섹션·접이식 트리·우클릭과 길게 누르기
- [x] 02-11-PLAN.md — (보완) 공유 패널 접기와 저장 상태 컴포넌트
- [x] 02-12-PLAN.md — (보완) 설정 문서·회차 편집기에 읽기 전용·패널·저장 칩 연결
- [x] 02-13-PLAN.md — (보완) 결정 문구 정합과 실DB·브라우저 최종 게이트(완료 2026-10-19: 1회용 DB 14 files/66 tests, 브라우저 승인)

**UI hint**: yes

### Phase 3: Reader Core (Reading Loop, No Payment)

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: 독자 화면 구조·완독 데이터·뷰어 chrome. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 3 절.

**Goal**: Readers can discover and read published chapters end-to-end with a Korean-market-standard viewer, and can flag problem content — all chapters free at this stage.
**Depends on**: Phase 2
**Requirements**: READ-01, READ-02, READ-03, READ-04, READ-05, READ-07, READ-08, READ-09
**Success Criteria** (what must be TRUE):

  1. Reader can browse a discovery feed showing cover, title, synopsis, and a simplified ranking signal (views/likes/next-chapter click-through)
  2. Reader can read chapters in a viewer with prev/next chapter navigation and a table of contents
  3. Reader can adjust font size and toggle a dark/alternate theme in the viewer
  4. Reader's last-read chapter is remembered and resumed on return (이어보기)
  5. Reader can report a novel or chapter for review from the detail page or viewer
  6. Reader can toggle a per-work new-chapter notification subscription (알림) from the work detail page — state persists, delivery channel out of scope
  7. Reader can save/unsave a work to a personal 선호작 (bookmark) list from the work detail page, distinct from 좋아요
  8. Home/discovery shows the blueprint 4 sections (이어 읽기·주간 랭킹·루키 쿼터존·명예의 전당) with no promotional banner (READ-09 superseded 2026-10-12)

**Plans**: 7 plans (Wave 1: reader schema migration + RLS fix; Wave 2: discovery/public-read lib, view+progress lib, likes/subscriptions/bookmarks/reports lib — parallel; Wave 3: discovery feed UI, work detail UI — parallel; Wave 4: chapter viewer UI)
**UI hint**: yes

Plans:

- [x] 03-01-PLAN.md — Reader schema migration: RLS public-read fix, view_count + increment RPC, work_likes/reading_progress/reports/work_subscriptions/work_bookmarks
- [x] 03-02-PLAN.md — Discovery feed lib (trending score) + content-leak-safe public work/chapter readers
- [x] 03-03-PLAN.md — View-count increment wrapper + reading-progress upsert/read/recently-read lib
- [x] 03-04-PLAN.md — Likes/subscriptions/bookmarks toggle lib + report submission lib
- [x] 03-05-PLAN.md — Discovery feed UI (app/page.tsx): banner, recently-read, genre/sort filters, trending grid
- [x] 03-06-PLAN.md — Work detail page UI: 3-tab structure, header icons, CTA, like button, report dialog
- [x] 03-07-PLAN.md — Chapter viewer UI: toolbar, TOC/settings sheets, font/theme, bottom nav, view/progress tracking
- [x] 03-08-PLAN.md — Phase 18의 선행인 작품 상세 4탭 셸과 고정 신고·집계 중 메타
- [x] 03-09-PLAN.md — 독자 헤더 2단·메인 탭·서브 행과 Phase 5 잔액 슬롯
- [x] 03-10-PLAN.md — 홈 4구역·가로 스냅 슬라이더와 READ-09 배너 제거
- [x] 03-11-PLAN.md — 0024 회차별 위치·활성시간 원천과 RPC 전용 쓰기
- [x] 03-12-PLAN.md — 0025 서버 완독 판정과 임시 속도·끝센티넬 계약
- [x] 03-13-PLAN.md — 진도 Route Handler·RPC 어댑터와 실제 회차 열람 bootstrap
- [x] 03-14-PLAN.md — 5항목 화이트리스트 설정·연간 cookie·말풍선 패널
- [x] 03-15-PLAN.md — 스크롤 좌표·활성시간·끝센티넬과 중복 안전 전송 controller
- [x] 03-16-PLAN.md — 뷰어 chrome·경계·설정 cookie와 스크롤 진도 최종 연결
- [x] 03-17-PLAN.md — Phase 5 provider를 루트에 한 번 마운트하고 헤더 +를 연결
- [x] 03-18-PLAN.md — 뷰어·작품 상세 잔액 부족을 같은 충전 모달로 연결
- [x] 03-19-PLAN.md — 실DB 읽기 원천·권한과 브라우저 독자 전체 흐름 검증
- [x] 03-20-PLAN.md — 검증 증거 재판정과 READ-09 폐기 문구 인계안

### Phase 4: AI Gateway (Mention-Based Generation)

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: EDIT-03 자유형 지시 입력 없음(문서와 코드 불일치)·⚙ 모달. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 4 절.

**Goal**: Writers can generate AI-assisted prose from mention-injected KB context, with cost visibility and spend guardrails built in from the start (not bolted on later).
**Depends on**: Phase 1, Phase 2
**Requirements**: EDIT-01, EDIT-02, EDIT-03, EDIT-04, EDIT-05
**Success Criteria** (what must be TRUE):

  1. Writer can insert @-mention references to KB documents via an autocomplete UI component that searches by name/type
  2. Writer can see a visible list of currently-mentioned/in-context documents before generating
  3. Writer can select one of 3 tone presets (초보자/중급자/자유형), with 자유형 offering a custom-instruction textarea
  4. Writer can trigger AI generation that sends mentioned KB docs + preset + instruction to Gemini and inserts the result into the canvas, with per-request and per-user spend caps enforced against the wallet before the call fires
  5. Writer sees a token/cost estimate before generating

**Plans**: 6 plans (Wave 1: wallet-token↔Gemini-token conversion + mockable Gemini client, mention search/quick-add backend, prompt composition — all parallel; Wave 2: generate/estimateCost Server Actions + wallet debit; Wave 3: AiPanel UI shell + permission-prompt preview; Wave 4: mention autocomplete + final page wiring + checkpoint)
**UI hint**: yes

Plans:

- [x] 04-01-PLAN.md — Wallet-token↔Gemini-token conversion formula (Open Questions 1/2) + mockable Gemini client
- [x] 04-02-PLAN.md — Mention search by name/type + quick-add KB document creation
- [x] 04-03-PLAN.md — Prompt composition (D-14 baseline + D-08rev presets + D-15 style + D-07 genre)
- [x] 04-04-PLAN.md — generate/estimateCost Server Actions — D-13 cap-before-call, debit-after-call
- [x] 04-05-PLAN.md — AiPanel UI shell: header controls, chip list, cost estimate, D-10rev preview card
- [x] 04-06-PLAN.md — Mention autocomplete + quick-add UI + final page wiring + human-verify checkpoint
- [x] 04-07-PLAN.md — 자유형과 작품 추가 지시의 순수 합성 계약을 TDD로 확정한다.
- [x] 04-08-PLAN.md — 저장 위치는 work_ai_instructions 별도 비공개 테이블로 확정한다.
- [x] 04-09-PLAN.md — 기존 실제 호출 경로에 두 지시를 연결한다.
- [x] 04-10-PLAN.md — 기존 공용 AiPanel 내부에 두 편집 UX를 보완한다.
- [x] 04-11-PLAN.md — 기존 지갑/원장의 읽기 데이터로 잔액 게이지를 보완한다.
- [x] 04-12-PLAN.md — 코드 보완과 별도로 실DB/브라우저 검증을 수행하고 Phase 04의 낡은 문구만 검증 결과에 맞춘다.

### Phase 04.1: 사용자 정의 폴더 기능 (KB 커스텀 폴더 + 회차 폴더 트리) (INSERTED)

**Goal:** Writers can create their own folders anywhere in the KB tree (not just documents), 회차(chapters) appear as a fixed folder in that same tree so growing KB content and episodes stay organized as works/accounts scale, and an account-level shared folder space lets cross-work content (e.g. a shared world-bible) be mentioned from any work.
**Requirements**: KB-03, KB-04, KB-05
**Depends on:** Phase 4
**Plans:** 5/5 plans complete

Plans:

- [x] 04.1-01-PLAN.md — Schema migration: category CHECK widened (회차/custom), lock-regression fix, 회차 seed + backfill, chapters.folder_id, chapter-folder guard trigger
- [x] 04.1-02-PLAN.md — KB tree data-layer split (getWorkKbNodes/getAccountSharedNodes) + createFolder (server-derived category)
- [x] 04.1-03-PLAN.md — Chapter/회차-folder grouping data layer (assertChapterFolder, folder_id-aware createChapter/listChapters, groupChaptersByFolder)
- [x] 04.1-04-PLAN.md — Cross-scope @-mention search (searchMentionNodes + getMentionedNodesContent) + MentionAutocomplete scope labels
- [x] 04.1-05-PLAN.md — KB tree UI wiring: two-section sidebar, folder creation dialogs, 회차 chapter leaves, checkpoint

### Phase 5: Real Payment Integration

**Goal**: Users can convert real money into platform tokens through a verified, non-spoofable Toss Payments flow, swapped in behind the same wallet interface Phase 1 proved.
**Depends on**: Phase 1
**Requirements**: PAY-01, PAY-03
**Success Criteria** (what must be TRUE):

  1. User can purchase tokens through the Toss Payments widget and see the charge reflected as an updated wallet balance
  2. Wallet balance is only credited by a verified Toss webhook event, never by a client-side redirect/return callback

**Plans**: 8/8 plans complete (05-07 Toss 테스트 키 사용자 확인 2026-12-13)

Plans:

- [x] 05-01-PLAN.md — 충전 티어·주문 ID 헬퍼·`payment_orders` 마이그레이션(0016_payments)·Toss SDK 의존성
- [x] 05-02-PLAN.md — 소유자 검증 주문 생성·크레딧 폴링 액션·Toss confirm/조회 서버 클라이언트 (DB 테스트 2026-10-01 통과)
- [x] 05-03-PLAN.md — Toss 브라우저 복귀 처리(지갑 적립은 webhook 전용)
- [x] 05-04-PLAN.md — 검증된 멱등 webhook 적립, 인증 proxy 우회
- [x] 05-05-PLAN.md — 4상태 충전 다이얼로그와 주문·복귀 계약 연결
- [x] 05-06-PLAN.md — 로컬 전체 결제 경계 검증, UI 목업 제공
- [x] 05-07-PLAN.md — Toss 샌드박스 흐름·렌더링 UI 최종 검증 (수동)
- [x] 05-08-PLAN.md — D-01 개정에 맞춰 완료된 05-01·02의 고정 상품 원천만 DB 운영 목록으로 이관한다.

**UI hint**: yes
**Status**: In progress (2/7 plans) — 05-01·05-02 실행 완료: `payment_orders`(0016_payments)·주문 생성·Toss 서버 클라이언트, DB 테스트 2026-10-01 통과. 05-03~07(복귀 처리, webhook 적립, 충전 UI, 샌드박스 검증)은 미실행이며, 실제 샌드박스·webhook 검증은 Toss 가맹 키(사업자등록 + merchant application)에 의존한다.

### Phase 6: Paid Chapter Unlock

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: 대여·정주행·소장함·정산 화면. **2026-12-15:** 정산 화면은 Phase 31(31-CONTEXT D-01)이 가져감 — Phase 6에는 정산 DB 검증(동시성·E2E)만 남는다. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 6 절.

**Goal**: Users can spend real, purchased tokens to unlock paid chapters, combining the proven wallet (Phase 1), paid-chapter metadata (Phase 2), and real payments (Phase 5).
**Depends on**: Phase 1, Phase 2, Phase 5
**Requirements**: PAY-02
**Success Criteria** (what must be TRUE):

  1. User can spend tokens to unlock a paid chapter and immediately view its content
  2. Wallet balance is deducted atomically at the moment of unlock, with no double-charge on retry or double-click
  3. The chapter's author is credited 90% of the spent tokens for the unlock, with 10% retained as a platform fee — this 90/10 split is a **provisional figure** (not final; see `06-CONTEXT.md` D-10), implemented behind a single adjustable constant

**Plans**: TBD for remaining work. Existing implementation was outside the GSD plan flow; `06-SUMMARY.md` is a retrospective phase summary, not a completed PLAN. No execution plans are fabricated or marked complete.
**UI hint**: yes
**Status**: Complete (2026-10-01) — source implementation done; live-DB/RLS/concurrency/E2E verification still pending. Purchase flow in commits `57e1c8e` / `fc8a4a5`; author settlement in `56b0031`. Originally implemented directly against the Phase 1 token wallet, without going through `/gsd:plan-phase`. Implementation report: `docs/commerce-entitlements.md`.

Implemented in source (deployment/runtime verification pending):

- `supabase/migrations/0005_commerce.sql` — `orders` / `order_items` / `entitlements` tables, RLS, purchase RPC, chapter-body column grants
- `lib/commerce/actions.ts` (order creation + settlement), `lib/access/actions.ts` (session-based `canView` + protected body read), `lib/chapters/actions.ts` (body RPC + bulk TOC permission read)
- `components/reader/viewer-shell.tsx` — price display, purchase button, double-click guard, error/retry
- `tests/commerce/actions.test.ts`, `tests/commerce/database.test.ts`
- Success Criteria 1 and 2 have source implementations. SQL/RLS and settlement DB tests passed against the live test DB on 2026-10-01 (tests/commerce 33/33, incl. 90/10 split, retry idempotency, rollback); independent-session concurrency and browser E2E remain unverified; they are not marked fully met. Current UI uses a purchase button and refresh, matching the latest implementation baseline.

Residual (stays in v1.0, not yet done):

- [x] **Author settlement (Success Criterion 3) — implemented in source, DB verification pending.** `supabase/migrations/0017_author_settlement.sql`: single rate point `settlement_author_rate_bps()` (provisional 90%), per-item distribution snapshot on `order_items`, and atomic buyer debit + author credit (`CONTENT_SALE` ledger) inside `pay_purchase_order`. Author share rounds down; platform keeps the remainder. Static tests pass; PostgreSQL tests in `tests/commerce/settlement.test.ts` are not yet run (no `SUPABASE_DB_URL`). Pre-0015 PAID orders are not back-settled.
- Phase 6 currently runs on the Phase 1 token wallet with **no real top-up path**, because Phase 5 has not been built. `docs/commerce-entitlements.md` states real-currency charging was explicitly out of its scope. This inverts the roadmap's intended 5 → 6 order; Phase 5 layers on top when the Toss keys arrive.
- [ ] Apply/verify the migration in a test environment, run SQL/RLS and real concurrent-session tests, and validate the purchase E2E. Previous DB tests remain unexecuted by user choice.
- GSD-format documentation now includes `06-CONTEXT.md`, `06-RESEARCH.md`, retrospective `06-SUMMARY.md`, `06-VERIFICATION.md` (`gaps_found`) and `06-VALIDATION.md`. The verification document records a source audit, not a completed gsd-verifier or live-DB run.

### Phase 7: Admin Moderation Surface

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: 관리자 탭 4개·제재 이력·프리셋. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 7 절.

**Goal**: Admins can review reported content and take corrective action, closing the loop opened by reader reports (Phase 3) and the safety mitigations shipped with generation (Phase 4).
**Depends on**: Phase 1, Phase 3
**Requirements**: ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04
**Success Criteria** (what must be TRUE):

  1. Admin can view a queue of open reports (reporter, target content, reason category, timestamp, status)
  2. Admin can unpublish/blind a specific chapter
  3. Admin can warn, suspend, or ban a user account with a logged reason, and view that user's past reports/actions
  4. Admin can mark a report resolved or dismissed with a short note

**Plans**: 7 plans, 6 waves — ready for `$gsd-execute-phase 7`

**Wave 1**

- [x] 07-01-PLAN.md — 관리자 권한·보호된 스키마·초기 관리자 등록

**Wave 2 (blocked on Wave 1)**

- [x] 07-02-PLAN.md — 원자적 운영 조치·감사 기록·대상별 신고 큐

**Wave 3 (blocked on Wave 2; parallel)**

- [x] 07-03-PLAN.md — 제재 만료·DB/서버 쓰기 차단·읽기 유지
- [x] 07-05-PLAN.md — 관리자 신고/재검토 화면·조치 폼

**Wave 4 (blocked on 07-03)**

- [x] 07-04-PLAN.md — 작품/회차 블라인드·구매/열람 경계

**Wave 5 (blocked on 07-04 and 07-05)**

- [x] 07-06-PLAN.md — 경고 확인·작가 재검토 요청·독자 잠금 상태

**Wave 6 (blocked on Wave 5)**

- [x] 07-07-PLAN.md — 실제 DB 적용·동시성·브라우저 통합 검증
- [x] 07-08-PLAN.md — 댓글 제외 관리자 보완의 DB 계약을 예약 번호 0029 하나로 완성한다.
- [x] 07-09-PLAN.md — 기존 URL 상태·관리자 조회 모듈을 확장해 전체 필터와 제재 이력 탭의 데이터를 공급한다.
- [x] 07-10-PLAN.md — 현재 제재 조정의 서버 액션과 1·7·30일 계산을 기존 moderation 패턴에 추가한다.
- [x] 07-11-PLAN.md — 기존 관리자 화면에 댓글 제외 청사진 UI를 연결한다.
- [x] 07-12-PLAN.md — 새 공개 알림을 기존 AccountNotices를 통해 선호작 독자에게 전달한다.
- [x] 07-13-PLAN.md — 프로필 메뉴에서 관리자 진입을 권한자에게만 제공한다.
- [x] 07-14-PLAN.md — 이번 보완에서 실제로 달라진 관리자 UI·검증 계약 문구만 개정한다.
- [x] 07-15-PLAN.md — 완성된 보완 구현을 실DB와 실제 브라우저에서 승인 가능한 증거로 검증한다.

**Cross-cutting constraints:** 세션 기반 관리자 판정; 조치/감사 기록의 원자성; 제재 중 기존 읽기 유지; 블라인드와 발행 상태 분리; 기존 구매권 보존; DB 검사 skip은 통과로 인정하지 않음.
**UI hint**: yes
**Status**: Complete 2026-09-17 — 7/7 plans. 실제 DB(44/44)·2세션 동시성(8/8)·브라우저 UAT 22건 통과. **미확인 브라우저 검수 2건(경고 확인 유지, 정지 사용자 화면)은 사용자 결정으로 보류 → `.planning/todos/pending/2026-09-17-phase-07-deferred-browser-checks.md`에서 반드시 확인.**
**논의에서 확정된 범위 확장 2건** (Success Criteria 문면을 넘어섬 — 플랜이 커지면 여기부터 조절):

  - **D-12 작품 전체 블라인드** — ADMIN-02는 "특정 회차"만 명시. `reports.work_id`가 필수라 작품 단위 신고가 이미 존재해 추가함. 피드·상세·목록·뷰어 쿼리 분기가 늘어남
  - **D-16 작가 재검토 요청 + 별도 탭** — 작가측 진입점과 요청 상태 모델이 추가됨. 최종 해제 권한은 운영자에게 고정

---

## Phase Details (continued)

### Phase 8: 프로바이더 어댑터 기반 · 멱등 차감 수정

**Goal**: Gemini 생성 경로가 공통 `ProviderClient` 어댑터 뒤로 이관되어도 작가 눈에는 아무것도 달라지지 않고, 동시에 현존하는 이중 차감 버그가 사라진다 — 이후 모든 제공자·재시도·BYOK 작업이 딛고 설 기반.
**Depends on**: Phase 4 (AI Gateway)
**Requirements**: PROV-01, COST-01
**Success Criteria** (what must be TRUE):

  1. 작가가 어댑터 이관 전과 똑같이 Gemini로 생성한다 — `@`멘션 주입, 3단계 프리셋, 4종 문체, `[REPLY]/[DRAFT]/[DOCUMENT]` 초안·제안 파싱이 모두 이전과 동일하게 동작한다
  2. 같은 생성 호출이 재시도돼도 지갑에서 토큰이 한 번만 차감된다 (매 호출 랜덤 `reference_id`를 넘겨 RPC 중복 방지를 무력화하던 현재 동작이 고쳐진다)
  3. 생성 전 비용 상한 계산이 원격 `countTokens` 호출 없이도 이전과 같은 수준으로 동작한다 (2026-09-18 결정: 로컬 입력 추정도 제거 — 출력 상한은 잔액 전체 기준, 차감은 실사용량을 호출 전 잔액까지만)
  4. 제공자가 안전 거절(safety refusal)을 반환하면 작가는 영어 거절문이 창작 결과물처럼 렌더링되는 대신 한국어 안내를 본다

**Plans**: 9 plans

**Wave 1**

- [x] 08-01-PLAN.md — ProviderClient·ChatResult 계약, 에러 스크러빙 choke point, 로컬 토큰 추정

**Wave 2** *(blocked on 08-01)*

- [x] 08-02-PLAN.md — Gemini 어댑터(거절·사용량 정규화, 단일 시도) + 플랫폼 registry
- [x] 08-03-PLAN.md — chat() 오케스트레이션: 원장 사전확인·안정 reference_id·정산 복구·거절 차감·원인별 에러
- [x] 08-04-PLAN.md — 클라이언트 전송 키 수명·전송 잠금·결과→알림 매핑 + AiPanelNotice

**Wave 3**

- [x] 08-05-PLAN.md — chatAction idempotencyKey 검증·세션 owner·registry 연결 (blocked on 08-02, 08-03)
- [x] 08-06-PLAN.md — 실제 PostgreSQL 동일 키 동시성·재전송 증명 (blocked on 08-03)

**Wave 4**

- [x] 08-07-PLAN.md — AiPanel 알림 슬롯·재시도·잔액 갱신 연결 + lib/ai/gemini.ts 제거 (blocked on 08-04, 08-05)
- [x] 08-08-PLAN.md — 개발 전용 프로바이더 fixture (blocked on 08-02, 08-05)

**Wave 5**

- [x] 08-09-PLAN.md — 전체 게이트 + 브라우저·라이브 Gemini 검수 체크포인트 (blocked on 08-06, 08-07, 08-08)

**Notes**: 스키마 변경 없음(중복 방지 제약은 이미 존재). BYOK 키가 로그로 새는 유일한 경로인 **에러 스크러빙 choke point를 어댑터 인터페이스와 같이 출하**한다 — 세 번째 어댑터에서 잊히면 늦는다. 킥오프 체크리스트에 **OpenAI Organization Verification / Anthropic 빌링·tier 신청**을 넣어 병행 착수한다(외부 리드타임).

### Phase 9: OpenAI · Anthropic 어댑터 + 제공자별 단가

**Goal**: 작가가 플랫폼(서비스) 키로 Gemini 외 두 제공자를 실제로 골라 집필할 수 있고, 무엇을 고르든 그 모델의 진짜 단가로 계산된 비용을 생성 전에 본다.
**Depends on**: Phase 8
**Requirements**: PROV-02, PROV-03, PROV-04, PROV-07
**Success Criteria** (what must be TRUE):

  1. 작가가 OpenAI 모델을 선택해 본문 생성·어시스트를 받고, 결과가 기존 초안·제안 UI로 동일하게 들어온다
  2. 작가가 Anthropic 모델을 선택해 본문 생성·어시스트를 받고, 결과가 기존 초안·제안 UI로 동일하게 들어온다
  3. 작가가 계정 설정에서 기본 제공자·모델을 지정하고, AI 패널 드롭다운에서 이 대화 동안 다른 제공자·모델로 전환할 수 있다(2026-12-21 개정, 원래 "이번 호출만" — Phase 15 BUG-09)
  4. 서비스 키 모드에서 작가가 보는 비용 추정치가 선택한 제공자·모델의 실제 단가를 반영한다 (Gemini 단가가 GPT 호출에 재사용되지 않는다)

**Plans**: 6 plans, 5 waves

**Wave 0**

- [x] 09-00-PLAN.md — ProviderId 확장 + 모델 카탈로그(D-01~03) + OpenAI/Anthropic 실패 테스트 스캐폴드

**Wave 1** *(blocked on 09-00)*

- [x] 09-01-PLAN.md — OpenAI 어댑터(mapOpenAiResponse/createOpenAiProvider) + 단가 테이블
- [x] 09-02-PLAN.md — Anthropic 어댑터(mapAnthropicResponse/createAnthropicProvider, temperature 미전달) + 단가 테이블

**Wave 2** *(blocked on 09-01, 09-02)*

- [x] 09-03-PLAN.md — lib/ai/cost.ts 벤더 중립화(D-06) + registry.ts 3사 분기

**Wave 3** *(blocked on 09-03)*

- [x] 09-04-PLAN.md — chat.ts/chatAction providerId+model 전환 + AiPanel 드롭다운 교체

**Wave 4** *(blocked on 09-04)*

- [x] 09-05-PLAN.md — 계정 기본 제공자·모델 설정(D-04) 마이그레이션 + /studio/settings/ai-providers

**UI hint**: yes
**Notes**: BYOK와 새 벤더를 동시에 디버깅하지 않는다 — 이 페이즈는 **플랫폼 키로만** 어댑터가 작동함을 증명한다. 세 벤더의 `usage` 필드 이름이 모두 다르므로 공통 `UsageReport`로 정규화한다. ~~한국어 토큰 추정 상수는 provider별로 분리해 보정한다~~ — Phase 8에서 로컬 입력 추정을 제거했으므로(2026-09-18) 해당 없음. 출력 상한은 provider별 출력 단가로만 환산한다.

### Phase 10: BYOK 키 등록 · 검증 · 관리 + 모델 피커 배지

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: PROV-05·failed 키 전체 은닉 결함. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 10 절. 발견된 버그: 수정 완료 `.planning/fixed/10-01 failed 키가 BYOK 모델 전체를 숨기던 로더 수정.md`.

**Goal**: 작가가 자신의 API 키를 플랫폼에 맡기고, 그 키 검증이 돌려준 모델 목록이 곧 피커가 보여주는 "내가 실제로 쓸 수 있는 모델"이 된다 — 누가 비용을 내는지가 선택 시점에 보인다.
**Depends on**: Phase 9
**Requirements**: BYOK-01, BYOK-02, BYOK-03, BYOK-04, PROV-05
**Success Criteria** (what must be TRUE):

  1. 작가가 계정 설정 화면에서 제공자별로 자신의 API 키를 1개씩 등록하고, 서버가 저장 전에 제공자의 모델 목록 엔드포인트로 유효성·소유권을 검증한다 — 검증에 실패한 키는 활성 키로 저장되지 않으며, 검증 자체가 작가에게 과금되지 않는다
  2. 등록된 키는 제공자·끝 4자리·등록일과 `연결됨/검증 실패/미등록` 상태로만 보이고, 평문은 화면·응답·로그 어디에도 다시 나타나지 않는다
  3. 작가가 키를 삭제할 때 해당 제공자가 어떻게 되는지 안내받고, 삭제된 키가 기본 선택이었다면 선택이 자동 대체된다 (교체 = 삭제 후 재등록)
  4. 모델 피커에 작가가 실제로 호출 가능한 모델만 나타나고, 각 모델에 `BYOK` / `서비스 키` 배지가 붙어 누가 비용을 내는지 선택 시점에 보인다 — 전역 모드 토글은 존재하지 않는다

**Plans**: TBD
**UI hint**: yes
**Notes**: 키 검증(models-list)과 피커는 **같은 기능**이다 — 검증 결과가 피커의 모델 목록을 생산하므로 페이즈를 가르지 않는다. 암호화 방식(Supabase Vault vs 앱 레벨 AES-256-GCM)은 **이 페이즈 계획 시점에 확정**한다 — 구현 중 미루면 데이터 마이그레이션이 된다. 별도 평문 `masked_hint` 컬럼이 BYOK 슬라이스에서 가장 중요한 스키마 결정. 평문 키가 어떤 경로로도 로그에 닿지 않음을 테스트로 확인한다.

Plans:

- [x] 10-00-PLAN.md — Phase 10 전체가 기대는 계약을 먼저 고정한다: (1) Vault 실제 시그니처/권한 프로브, (2) 이후 plan이 GREEN으로 만들 RED 테스트 4개.
- [x] 10-01-PLAN.md — BYOK 키 보관 스키마와 Vault 접근 함수를 마이그레이션 0014로 만들고, 실제 테스트 DB에 적용해 Wave 0의 DB 테스트를 GREEN으로 만든다.
- [x] 10-02-PLAN.md — DB·UI와 독립적인 순수 계약 두 묶음을 구현한다: (1) 선택 값 코덱 + 피커 항목 생성 + 삭제 대체 규칙, (2) 제공자별 models-list 검증기 + 원인별 한국어 오류 문구.
- [x] 10-03-PLAN.md — BYOK 도메인 로직(서버 전용)을 구현한다: 등록/재확인/삭제/메타데이터 조회, Phase 11용 복호화 경계 함수, 그리고 keySource를 포함하는 계정 기본값 읽기/쓰기.
- [x] 10-04-PLAN.md — 설정 페이지에 BYOK 키 등록·재확인·삭제 UI와 source-aware 계정 기본값 셀렉트를 만든다(UI-SPEC 계약 그대로).
- [x] 10-05-PLAN.md — AI 패널 모델 피커를 source-aware로 바꾸고(배지·항목 분리·기본값 복원), chatAction이 keySource를 받되 Phase 10에서는 byok 호출을 과금 전에 명시적으로...
- [x] 10-06-PLAN.md — Phase 10을 닫는 최종 게이트: 자동 회귀·보안 검사 + 실제 제공자/DB/브라우저 라이브 검증 + VALIDATION 문서 확정.
- [x] 10-07-PLAN.md — BUG-03의 확정 정책을 서버 판정과 순수 피커 계약으로 보완한다. 기존 코덱·카탈로그·BYOK 로더를 재사용한다.
- [x] 10-08-PLAN.md — 기존 피커의 모델·배지·그룹 렌더를 재사용할 전용 컴포넌트로 옮기고, 설정 화면에도 확정된 비활성 정책을 적용한다.
- [x] 10-09-PLAN.md — 실제 호출 경계의 BUG-03 보완을 통합 검증하고 PROV-05 문구와 Phase 10 검증 문서를 고정 결정에 맞춘다.
- [x] 10-10-PLAN.md — 기존 성공 UAT를 재구현하지 않고 잔여 10/11과 BUG-03의 실화면·실DB 회귀를 검증한다.

### Phase 11: BYOK 호출 경로 · 사용 기록 · 실패 UX

**Goal**: 지갑 잔액이 0인 작가도 자기 키로 막힘없이 생성하고, 실패했을 때 원인별로 다른 안내를 받으며, 이번 달 자기 키의 제공자별 호출 수·토큰 수를 확인할 수 있다.
**Depends on**: Phase 10
**Requirements**: PROV-06, BYOK-05, BYOK-06, BYOK-07, BYOK-08, BYOK-09, COST-02
**Success Criteria** (what must be TRUE):

  1. 작가가 BYOK 모델로 호출하면 플랫폼 토큰이 전혀 차감되지 않고, 지갑 잔액이 0이어도 호출이 차단되지 않는다
  2. BYOK 모델을 선택하면 AI 패널의 지갑 토큰 비용 게이지가 숨겨지고, 1회 출력 토큰 상한이 서비스 키 호출보다 높게 적용된다
  3. 무효·폐기된 키 / 레이트리밋 / 크레딧 소진 / 타임아웃·장애 네 가지 실패가 각각 구분되는 한국어 메시지로 안내되고, 무효 키만 `검증 실패`로 바뀐다 — 자동 재시도도, 서비스 키로의 조용한 폴백도 일어나지 않는다
  4. 선택한 제공자·모델을 쓸 수 없을 때 작가는 무엇으로 대체됐는지 화면에서 보고 진행 여부를 스스로 결정한다 — 서비스 키↔BYOK 간 조용한 전환은 없다
  5. 작가가 이번 달 제공자별 BYOK 호출 수·토큰 수를 보고, 모든 AI 호출이 제공자·모델·토큰 수와 함께 지갑 원장과 분리된 사용 기록에 남는다 (지갑 원장에 0원 행이 기록되지 않는다)

**Plans**: 13/13 plans complete

Plans:

- [x] 11-01-PLAN.md — ai_usage 스키마·KST 집계·원격 DB 차단 게이트
- [x] 11-02-PLAN.md — provider 실패 4분류·SDK 자동 retry 비활성화
- [x] 11-03-PLAN.md — 서버 재도출 BYOK route·race-safe invalid 전환
- [x] 11-04-PLAN.md — BYOK wallet 완전 우회·공통 usage settlement
- [x] 11-05-PLAN.md — chat·문서 계획·재생성 공통 진입점 연결
- [x] 11-06-PLAN.md — AI 패널 BYOK 전송·실패·명시 대체 UX
- [x] 11-07-PLAN.md — 설정 카드 KST 월간 BYOK 사용량
- [x] 11-08-PLAN.md — 전체 자동·DB·live·브라우저 검증
- [x] 11-09-PLAN.md — COST-02의 멱등 근거를 ai_usage로 옮길 DB 계약을 추가한다. 기존 0018 스키마와 0021 지갑 lease를 재사용한다.
- [x] 11-10-PLAN.md — 서비스 재전송 차단을 ai_usage로 전환하고 기존 0원 원장 테스트를 갱신한다. 이미 구현된 BYOK 분기와 공통 호출 경로를 재사용한다.
- [x] 11-11-PLAN.md — Reopen의 “classifyCappedReason 실패 UX 연결+테스트” 중 Phase 4에 선행하는 공유 helper와 일반 chat 결과를 보완한다. UI 연결·재생성 모달 전이 회귀...
- [x] 11-12-PLAN.md — 보완 코드 이후 실DB 검증과 11-08 Task 2의 UAT6을 함께 실행하는 최종 체크포인트를 둔다.
- [x] 11-13-PLAN.md — 11-11의 기존 Task 2/3을 후행 회귀로 분리하여 실제 패널 상한 표시와 재생성 모달 전이를 검증한다.

**UI hint**: yes
**Notes**: 과금 모드는 **매 호출 서버에서 재도출**한다 — 클라이언트가 보낸 `byok: true`를 분기 입력으로 쓰지 않는다(TOCTOU). BYOK 경로는 "상한 0인 서비스 경로"가 아니라 cap 계산 블록 전체를 구조적으로 건너뛰는 별도 분기다. `ai_usage`에 "정산 무관" 명시 SQL 주석을 남겨 향후 작가 90/10 정산 쿼리를 오염시키지 않는다. 429 재시도는 Phase 8의 멱등 차감 수정이 선행된 뒤에만 붙이며, 바이트가 도착하기 전의 실패에만 한정한다(부분 응답 후 끊김은 사용자 재시도 대상). 핵심 회귀 테스트: 잔액 0 + BYOK 키 보유 사용자의 성공, 그리고 패널 로드와 전송 사이에 키를 삭제한 케이스.

---

**하드 경계** — 1단계(Phase 8~11)가 안정화되기 전에 2단계(Phase 12~14)를 시작하지 않는다. BYOK는 "우리가 남의 비밀을 보관해 밖으로 호출", MCP OAuth는 "우리가 비밀을 발급해 밖에서 들어옴" — 방향이 반대이고 공유 코드가 없다. 하나의 '인증 페이즈'로 묶지 않는다.

### Phase 12: MCP OAuth 기반 · 연결/해제

**Goal**: 작가가 Claude에서 NovelScript를 커스텀 커넥터로 연결해 자기 계정 데이터에만 접근하도록 승인하고, 해제하면 이미 발급된 접근이 실제로 끊긴다.
**Depends on**: Phase 11 (1단계 안정화 이후)
**Requirements**: MCP-01, MCP-08
**Success Criteria** (what must be TRUE):

  1. 작가가 Claude에서 NovelScript를 커스텀 커넥터로 추가하고 OAuth 계정 연결을 승인하면 연결이 성립한다
  2. 연결된 토큰은 승인한 작가 본인의 데이터에만 접근하며, 다른 사용자의 리소스에는 유효한 토큰으로도 도달하지 못한다
  3. 작가가 NovelScript에서 연결된 클라이언트 목록과 마지막 사용 시각을 본다
  4. 작가가 연결을 해제하면, 해제 이전에 발급된 토큰으로 시도한 호출이 즉시 차단된다

**Plans**: TBD
**UI hint**: yes
**Notes**: **인수 기준 클라이언트는 Claude만.** ChatGPT는 쓰기 가능 커스텀 커넥터를 Business/Enterprise/Edu 워크스페이스로 제한하므로 best-effort 문서화 대상이며 성공 기준이 아니다. 첫 작업은 **스파이크**다 — 실제 Claude 커스텀 커넥터로 discovery → 등록 → 토큰 교환을 왕복시켜 authorization server 선택(Supabase Auth OAuth 2.1 Server vs WorkOS AuthKit)을 결판낸다. 스파이크 실패 시 페이즈 내용 자체가 바뀌므로 도구 작업과 섞지 않는다. 해제 검증은 UI 목록이 아니라 **해제 이전에 발급된 토큰으로 실제 도구 호출을 시도**해서 한다 — stateless JWT 검증만으로는 이 기준을 구조적으로 충족할 수 없고, 매 호출 살아있는 grant introspection이 필요하다(나중에 붙일 수 없다). `/gsd:research-phase` 필수: 2026-07-28 spec 개정이 DCR을 CIMD로 대체해 기존 튜토리얼이 전부 낡았고, 커넥터 UI가 실제로 무엇을 보내는지는 구현 시점 재확인이 필요하다.

### Phase 13: MCP 읽기 도구 + 집필 컨텍스트 번들

**Goal**: 연결된 AI가 작가 본인의 작품·회차·설정집을 읽고, 앱 안에서와 동일한 구성의 집필 컨텍스트를 한 번에 받아 초안을 쓸 준비를 마친다.
**Depends on**: Phase 12
**Requirements**: MCP-02, MCP-03, MCP-04, MCP-09
**Success Criteria** (what must be TRUE):

  1. 연결된 AI가 작가의 작품 목록·회차 목록·회차 본문을 조회할 수 있다
  2. 연결된 AI가 작가의 설정집 문서를 검색하고 내용을 읽을 수 있다
  3. 연결된 AI가 멘션 방식 집필 컨텍스트 번들(설정집 + 프리셋 + 문체 조합)을 한 번에 받아, 앱 안에서 생성한 것과 같은 구성으로 초안을 쓴다
  4. 읽기 도구를 호출할 때 클라이언트가 불필요한 확인 프롬프트를 띄우지 않는다 (모든 툴에 읽기/쓰기 성격 annotation이 붙는다)

**Plans**: 6/6 완료 (13-01, 13-01b, 13-02~05) — 2026-11-03 master 병합(6d69b29). 0037~0040은 공유 DB에 2026-11-05 적용
**Notes**: 도구는 기본적으로 user-scoped 클라이언트를 쓴다 — Server Action에서 옳았던 `createAdminClient()` 관행을 그대로 복사하면 bearer 토큰 하나로 교차 사용자 읽기가 가능해지는 confused deputy가 된다. `createAdminClient` import는 그 자체로 추가 리뷰 대상. 모든 도구에 대해 **두 번째 사용자 토큰으로 첫 사용자 리소스를 찌르는 교차 사용자 테스트 스위트**를 통과시킨다. `get_writing_context`는 기존 `composeSystemInstruction`/`assembleUserContent`를 **재사용**한다(fork 금지) — 이 페이즈를 단순 CRUD API가 아니게 만드는 유일한 차별화 도구다.

### Phase 14: MCP 쓰기 도구 + 스튜디오 리뷰 큐

**Goal**: 외부 AI가 되돌릴 수 있는 것은 '제안된 초안'과 '설정 변경안'뿐이고, 작가가 스튜디오에서 출처와 함께 그것들을 검토해 수락하거나 거절한다 — 기존 본문은 어떤 경우에도 조용히 바뀌지 않는다.
**Depends on**: Phase 13
**Requirements**: MCP-05, MCP-06, MCP-07
**Success Criteria** (what must be TRUE):

  1. 연결된 AI가 특정 회차에 '제안된 초안'을 저장할 수 있고, 그 회차의 기존 본문은 어떤 경로로도 덮어쓰이지 않는다 (본문 직접 수정 툴 자체가 존재하지 않으며, 새 초안 회차를 만들지도 않는다)
  2. 연결된 AI가 설정집 문서의 신규 생성안 또는 기존 문서 수정안을 제안할 수 있다
  3. 작가가 설정집 수정안을 원문과 나란히 놓고 비교(diff)해 수락 또는 거절한다
  4. 작가가 스튜디오에서 MCP로 도착한 초안·제안을 출처(어느 클라이언트에서, 언제)와 함께 검토하고 수락 또는 거절한다

**Plans**: 13/13 plans complete (14-09 후속 수정 master 병합(`0d4f60e`, 2026-12-13), 병합 후 tsc 0·unit 3779/3779·일회용 DB read-boundary 20/20) — 14-01~08·10~13은 2026-11-10 master 병합(`da5011c`)·공유 DB 0041~0044 적용, 14-09 수동 인수는 2026-12-13 사용자 판정 끝(경계 회귀 해소 `a441aa1`, 병합 후 read-boundary 20/20).
**UI hint**: yes
**Notes**: 리뷰 큐 UI는 "도구 몇 개 더"의 반올림 오차가 아니라 실제 UI 스코프다 — 마지막에 두되 축소하지 않는다. `save_draft` / `propose_kb_document` 둘 다 pending 상태 객체만 생성하며, "외부 AI가 제안하고 작가가 결정한다"를 UI 카피가 아니라 **데이터 접근 레이어에서** 강제한다(`mcp_drafts` / `mcp_kb_proposals`). LLM이 넘긴 `work_id`/`chapter_id`는 읽기 도구 결과를 거쳐 온 **비신뢰 입력**이므로 매 호출 서버에서 소유권을 재검증한다 — 초안/제안 전용 설계는 이 문제의 대체재가 아니라 짝이다. 주입된 도구 결과로 유도된 교차 사용자 쓰기 테스트를 포함한다.

### Phase 15: Jev 선계획 기반 AI 문서 생성 · 저장 위치 선택

**Goal**: 작가가 AI에게 설정 문서를 요청하면 Jev가 먼저 작업 종류·문서 카테고리·저장 폴더·템플릿을 제한된 후보 안에서 계획하고, Gemini가 그 계획과 템플릿을 따라 문서를 생성하며, 작가는 결과와 저장 위치를 확인·변경한 뒤 권한이 검증된 폴더에 저장한다.
**Depends on**: Phase 14 (v1.1 마무리 순서), Phase 4 (AI Gateway), Phase 04.1 (KB 폴더·템플릿)
**Requirements**: AIDOC-01, AIDOC-02, AIDOC-03, AIDOC-04
**Success Criteria** (what must be TRUE):

  1. Jev가 Gemini 생성 전에 `reply`/`draft`/`document`/`clarify`와 문서 카테고리를 결정하고, 문서 생성일 때만 해당 카테고리의 폴더·템플릿 후보 중 추천안을 확률과 함께 반환한다
  2. Gemini가 선택된 템플릿의 제목·필수 섹션·순서를 유지해 문서를 생성하고, 근거 없는 필드는 임의로 확정하지 않으며, 사용자는 추천 폴더와 템플릿을 확인하고 변경할 수 있다
  3. 저장 시 서버가 `targetFolderId`와 템플릿 선택을 사용자·작품·범위·카테고리·삭제 상태 기준으로 다시 검증하며, 저장 전 위치가 바뀌었거나 권한이 없으면 다른 폴더에 조용히 저장하지 않는다
  4. @멘션 빠른 추가는 Jev 호출 없이 카테고리별 실제 폴더 선택기를 제공하고, 기본값은 최상위 카테고리 폴더이며, 사용자가 고른 하위 폴더에 즉시 생성된다
  5. Jev는 오프라인 평가와 그림자 계획을 거쳐 합의된 정확도·보정 기준을 충족한 뒤에만 실제 추천에 사용되고, 작품 데이터 보관·학습 사용·처리 지역·삭제 정책 검토 전에는 실제 작품 본문을 프로덕션 호출에 보내지 않는다

**Plans**: 11 plans, 6 waves (2026-09-24 cross-AI review 반영 재계획)

**Wave 1**

- [x] 15-01-PLAN.md — Jev(TypeSafe AI) 온보딩 + DecisionClient 계약(Zod 응답 검증·후보 membership·타임아웃·단일 에러 경계) (checkpoint: 계정 발급)
- [x] 15-03-PLAN.md — BUG-01 근본 수정: 구조 루트(parent_id IS NULL) 판별 + 루트 유일성 index + version 기반 저장 직전 재검증
- [x] 15-10-PLAN.md — 공통 paid-generation lifecycle 추출(chat 무회귀) + 문서 계획 프롬프트 지시 + 결과 계약 검증기

**Wave 2** *(blocked on Wave 1)*

- [x] 15-02-PLAN.md — Jev 2단계 계획(안정 정렬·membership·data_integrity·선별 폴백·순수 FromCandidates) *(blocked on 15-01, 15-03)*
- [x] 15-07-PLAN.md — QuickAddDialog 폴더 선택기 (D-12, Jev 미호출, stale 응답 reducer) *(blocked on 15-03)*
- [x] 15-11-PLAN.md — 영속 활성화 게이트: getAiDocPlanningMode + 증거/승인/그림자/결정 로그 테이블 + 지표 *(blocked on 15-01)*

**Wave 3**

- [x] 15-04-PLAN.md — Jev→Gemini 생성 전략을 lifecycle 위에 연결 + chatAction resolver 주입 *(blocked on 15-02, 15-07, 15-10, 15-11)*
- [x] 15-05-PLAN.md — 오프라인 평가(버전 고정 JSONL 정답셋, calibration/holdout 분리, 순서 교란, DB 증거 기록) *(blocked on 15-02, 15-11)*

**Wave 4**

- [x] 15-06-PLAN.md — 저장 확인 모달(D-11) + 원자적 저장 + lifecycle 기반 템플릿 재생성 *(blocked on 15-04, 15-07, 15-10)*

**Wave 5**

- [x] 15-08-PLAN.md — 그림자 계획(bucket별 합성 시나리오, after(), 샘플링·예산·회로 차단) + 저장 결정 로그 *(blocked on 15-04, 15-05, 15-06, 15-11)*

**Wave 6**

- [x] 15-09-PLAN.md — 전체 게이트: 스위트 + off 경로 무호출 테스트 + 브라우저 UAT + Code complete / Activation blocked 기록 *(Task 2 browser UAT pending)*

**UI hint**: yes
**Source**: Phase 4 BUG-01 (`.planning/phases/15-jev-ai/15-DESIGN-SOURCE-04-BUG-01.md`)에서 페이즈로 승격 (2026-09-22)
**Notes**: 단순 `parent_id IS NULL` 필터는 긴급 완화책일 뿐 최종 해결안이 아니다. Jev는 자유 형식 생성 모델이 아니라 서버가 제공한 불투명 후보 키 중 계획을 고르는 결정 계층이며, Gemini는 확정된 템플릿으로 생성한다. 확신도가 낮으면 `clarify`로 전환하고, 폴더·템플릿 판단 실패 시에만 문서화된 안전 기본값을 추천한다. 운영 전 100~300건 정답셋 평가, 후보 순서 교란 평가, 그림자 계획, 템플릿 생성 비교를 수행한다.

### Phase 16: 스튜디오 작업 흐름 확장 (BYOK 요약 · 설정 문서 AI · 파일 업로드 · 모바일)

> **재개 표시 (2026-10-12)** — 청사진 갭으로 완료 취소: 검증 gaps_found·모바일 탭/설정 허브 결정 충돌. 갭 목록·이어갈 단계(discuss/research/plan)는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`의 Phase 16 절.

**Goal**: 작가가 계정 설정에서 BYOK 등록 현황을 바로 확인하고, 회차뿐 아니라 설정 문서에서도 같은 AI 대화창을 쓰며, 로컬에서 작업한 .md/.txt를 한 번에 웹으로 옮기되(저장·대화 첨부·Jev 자동 분류), Jev의 제안은 기존 트리 위에서 드래그앤드롭으로 고치고 승인한 뒤에만 저장되며, 스튜디오를 모바일 세로 화면에서도 쓸 수 있다.
**Depends on**: Phase 10 (BYOK 키 관리), Phase 15 (Jev 결정 계층 · 폴더 재검증), Phase 04.1 (KB 폴더 트리)
**Requirements**: STUDIO-01, STUDIO-02, STUDIO-03, STUDIO-04
**Success Criteria** (what must be TRUE):

  1. 작가가 `/account`에서 OpenAI·Anthropic·Gemini별 연결 상태와 키 끝 4자리를 보고, 관리 페이지로 이동할 수 있다
  2. 작가가 설정 문서 편집 화면에서 회차와 동일한 AI 패널로 대화하고, 현재 문서를 컨텍스트로 쓰며, 초안 삽입·문서 제안 저장이 동일하게 동작한다 (과금 원장 reason `kb:<nodeId>`)
  3. 작가가 .md/.txt를 최대 50개 선택해 카테고리 폴더에 일괄 저장하거나, 이번 대화에만(최대 5개) 첨부할 수 있다
  4. Jev 자동 분류를 고르면 기존 카테고리 트리 위에 제안 배치가 표시되고, 작가가 트리 안에서 드래그앤드롭으로 수정한 뒤 승인하면 그 배치대로 실제 폴더에 저장되며, 승인 전에는 아무것도 저장되지 않는다. 확신하지 못한 문서는 미분류로 남아 직접 배치해야 승인할 수 있다
  5. 승인 저장 시 서버가 `targetFolderId`를 소유자·작품·범위·카테고리·삭제 상태로 재검증하고 폴더 카테고리를 문서 카테고리로 쓰며, 폴더가 바뀌었으면 다른 폴더에 조용히 저장하지 않고 해당 파일을 실패로 보고한다
  6. 스튜디오(작품 사이드바·편집기·AI 패널·계정/설정 페이지)가 모바일 세로 화면에서 가로 스크롤 없이 쓸 수 있다

**Plans**: TBD. Implementation was outside the GSD plan flow; `16-SUMMARY.md` is a retrospective phase summary, not a completed PLAN. No execution plans are fabricated.
**UI hint**: yes
**Status**: Reopened (2026-10-12 청사진 갭; 최초 Complete 2026-10-02) — source implementation done; `tsc`/`eslint` clean, 신규 단위 테스트 4개 통과. 실제 Jev 연결·DB·브라우저·모바일 기기 검증 pending (see `16-VERIFICATION.md`).
**Notes**: 설정 문서 AI 채팅에서도 BYOK 모델 전송은 Phase 11 전까지 막혀 있다. 업로드 자동 분류는 Jev 활성화 게이트(AIDOC-04)와 별개로 Jev 연결만 있으면 동작하므로, 정책 검토 전 실제 작품 본문 전송 허용 여부를 결정해야 한다. 독자 화면·admin 모바일 대응은 범위 밖. 결정 기록: `.planning/phases/16-studio-workflow-upload/16-CONTEXT.md`.

Plans:

- [x] 16-01-PLAN.md — D-06 개정의 모바일 하단 탭을 위한 최소 셸과 가시성 계약을 만든다.
- [x] 16-02-PLAN.md — Phase 2의 공통 슬롯에 모바일 어댑터를 연결하고 기존 계약 검사 2개로 실제 호출부를 검증한다.
- [ ] 16-03-PLAN.md — 모바일 하단 탭 구현 후 기존 Phase 16의 partial/blocked 갭과 실기기 검증을 한 번에 재실행한다.

### Phase 17: 버그 수정 통합 (Phase 16 UAT 갭 + 누적 미해결 버그)

**Goal**: Phase 16 브라우저 UAT에서 나온 갭과 Phase 4·8·15에 흩어진 미해결 버그를 한 phase로 모아, AI 응답 잘림/소진 안내의 정확성, 문서 재생성·저장 정합성, 업로드 다이얼로그 UI 경고, 재시도 모델 반영, 테스트·린트 기준선을 정리한다. 수정은 각 버그의 원인 phase `bugs/` 문서(`/bug-plan` → `/bug-execute` → `/bug-complete`)로 추적한다.
**Depends on**: Phase 16 (UAT 갭 출처), Phase 15 (BUG-03·04), Phase 8 (BUG-04)
**Requirements**: BUGFIX-01, BUGFIX-02, BUGFIX-03, BUGFIX-04, BUGFIX-05
**Success Criteria** (what must be TRUE):

  1. 지갑 잔액이 충분한데 요청당 출력 상한이나 thinking 토큰 소진으로 응답이 잘린 경우 "토큰이 모두 소진됐어요" 안내가 나오지 않고, 원인별로 올바른 문구가 나온다 (잔액 캡 vs 요청당 상한)
  2. 템플릿 재생성 후 저장해도 문서 이름이 바뀌지 않고(Phase 15 BUG-04), 템플릿 카테고리 폴더 관련 남은 UAT 항목(BUG-03)이 닫힌다
  3. 업로드 다이얼로그가 콘솔 경고(Base UI Select uncontrolled→controlled) 없이 동작하고 브라우저 기본 파일 입력 문구가 시각적으로 노출되지 않는다
  4. AI 패널 "다시 시도"가 현재 선택된 모델로 재전송된다 (확인 후 필요 시 수정)
  5. `npx tsc --noEmit`·`eslint`가 깨끗하고, 전체 `vitest` 실패의 원인이 분류되어 환경 요인(supabaseUrl env 등)과 실제 결함이 분리된다

**Plans**: TBD (`/gsd:plan-phase 17`로 분할)
**UI hint**: yes
**Source**: Phase 16 UAT 갭 4건 (`.planning/phases/16-studio-workflow-upload/16-UAT.md`) + Phase 8 BUG-04, Phase 15 BUG-03·04, Phase 8 기록의 eslint·테스트 기준선 이슈
**Notes**: 범위·분류·진행 기준은 `17-CONTEXT.md`. Phase 8 BUG-04(thinking 토큰 정책)는 2026-10-08 결정 완료(단계 A 먼저, 후보 4는 관측 후).

### Phase 18: 세계수 (셀프 가지 · 연표 · 세계수 보기)

**Goal**: 작가가 자기 작품의 세계관(설정집)을 복제해 If 가지·확장 가지 작품을 연재하고, 세계관 연표에 작품을 배치하며, 독자가 작품 상세의 `세계관` 탭에서 세계수(본가지·잔가지·열매)를 본다. 첫 버전은 **셀프 가지만** 다루고 스토어 구매 연동(WTREE-11~13)은 스토어 보류 해제 후로 미룬다.
**Depends on**: Phase 2 (설정집 KB), Phase 3 (독자 작품 상세·세계관 탭·독자 지표). 스포일러 잠금 확장(WTREE-09)은 READ-06 Lore 위키 phase와 함께 별도 처리.
**Requirements**: WTREE-01, WTREE-02, WTREE-03, WTREE-04, WTREE-05, WTREE-06, WTREE-07, WTREE-08, WTREE-10
**Success Criteria** (what must be TRUE):

  1. 작가가 세계관마다 연표(시대 구간 필수·연도 선택)를 만들고 작품을 배치하며, 같은 시기 작품을 `동시 진행`으로 표시한다. 잔가지는 분기 시점까지 본가지 연표를 이어받아(수정 불가) 이후 구간만 독립 편집하고 선택 메모를 적을 수 있다
  2. 작가가 `이 세계관에서 가지 치기`로 If 가지(설정 1개 이상 수정·삭제·추가) 또는 확장 가지(새 설정 1개 이상 추가, 기존 수정·삭제 불가)를 확정할 수 있고, 변경 0건이면 확정이 막힌다. 확정한 가지는 스냅샷으로 고정되고 원작 변경은 알림만 간다
  3. 독자는 작품 상세 `세계관` 탭의 `세계수` 보기(모바일 포함)에서 본가지·잔가지·열매를 시간순으로 보고 항목을 눌러 상세를 본다. 작가는 스튜디오 세계관 공개 설정에서 편집하며, 큰 화면용 단독 화면이 있다
  4. 부모 작품은 발행 회차·설정 문서 기준을 채워야 가지를 칠 수 있고, 독자에게는 발행된 작품만 세계수에 보이며 비공개로 돌린 부모는 위치만 암시되는 부러진 가지로 표시되고 작가 본인·관리자에게는 전체가 보인다
  5. 가지 굵기·열매 크기는 근접도와 독자 지표(작가 본인 조회 제외)로 계산되고, 하위 가지가 있는 가지·작품은 삭제할 수 없으며 비공개는 하위로 전파되지 않는다

**Plans**: TBD (`/gsd:plan-phase 18`로 분할)
**UI hint**: yes
**Source**: `.planning/design/WORLD-TREE.md`(규칙 1~17), 목업 보드 40~43(`.planning/design/mockups/project/`)
**Notes**: 근접도·크기 산식의 세부 계수는 phase 계획에서 정한다. 요구사항 WTREE-09(스포일러 잠금 가지 확장)·WTREE-11~13(스토어 편입·환불·운영 검토)은 이 phase 범위가 아니다. UI 계약 초안: `.planning/phases/18-world-tree/18-UI-SPEC.md`(checker 검증 전). 목업은 보드 40~43.

### Phase 19: 작가용 작품 홈 디자인 (`/studio/[workId]`)

**Goal**: 작가가 `/studio/[workId]`에서 작품의 현황과 다음 할 일을 한눈에 보고 각 작업 화면으로 이동할 수 있다. 현재는 제목·시놉시스·밑줄 링크 3개뿐이다.
**Depends on**: Phase 2 (스튜디오 코어)
**Requirements**: WORKHOME-01, WORKHOME-02, WORKHOME-03, WORKHOME-04, WORKHOME-05, WORKHOME-06, WORKHOME-07
**Success Criteria** (what must be TRUE):

  1. 작가가 작품 홈에서 전체 회차·공개·미공개를 한눈에 본다
  2. 첫 연재를 마칠 때까지 4단계 가이드가, 마친 뒤에는 4개 바로가기 카드가 보인다
  3. 새 작품(회차 0개)은 가이드만 크게 보이고 현황은 숨는다
  4. 모바일 `집필` 탭에서 가로 스크롤 없이 같은 내용을 쓸 수 있다
  5. 17-07 트리 사이드바 구조는 그대로다

**Plans**: 4 plans (19-01 홈 상태 계산, 19-02 홈 화면, 19-03 사이드바 빈 문구, 19-04 회귀·실화면 검증)
**UI hint**: yes
**Source**: Phase 17 세션이 사용자 요청으로 분리한 항목(Phase 17 범위 밖). 현재 상태·제안 범위는 `phase17-handover-author-work-home-phase.md`.
**Notes**: UI phase라 UI-SPEC 승인만으로 끝내지 않고 예시 목업 Artifact 제공까지가 완료 조건이다(CLAUDE.md).

## 구현 목표 (phase 없음)

- **설정 문서 변경분만 출력 (토큰 절감)**: 현재 재생성은 문서 전체를 다시 쓴다([document-regenerate.ts](../lib/ai/document-regenerate.ts)). 목표는 AI가 바뀐 부분만 출력하고, 서버가 원문에 적용하도록 바꾸는 것이다. 성공 기준: 문서 수정 1건의 출력 토큰이 문서 전체 길이가 아니라 변경 분량에 비례한다. 근거·산정 가정은 `.planning/business/토큰단가-산정.md`(작성 예정)에 정리한다. 대략 월 AI 원가를 절반 가까이 낮출 것으로 추정한다(추정치, 실측 전).
- ✅ **(2026-12-14 반영, master 병합 `prelaunch-fixes`: 10→7, 충전 묶음 불변, AI 차감 약 1.43배)** **AI 호출 토큰 차감 환산값 조정**: 충전 묶음(100토큰 1,000원, 550토큰 5,000원)의 순매출이 AI 원가 환산값(1토큰 = 10원)보다 낮아 AI 사용분에서 손실이 난다. `lib/ai/cost.ts`의 `KRW_PER_WALLET_TOKEN`을 10에서 7로 낮춰(2026-10-27 확정) 같은 AI 호출에 토큰을 더 차감한다. 충전 묶음 가격 인상은 대안이다. 환산값 변경 시 관련 테스트·화면 문구를 함께 고친다. 근거는 `.planning/business/토큰단가-산정.md` 8-10.

## 미배정 청사진 영역 — 2026-11-13 전부 배정됨

청사진에 확정돼 있으나 ID·phase가 없던 영역은 2026-11-13에 모두 배정했다. 범위 결정(최소 플랫폼형 + 작가 허브를 v1.1, 나머지를 v1.2 후보)과 근거는 `.planning/gaps/2026-11-13-unassigned-areas-scope.md`.

| 영역 | 배정 |
|---|---|
| 완독 데이터 | Phase 26 (RDATA-01~04) |
| 검색 | Phase 27 (SEARCH-01~04) |
| 작가 페이지 | Phase 28 (APAGE-01~03) |
| 댓글 · 댓글 신고 | Phase 29 (CMT-01~06) |
| 작가 허브 (대시보드 · 경제 관리 · 정산 · 설정 허브) | Phase 30~32 (HUB-01~09) |
| 결제 확장 (대여 · 정주행) | Phase 33 (RENT-01~05, v1.2) |
| 결제 확장 (구독 · 결제 내역) | Phase 34 (SUB-01~04, v1.2) |
| 관리자 확장 | Phase 35 (ADMIN-06~08, v1.2) |
| 세계관 공개 설정 · Lore 위키 | Phase 36 (LORE-01~03, WTREE-09, v1.2) |
| 에셋 스토어 | Phase 37 (STORE-01~05, WTREE-11~13 해제, v1.2) |

## Launch Gate (법무) — phase 아님

코드 phase와 별도로, **서비스 공개 전** 충족해야 하는 조건이다. 어떤 phase의 완료 여부와도 독립이며, 모든 항목이 끝나기 전에는 공개 출시를 하지 않는다 (베타·내부 테스트는 제외).

**Requirements**: LEGAL-01, LEGAL-02, LEGAL-03, LEGAL-04 (`REQUIREMENTS.md` 출시 게이트 절)
**Source**: `.planning/business/이용약관_저작권리스크_대응안.md`, `변호사_자문_필요사항.md`
**Status**: Not started — 약관은 초안, 변호사 자문 전. 자문은 약관 게시 전 1회(대응안 §5 결정).
**Success Criteria**:

  1. 변호사 자문 결과로 약관 초안의 미확정 값이 모두 확정·게시된다
  2. 법령 사실 확인 표의 불일치 항목이 원문 대조로 해소된다
  3. AI기본법 생성형 AI 고지 의무가 검토되고 필요 시 반영된다
  4. BYOK 개인정보 국외 이전 고지가 처리방침에 반영된다

**Notes**: Phase 5(실결제)·Phase 6(작가 정산)·BYOK(Phase 11)는 약관 조항 7(정산 보류·상계)·10④와 직접 얽힌다. 이 phase들의 **실사용자 공개 전**에 자문을 마치는 것이 안전하다. 외부 대기열(변호사)이라 Toss 심사처럼 일찍 시작할수록 좋다.

### Phase 20: 최종 모바일 실기기 확인 (Phase 17 UAT 이월: M8 파일 선택, M9 터치 이동, A4 실기기)

**Goal:** [To be planned]

**이관 항목:** Phase 3 독자 뷰어 실제 터치 입력(03-19, 2026-12-22 사용자 결정: 탭 토글·선택 드래그·목차·설정 팝오버·스크롤 진도를 실제 iOS Safari·Android Chrome에서 확인)
**Requirements**: TBD
**Depends on:** Phase 19
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd:plan-phase 20 to break down)

### Phase 21: 독자용 연재 목록 (무료·유료 연재, 서브 행 필터)

**Goal:** 독자가 헤더의 무료연재·유료연재 탭에서 연재 목록 화면으로 이동해 서브 행(전체·신작·인기·완결)으로 작품을 거를 수 있다. 신작은 연재 시작일 기준, 인기는 현행 인기 점수 기준이며, 카드에 NEW·완결 라벨과 가격 문구를 보이고, 조건에 맞는 작품이 없으면 `필터 초기화` 안내를 보인다. 헤더 서브 행의 해당 항목(`lib/reader/navigation.ts`의 `href: null`)이 이 화면으로 연결된다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 19번.
**Requirements**: LIST-01, LIST-02, LIST-03, LIST-04
**Depends on:** Phase 3 (독자 코어 · 헤더 서브 행). 완독률 기반 인기 정렬은 완독 데이터 산출 phase 전까지 현행 인기 점수로 대체
**Plans:** 4 plans

Plans:
- [x] 21-01-PLAN.md — 독자 연재 목록의 조회 계약과 순수 판정을 TDD로 만든다.
- [x] 21-02-PLAN.md — 작품 연재 상태 저장 경로와 작가 설정 UI를 마련한다.
- [x] 21-03-PLAN.md — Phase 21·22·23이 함께 쓸 세 가지 표시 컴포넌트를 구현한다.
- [x] 21-04-PLAN.md — 공개 연재 목록 경로와 헤더 탐색을 연결하고 전체 Phase 21을 검증한다.

### Phase 22: 독자용 내서재 (이어 읽기 · 선호작 · 알림 구독 · 소장함)

**Goal:** 독자가 헤더의 내서재 탭에서 서브 행 4종(이어 읽기·선호작·알림 구독·소장함)을 탭으로 쓰는 내서재 화면을 본다. 이어 읽기는 진도 바와 기록 삭제, 선호작은 정렬 3종과 `새 회차` 배지, 알림 구독은 작품 알림 스위치, 소장함은 소유 상태 필터를 제공한다. 비로그인·빈 상태는 화면 안 안내와 다음 행동 버튼으로 처리한다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 18번.
**Requirements**: LIB-01, LIB-02, LIB-03, LIB-04, LIB-05
**Depends on:** Phase 21 (목록 구조), Phase 3 (독자 진도·선호작·구독), Phase 6 (소장함의 구매 상태), Phase 28 (작가 알림 스위치 — 구독 조회·토글 API. 22 실행은 28 병합 뒤)
**Migration:** 0061 배정(2026-11-18, `work_subscriptions` 알림 여부·`reading_progress` 숨김 표시, 한 파일로 묶어도 됨)
**Plans:** 7/7 plans complete (master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14))

**Status (2026-12-14):** Code complete — 사용자 검증 끝. plan은 Codex `gpt-6-sol` planner + sonnet checker(블로커 0, 경고 3건 반영), 실행 22-01 opus·22-02~06 sonnet, 교차 리뷰 Gemini(agy) 블로커 0. 0061(작품 알림 켜짐 플래그·이어 읽기 숨김, OAuth 경계) 일회용 DB만. unit 132·DB library 12/12·통합 10/10·tsc 0·webpack 빌드 통과, 테스트 계정 브라우저 UAT 10/11(나머지 1개 `새 회차` 배지는 DB 테스트로 대신). 남은 것: 소장함 `전체`에 대여 만료 작품이 '소장중 회차 0개'로 보임(Phase 33), 작가 알림 스위치 후 구독자 수 조회 실패 시 화면만 되돌아감(Phase 28 `toggleAuthorSubscription`), 전체 lint는 Phase 28 테스트 경고 1건으로 실패, 다크 모드·움직임 줄이기·키보드 포커스·정지 계정 화면·24개 초과 더보기 미확인, 작가 구독 변환 코드 사본(Phase 28과 중복), 공용 `navigation.ts`(23과 충돌 확인)·read-boundary 카탈로그(23·29 객체 미등록)

**Status (2026-11-18):** discuss(`22-CONTEXT.md` D-01~D-09)·UI-SPEC(checker 승인, 목업 Artifact) 완료, 사용자 검증 끝. 산출물은 브랜치 `claude/phase22-my-shelf-161f84`(`2a27757`·`beaebdc`)에 있었고 2026-11-18 master에 병합(`bcb4428`). 소장함 대여 필터·팝업은 Phase 33으로 미룸.

Plans:
- [x] 22-01-PLAN.md — 0061 작품 알림 플래그·이어 읽기 숨김·DB 보안 경계
- [x] 22-02-PLAN.md — 이어 읽기 조회·숨김·다시 읽으면 복귀
- [x] 22-03-PLAN.md — 선호작 정렬·`새 회차` 배지·소장함 소유 상태
- [x] 22-04-PLAN.md — 작품 알림 끄면 행 유지·Phase 28 작가 구독 재사용
- [x] 22-05-PLAN.md — 내서재 헤더·공통 화면·이어 읽기·선호작 탭
- [x] 22-06-PLAN.md — 알림 구독 탭(작품·작가)·소장함 탭
- [x] 22-07-PLAN.md — 전체 검증·브라우저 UAT

### Phase 23: 독자용 랭킹 목록 (주간 랭킹 · 루키 쿼터존 · 명예의 전당 · 완결작)

**Goal:** 독자가 홈의 `더보기 ›`와 헤더 랭킹 탭에서 랭킹 목록 화면으로 이동해 서브 행(주간 랭킹·루키 쿼터존·명예의 전당·완결작)을 보고, 장르 칩·정렬·기간·연재 선택과 순위 그리드(순위 숫자 표시, 모바일 3열)를 쓸 수 있다. 순위와 배지는 Phase 26 완독 데이터로 매긴다(2026-11-18 discuss에서 변경 — 이전 문구 '현행 인기 점수 유지'는 폐기). 배지는 `연독률 N%`이고, 도달 독자 5명 미만인 작품은 배지와 순위에서 뺀다. 루키 쿼터존과 명예의 전당은 실제 데이터가 없으면 준비 안내 셸로 둔다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 7·8번.
**Requirements**: RANK-01, RANK-02, RANK-03, RANK-04
**Depends on:** Phase 21 (공통 목록 구조), Phase 3 (랭킹 점수·홈 섹션), Phase 26 (완독·연독 지표 — 공유 DB에 0053~0056이 적용돼야 순위가 의미를 가진다)
**Migration:** 0062 배정(2026-11-18, 랭킹 스냅샷·예약 작업)
**Plans:** 6/6 plans complete (master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소))

**Status (2026-12-14):** Code complete — 사용자 검증 끝. plan은 Codex `gpt-6-sol` planner + sonnet checker(2회차 통과, 결정 16/16), 실행 23-01 opus·23-02~04 sonnet, 교차 검토 Codex `gpt-6-sol`. 0062(스냅샷 테이블 2개 `oauth_browser_only`, 공개 필명 RPC `ranking_public_pen_names` 가드) 일회용 DB만, 랭킹 DB 9/9·unit 467·tsc 0. 사용자 결정: 표본 충분하나 연독률 null이면 순위 제외, 홈 주간 슬라이더 유지(더보기 3개만), 0051 무의존(0052~0056 필요). 공유 DB 적용 후 pg_cron `0 15 * * 0`(월 0시 KST) 등록은 사용자 몫(`23-USER-SETUP.md`). 남은 것: Phase 21 `profiles(pen_name)` 임베드 필명 미표시·관계 모호 오류(bug-plan 필요), read-boundary 카탈로그 Phase 29와 같은 줄 충돌(병합 시 수동), 공용 파일 `navigation.ts`·`reader-header-frame.tsx`·`app/page.tsx`·`list-filter-bar.tsx` 변경, `reach_reference=50` 베타 가정값.

**Status (2026-11-18):** discuss 완료(`23-CONTEXT.md`·`23-DISCUSSION-LOG.md`, 사용자 반영 승인), UI-SPEC 작성·checker 통과(BLOCK 0·FLAG 4, FLAG는 plan에서 흡수; 사용자 최종 승인 기록은 없음)와 목업 Artifact 4판 발행. 산출물은 브랜치 `claude/phase23-ranking-eed36d`(`64e5a4b`)에 있었고 2026-11-18 master에 병합(`671b54e`), phase 세션은 종료. 남은 일: plan, 공유 DB pg_cron 활성화와 월요일 0시 스케줄 등록(사용자 몫), 종합 점수 독자 수 보정식·홈 슬라이더 스냅샷 전환(plan에서 결정), 21·22와 `navigation.ts` 병합 순서 확인.

Plans:
- [x] 23-01-PLAN.md — 0062 순위 스냅샷·기간별 지표·갱신 함수·MCP 경계, pg_cron 안내
- [x] 23-02-PLAN.md — 랭킹 URL 정규화·스냅샷 읽기(100위 상한, 24개씩)
- [x] 23-03-PLAN.md — 헤더 랭킹 탭·서브 행 4개·홈 더보기 3곳·필터 바 확장
- [x] 23-04-PLAN.md — `/ranking` 화면·순위 숫자·배지·빈 상태·명예의 전당 안내
- [x] 23-05-PLAN.md — 일회용 DB 0062 적용·DB·정적·타입 검증
- [x] 23-06-PLAN.md — 데스크톱·375px 사람 확인

### Phase 24: 이메일 가입 · 비밀번호 로그인 (소셜 로그인과 병행)

**Goal:** 사용자가 이메일·비밀번호로 가입(인증 메일 필수)하고 로그인·로그아웃·비밀번호 재설정을 할 수 있다. 같은 이메일의 소셜 계정과는 자동 연결하지 않고 "이미 가입된 이메일"로 안내한다. 가입 시 `handle_new_user`로 프로필·지갑이 생기고, 소프트 삭제 계정은 소셜 경로와 같은 정책으로 막는다. 결정(2026-11-11): 인증 메일 필수 · 재설정 포함 · 자동 연결 없음. 추가로 본인 확인(카카오·구글 연결 또는 번호 인증)이 없는 계정은 랭킹 입력 지표(조회·완독)를 새로 집계하지 않고 유료 회차를 발행할 수 없다(마이그레이션 0051, 공유 DB 적용은 사용자가 직접).
**Requirements**: AUTH-04, AUTH-05, AUTH-06, AUTH-07, AUTH-08
**Depends on:** Phase 1 (인증 기반). 운영 적용은 Supabase Auth의 Email provider 허용·SMTP 설정을 사용자가 켠 뒤.
**Status:** Code complete — 구현·단위 테스트 완료(`lib/auth/email-password.ts`, `lib/auth/password-actions.ts`, `/signup`, `/auth/forgot-password`, `/auth/reset-password`). 일회용 DB는 내장 SMTP 제한으로 메일 가입 end-to-end 미검증.

### Phase 25: 본인 확인 수단 연결 (소셜 연결 화면 — 번호 인증은 미룸)

**Goal:** 이메일로만 가입한 사용자가 카카오·구글 연결로 본인 확인을 마쳐 Phase 24의 유료 발행 차단·랭킹 집계 제외를 풀 수 있다. 번호(SMS) 인증은 2026-12-15 사용자 결정으로 미뤘다(SMS 공급자 결정 뒤 별도 phase). `user_is_verified`(0051)는 이미 휴대폰 확인 여부를 본다.
**Requirements**: AUTH-09, AUTH-10, AUTH-11
**Depends on:** Phase 24
**Plans:** 3/3 plans complete

**Status (2026-12-15):** Discussed + UI-SPEC approved — 사용자 검증 끝. 산출물 `25-CONTEXT.md`·`25-UI-SPEC.md`(ui-checker 6/6)·목업 https://claude.ai/artifact/Hn2HjaqNYeGf21mB8XPqhr, 브랜치 `refs/heads/claude/phase25-verify-d4885f`(2026-12-15 master 병합). `/account`의 '본인 확인' 섹션을 독립 부품으로 만들어 Phase 32 허브(`/settings/account`)로 옮길 수 있게 한다. **0051 적용 조건:** 이 phase 배포 + 공유 Supabase에서 `linkIdentity` 동작(Auth Manual linking 허용) 확인. 남은 결정: SMS 공급자(솔라피·Twilio), research에서 탈퇴(soft delete) 뒤 같은 소셜 재연결 가능 여부(D-11).

**Plan (2026-12-15):** 사용자 검증 끝. PLAN 3개(2 wave), 브랜치 `refs/heads/claude/phase25-plan-4fdf1d`(HEAD `7cac407`, 2026-12-15 master 병합). RESEARCH·VALIDATION 포함, 마이그레이션 없음(0063 미사용). D-11 확정: 탈퇴하면 연결 기록이 지워져 같은 소셜 재연결 가능. 32의 `/account` → `/settings/account` 리다이렉트는 `next`·`identity`·`identity_error`·`provider` 쿼리와 해시를 보존해야 함. 실행 순서는 30 → 31 → 32로 고정.

**Execute (2026-12-21):** Code complete — 사용자 검증 끝(총괄 세션에서 "검증 끝"). 브랜치 `refs/heads/claude/phase25-exec-45ecb0`(HEAD `be647c3`) → 2026-12-21 master 병합(`b6d7b29`, 사용자 지시 "병합해", 충돌 없음, tsc 0), 3/3 SUMMARY. 수동 확인은 공유 DB에서 사용자와 총괄이 진행(`25-VALIDATION.md`): Manual Linking(처음 꺼져 있어 사용자가 켬)·provider·이메일 계정 구글 연결 왕복·already_linked(카카오·구글)·탈퇴 후 재연결(D-11)·상태 2/3·미확인 작가 유료 잠금 PASS, 취소(항목 5)는 사용자 결정으로 생략. 0051 공유 DB 적용은 여전히 배포 뒤. 확인 중 사용자의 구글 가입 UAT 계정이 탈퇴됨(BYOK 키·`UAT 테스트 작품` 소멸) — 그 구글 identity는 이제 테스트 계정 `p25-uat-1221@novelscript.test`에 연결.

Plans:
- [x] 25-01-PLAN.md — wave 1: 서버 인증 판정과 소셜 연결 OAuth 복귀 계약
- [x] 25-02-PLAN.md — wave 2: `/account` 본인 확인 섹션(독립 부품)과 카카오·구글 연결 시작
- [x] 25-03-PLAN.md — wave 2: 미확인 작가의 회차 발행 유료 선택 잠금·본인 확인 경로

### Phase 26: 독자 읽기 진도 · 완독 데이터 (스크롤 진도 · 완독 판정 · 완독률 · 연독률)

**Goal:** 독자의 스크롤 진도가 회차별로 저장·복귀되고, 사람이 읽는 속도 기준을 넘긴 완독만 인정되며, 작품별 완독률·연독률과 회차 내 이탈 구간이 산출된다. 작가 본인과 본인 확인이 없는 계정의 기록은 제외한다. 이 지표는 작가 대시보드(Phase 30)·랭킹(Phase 23의 배지)·연재 목록 인기 정렬(Phase 21)·세계수 굵기(WTREE-08)의 기반이다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 읽기 진도 규칙(속도 기준 값은 미정 — plan에서 상수로 확정).
**Milestone:** v1.1
**Requirements**: RDATA-01, RDATA-02, RDATA-03, RDATA-04
**Depends on:** Phase 3 (뷰어·읽기 진행 `progress.ts`), Phase 24 (본인 확인 `user_is_verified`)
**UI hint**: no (DB·집계 중심, 뷰어 동작만 변경)
**Plans:** 3 plans

Plans:
- [x] 26-01-PLAN.md — 기존 회차별 진도 저장·복귀와 완독 경계를 회귀 테스트로 고정하고, 완독 기준을 DB 단일 원본으로 옮긴다.
- [x] 26-02-PLAN.md — RDATA-03의 작품 요약과 회차별 완독률·연독률을 실시간 SQL RPC로 제공한다.
- [x] 26-03-PLAN.md — 회차 내 이탈 분포를 실시간 RPC로 제공하고 세 집계 응답의 소비자 타입을 고정한다.

### Phase 27: 독자 검색 (작품 · 태그 · 작가, 최근·추천 검색어)

**Goal:** 독자가 헤더 검색창에서 작품·태그·작가를 검색하고 전체·작품·태그·작가 탭으로 결과를 본다. 자동완성은 없고, 검색창을 누르면 최근 검색어(개별·전체 삭제)와 추천 검색어(운영 선정 + 인기, 비율은 운영 설정값)를 분리해 보여준다. 결과 없음은 안내와 다음 행동 버튼. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 검색 결과(21번 보드).
**Milestone:** v1.1
**Requirements**: SEARCH-01, SEARCH-02, SEARCH-03, SEARCH-04
**Depends on:** Phase 3 (헤더·작품 상세). 작가 결과 이동은 Phase 28
**UI hint**: yes
**Plans:** 6/6 plans complete (master 병합 `f03c55f`, 2026-12-13)

Plans:
- [x] 27-01-PLAN.md — 검색 데이터와 공개 조회의 보안 경계를 DB에서 확정한다.
- [x] 27-02-PLAN.md — 검색 입력과 DB 결과 사이의 서버 계약을 만든다.
- [x] 27-03-PLAN.md — 데스크톱·모바일 헤더에 검색 진입과 최근·추천 패널을 연결한다.
- [x] 27-04-PLAN.md — 검색 결과 4탭과 태그 필터, 상태별 안내를 완성한다.
- [x] 27-05-PLAN.md — Phase 21이 신설한 작품 설정 화면(`/studio/[workId]/settings`)에 검색 태그 입력(`WorkTagsField`)을 붙인다.
- [x] 27-06-PLAN.md — 관리자가 독자 추천 검색어를 운영할 수 있게 한다.

### Phase 28: 작가 페이지 · 작가 알림 구독

**Goal:** 독자가 작가 프로필과 공개 작품 그리드를 보고 `작가 알림 구독`을 켜고 끌 수 있다. 작품 상세의 작가 이름과 검색 결과(Phase 27)에서 진입한다. 구독 상태 저장까지가 범위이며 전달 채널은 정의하지 않는다. 내서재 `알림 구독` 탭(Phase 22)의 작가 스위치와 연결된다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 작가 페이지(22번 보드).
**Milestone:** v1.1
**Requirements**: APAGE-01, APAGE-02, APAGE-03
**Depends on:** Phase 3 (작품 상세·알림 구독 모델). Phase 22(내서재 알림 구독 탭)는 28의 구독 조회·토글 API를 소비하는 쪽이다

**Status (2026-11-18):** 4/4 plan 코드 완료, 사용자 지시로 '로그인 상태 UAT 미검증'으로 보고. 남은 이슈: 구독자 수 재조회만 실패하면 `ok:false`(화면·DB 어긋남 가능), 로그인 사용자 구독 상태 조회 실패 시 공개 정보까지 가림, `loadAuthorPageData`가 서버 액션 파일에서 export돼 공개 엔드포인트(공개 데이터라 위험 낮음), 인기 점수 .5 경계 반올림 차이. Phase 29와 공유하는 `lib/works/actions.ts`에는 파일 끝 19줄(`PublicWorkAuthor`, `getPublicWorkAuthor()`)만 추가.
**UI hint**: yes
**Plans:** 4 plans

Plans:
- [x] 28-01-PLAN.md — 작가 페이지와 알림 구독의 DB 계약을 먼저 만든다.
- [x] 28-02-PLAN.md — 작가 공개 조회와 개인 구독 API를 타입이 분명한 라이브러리로 제공한다.
- [x] 28-03-PLAN.md — 승인된 UI 계약대로 작가 페이지, 구독 동작, 작품 상세 진입 링크를 만든다.
- [x] 28-04-PLAN.md — 작가 페이지 전체 경로와 Phase 22 소비 계약을 검증한다.

### Phase 29: 댓글 · 댓글 신고 처리

**Goal:** 독자·작가가 회차 댓글 창에서 댓글·답글·좋아요를 쓰고, 수정은 본인만·삭제는 본인 또는 관리자만 한다. 신고(사유 4종)를 접수하고 관리자 `댓글 신고` 탭에서 댓글 숨김·경고·댓글 정지(1·7·30일·영구)·계정 정지·기각을 처리한다. 작품 단위 댓글 허용 스위치를 둔다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 댓글 신고·답글, 댓글 권한 규칙(11~13번 보드). 제재 이력 탭은 Phase 35.
**Milestone:** v1.1
**Requirements**: CMT-01, CMT-02, CMT-03, CMT-04, CMT-05, CMT-06
**Depends on:** Phase 7 (신고 큐·조치), Phase 3 (뷰어 하단 바), Phase 24 (본인 확인)
**UI hint**: yes
**Plans:** 9/9 plans complete (master 병합(`97fd7b2`, 2026-12-14))

**Status (2026-12-14):** Code complete — 사용자 검증 끝. plan은 실행 전 master 대조로 최소 수정(`edc864c`: 새 테이블 `oauth_browser_only`·definer 가드, 재정의 기준 0001·0006·0008·0039, 스튜디오 `SETTINGS_SECTIONS`). 0059·0060 일회용 DB만. unit 3975·tsc·eslint 0, Phase 29 통합 13/13, 브라우저 UAT(데스크톱·375/390px·200% 확대·다크·관리자 두 탭 stale·댓글/계정 정지 화면) 통과. UAT 중 BUG-01(관리자 신고 상세가 client 모듈 값 import로 렌더링 실패) 수정(`fixed/29-01`)·재발 방지 검사 `tests/admin/server-client-boundary.test.ts`, 관찰 O1~O3 개선. 남은 것: 실제 스크린리더 낭독 미확인(영구 정지 화면은 2026-12-14 브라우저 통과), O4 계정 정지가 운영 알림 배너에 안 나옴(Phase 7 설계), 받아들인 경고(좋아요순 커서 누락 가능성·신고 500건 상한), UI 목업 Artifact는 2026-11-13 발행본 있음. 0059가 `handle_new_user()` EXECUTE를 회수해 read-boundary 카탈로그에서 빠짐.

Plans:
- [x] 29-01-PLAN.md — 회차 댓글의 신뢰 가능한 DB 경계와 계정·작품 필드를 만든다.
- [x] 29-02-PLAN.md — 댓글 신고·관리자 조치의 DB 원천을 구축한다.
- [x] 29-03-PLAN.md — 독자 댓글의 조회와 모든 서버 액션 계약을 만든다.
- [x] 29-04-PLAN.md — 뷰어 하단 바의 댓글 경험을 완성한다.
- [x] 29-05-PLAN.md — 댓글 신고 관리자의 서버 계약을 구축한다.
- [x] 29-06-PLAN.md — 관리자 `댓글 신고` 탭과 조치 화면을 제공한다.
- [x] 29-07-PLAN.md — 작품별 댓글 허용 스위치를 스튜디오 `/studio/[workId]/settings`에 놓는다(21-02 완료 및 Phase 28 병합에 의존, Phase 29 wave 2).
- [x] 29-08-PLAN.md — 댓글 조치 결과를 작성자에게 알린다.
- [x] 29-09-PLAN.md — Phase 29의 종단 동작과 기존 기능 무회귀를 검증한다.

### Phase 30: 작가 대시보드 (작품 카드 · 완독률 · 이탈 구간)

**Goal:** 작가가 대시보드에서 작품 카드 그리드와 선택 작품의 KPI 4개(연독률·평균 완독률·누적 조회·선호작), 회차별 완독률·회차 내 이탈 구간 그래프를 보고, 경제 관리 요약과 이번 달 크레딧을 확인한다. Phase 19 작품 홈과 역할을 나눈다(대시보드 = 작품 목록·통계, 작품 홈 = 작품 하나의 시작 화면). 설계 근거: `design/UI-DESIGN-BACKLOG.md` 작가 대시보드(26번 보드).
**Milestone:** v1.1
**Requirements**: HUB-01, HUB-02, HUB-03
**Depends on:** Phase 26 (완독 데이터), Phase 19 (작품 홈)
**UI hint**: yes
**Plans:** 7/7 plans complete

**Status (2026-12-15):** Discussed + UI-SPEC approved — 사용자 검증 끝. 산출물 `30-CONTEXT.md`(D-01~D-16)·`30-DISCUSSION-LOG.md`·`30-UI-SPEC.md`(ui-checker 6/6)·목업 https://claude.ai/artifact/J22VqM5gJT7CkgynN8dvM1, 브랜치 `refs/heads/claude/phase30-dashboard-0736bf`(HEAD `ce12062`, 2026-12-15 master 병합). 경로 `/studio/dashboard` 신설(기존 `/studio` 작품 목록 유지), 통계는 Phase 26 RPC 전체 기간 누적, 이번 달 작가 크레딧은 계정 합계, 31·32 링크는 경로 상수 한 곳(화면 없으면 `준비 중`), 작품 0개여도 오른쪽 경제 관리·크레딧 카드 유지. plan 때 작가 전용 집계 RPC 마이그레이션(선호작 수·이번 달 크레딧 — `work_bookmarks`·`order_items` RLS) 필요, 31의 `lib/economy/summary.ts`·크레딧 집계 정의(환불·KST 월 경계·대여)와 공유 여부를 맞춘다. BYOK 링크는 32 결정에 따라 `/settings/writer/ai`로 맞춘다(30 CONTEXT는 `/studio/settings/ai-providers` — 32가 리다이렉트하므로 동작은 같음).

**Plan (2026-12-15):** 사용자 검증 끝. PLAN 7개(4 wave), 브랜치 `refs/heads/claude/phase30-plan-e3d138`(HEAD `d75e280`, 2026-12-15 master 병합). 마이그레이션 0064(선호작 수 RPC). 공용 계약 소유: `lib/economy/summary.ts`의 `getEconomySummary`(잔액 = `getAiWalletStatus`, 작가 크레딧 = 본인 원장 `CONTENT_SALE` KST 기간 순합계·환불 음수 차감), 경로 모듈 `lib/studio/dashboard-routes.ts`(`DASHBOARD_ROUTES`·`resolveDashboardLink`). 실행 순서는 30 → 31 → 32로 고정.

**Execute (2026-12-16):** Code complete — 사용자 검증 끝("검증 끝", "반영해"). 브랜치 `refs/heads/claude/phase30-exec-a2138c`(HEAD `d4ff5b2`, master 병합(`3764bef`, 2026-12-17)). 7/7 SUMMARY. unit 4306·DB(일회용) 19파일 238/238·정적 OAuth 경계 5/5·tsc·eslint 0, 30-01·02·04 Gemini 리뷰 PASS, 브라우저 1440px·390px 사용자 확인. 0064는 일회용 DB만(공유 DB 미적용). plan 뒤 추가: BYOK 버튼은 32 전까지 기존 `/studio/settings/ai-providers`(`BYOK_LEGACY_HREF`·`resolveByokLink`, 32 인계 노트 `phase30-byok-link-2026-12-15.md`), 완독률 그래프 회차 버튼을 점 아래 칸에 맞춤(C안), DB 테스트가 `TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF`도 일회용 ref로 받음(`.env.disposable` 수정 불필요). 남은 것: 작품 0개·목록 오류·스켈레톤 화면은 테스트로만 확인, worktree에서 Turbopack 심볼릭 링크 오류(`--webpack`으로 확인).

Plans:
- [x] 30-01-PLAN.md — wave 1: 0064 선호작 수 RPC
- [x] 30-02-PLAN.md — wave 1: 공용 경제 요약 모듈 `getEconomySummary`
- [x] 30-03-PLAN.md — wave 1: 상태 칩·표본 문구·그래프 수학 순수 함수
- [x] 30-04-PLAN.md — wave 2: 작품 목록·선택 작품 통계·이탈 데이터 읽기
- [x] 30-05-PLAN.md — wave 3: 통계 두 모드·최대 하락 표시
- [x] 30-06-PLAN.md — wave 3: 작품 카드 그리드·빈/실패 상태
- [x] 30-07-PLAN.md — wave 4: `/studio/dashboard` 연결·경로 모듈

### Phase 31: 작가 경제 관리 · 정산 화면

**Goal:** 작가가 경제 관리 상세에서 기간별 소모·충전·작품별/모델별 소모를 보고 거래 내역을 CSV로 내려받으며, 정산·수익 화면에서 작품·회차별 크레딧을 확인한다. 90/10 잠정 배너를 보이고 현금 환전은 지원하지 않는다. 대여 건수는 Phase 33 전까지 0. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 경제 관리 상세·작가 정산·수익(27·28번 보드).
**Milestone:** v1.1
**Requirements**: HUB-04, HUB-05, HUB-06
**Depends on:** Phase 30 (대시보드 진입), Phase 6 (작가 정산 DB), Phase 11 (AI 사용 기록)
**UI hint**: yes
**Plans:** 4/4 plans complete

**Status (2026-12-15):** Discussed + UI-SPEC approved — 사용자 검증 끝. 산출물 `31-CONTEXT.md`(D-01~D-20)·`31-DISCUSSION-LOG.md`·`31-UI-SPEC.md`(ui-checker 통과)·목업 https://claude.ai/artifact/P7MPvp268FxWQWwRh2vV5z, 브랜치 `refs/heads/claude/phase31-economy-67a85e`(HEAD `2af6dee`, 2026-12-15 master 병합). 주소 `/studio/economy`·`/studio/earnings`, 빵부스러기 → `/studio/dashboard`(30), 32 지갑 `/settings/wallet`에서 진입. 대시보드 요약 숫자는 31 소유 `lib/economy/summary.ts`를 30이 재사용. plan 때 회차별 정산용 SECURITY DEFINER 읽기 RPC 마이그레이션 필요(`order_items` RLS, `mcp_reject_oauth_caller` 가드, 번호는 0063~ 중 30·32와 조율). AI 이미지 생성·대여·환불은 후속 phase.

**Plan (2026-12-15):** 사용자 검증 끝. PLAN 4개(4 wave(직렬)), 브랜치 `refs/heads/claude/phase31-plan-b2b192`(HEAD `6eed230`, 2026-12-15 master 병합). 마이그레이션 0065(`author_settlement_breakdown` SECURITY DEFINER RPC, `mcp_reject_oauth_caller` 가드, 회차 미귀속·환불 차감 줄 포함). 30의 `getEconomySummary`에 `spendThisPeriod`·`topUpThisPeriod`를 더하고 기간은 `this_month`·`7d`·`30d`·`all`. 30 실행 뒤에 실행. 실행 순서는 30 → 31 → 32로 고정.

**Execute (2026-12-16):** Code complete — 사용자 검증 끝("검증 끝, 보고해"). 브랜치 `refs/heads/claude/phase31-exec-1f6fc0`(HEAD `b776763`, Phase 30 브랜치 `d4ff5b2` 위에 쌓음, master 병합(`3764bef`, 2026-12-17)). 4/4 SUMMARY. unit 4,390·tsc·eslint 통과, 일회용 DB 32/32(정산 12·read-boundary 20, RPC 합계 = 원장 SQL = `getEconomySummary`), 브라우저 점검(360~1024px, 기간·필터·CSV 4종·더보기·오류 복구·독자 403·구매자 정보/원화 없음) 통과 — 점검에서 화면 문제 3건 수정(`4e7c428`). 0065는 일회용 DB만(공유 DB 미적용). economy·earnings 플래그 켬, 프로필 메뉴에 `경제 관리`·`정산·수익`. 추가 `b776763`: 프로필 메뉴 팝오버가 이동 뒤에도 열려 있던 기존 문제 수정(`account-panel.tsx`). 남은 것: REFUNDED 주문 크레딧 귀속 → Phase 34, 대여 값 → Phase 33(지금 0·준비 중), 정산 더보기 버튼은 시드가 50묶음 미만이라 라우트·unit으로만 확인.

Plans:
- [x] 31-01-PLAN.md — wave 1: KST 기간·지갑 집계·0065 정산 RPC·CSV 계약
- [x] 31-02-PLAN.md — wave 2: 경제 관리 상세(`/studio/economy`)·거래 표·CSV
- [x] 31-03-PLAN.md — wave 3: 정산·수익(`/studio/earnings`) 작품·회차별 화면·CSV
- [x] 31-04-PLAN.md — wave 4: 작가 메뉴 연결·일회용 DB 사람 확인

### Phase 32: 통합 설정 허브 (계정 · AI · 작품)

**Goal:** 좌 메뉴로 계정(공통) / 작가(작가 전용: 프로필·AI·작품) 섹션을 묶는 설정 허브를 만들고, 작가 이름·소개 편집과 새 작품 기본값(`댓글 허용`)을 둔다. 기존 `/account`와 Phase 16 D-01 결정(`/account` 요약+링크)과의 충돌은 discuss에서 정리한다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 통합 설정 허브(29번 보드).
**Milestone:** v1.1
**Requirements**: HUB-07, HUB-08, HUB-09
**Depends on:** Phase 10·16 (AI 설정·계정 요약), Phase 31 (지갑·정산 링크)
**UI hint**: yes
**Plans:** 10/10 plans complete

**Status (2026-12-15):** Discussed + UI-SPEC approved — 사용자 검증 끝. 산출물 `32-CONTEXT.md`(D-14 메뉴 재편 포함)·`32-DISCUSSION-LOG.md`·`32-UI-SPEC.md`(ui-checker 6/6, D-14 뒤 재검증은 메뉴·주소만 바뀌어 생략)·목업 https://claude.ai/artifact/3YoUEifZ8HJXtgJi9Tf92m, 브랜치 `refs/heads/claude/phase32-settings-93db96`(HEAD `0c0b880`, 2026-12-15 master 병합). 허브 `/settings`(`/settings/account`·`/settings/wallet`·`/settings/writer/*`), `/account`·`/studio/settings/ai-providers`·`/studio/settings/mcp-connections`는 리다이렉트. AI 키는 독자에게 보이지 않음(`/account` BYOK 요약 카드 삭제). 작가 이름 14일에 1번(`pen_name_set_at`). 작품별 기본 가격은 만들지 않음(플랫폼 고정). 25 본인 확인 버튼·31 정산 링크는 해당 phase 병합 전까지 숨김. plan 때 마이그레이션(새 작품 기본값 저장 위치, 필명 14일 가드) 필요.

**Plan (2026-12-15):** 사용자 검증 끝. PLAN 10개(4 wave), 브랜치 `refs/heads/claude/phase32-plan-9ede35`(HEAD `aed5283`, 2026-12-15 master 병합). 마이그레이션 0066(`profiles.default_comments_enabled`·필명 14일 제한 트리거, 32-01과 32-04는 함께 배포). 30·31의 `getEconomySummary`(지갑 누적 크레딧 = `period: 'all'`, 이번 달 소모 = `spendThisPeriod`)와 `dashboard-routes`를 재사용하고 32-07이 `writerAi` 플래그를 켠다. 31 실행 뒤에 실행. 실행 순서는 30 → 31 → 32로 고정.

**Execute (2026-12-17):** Code complete — 사용자 검증 끝(총괄 세션에서 "검증 끝"). 브랜치 `refs/heads/claude/phase32-exec-284060`(HEAD `a6bc56e`, 31 브랜치 `b776763` 위에 쌓음, master 병합(`3764bef`, 2026-12-17)). 10/10 SUMMARY. unit 4465·tsc 통과, 일회용 DB 51/51(0066·read-boundary·탈퇴·작가 전환), 옛 주소(`/account`·`/studio/settings/ai-providers`·`/studio/settings/mcp-connections`)는 리다이렉트 3곳 외 코드에 없음. lint는 Phase 28 `tests/author/subscriptions.test.ts:30` 미사용 `_table` 경고 1건으로 실패(기존). 0066 일회용 DB만. 화면 확인 중 수정: 첫 진입 제목 포커스(`ca83be0`), AI 키 화면 하단 커넥터 링크 제거(`60fa9ea`, 사용자 요청), 스크롤 시 왼쪽 메뉴 사라짐(`57e9faa`). **배포 주의:** 0066과 32-04 코드는 함께 배포(`pen_name_set_at` 권한 회수). 남은 것: 25 병합 시 본인 확인 버튼 노출·복귀 경로 `/settings/account`, 지갑 결제 수단 Toss 고정·취소됨 미표시·로딩 스켈레톤 없음(계획과 차이), 다크 모드·200%·스위치 저장 실패 미확인, 로그인 리다이렉트가 해시를 버림(로그인 쪽).

Plans:
- [x] 32-01-PLAN.md — wave 1: 0066 댓글 기본값·필명 14일 가드
- [x] 32-02-PLAN.md — wave 1: 설정 셸·작가 경계
- [x] 32-03-PLAN.md — wave 2: 계정 공통 화면·탈퇴 확인
- [x] 32-04-PLAN.md — wave 2: 작가 프로필 편집
- [x] 32-05-PLAN.md — wave 2: 지갑 요약
- [x] 32-06-PLAN.md — wave 2: 새 작품 기본값·작품 설정 진입
- [x] 32-07-PLAN.md — wave 2: AI 기능 허브 재배치
- [x] 32-08-PLAN.md — wave 3: 옛 `/account` 링크·리다이렉트·25 복귀 경로
- [x] 32-09-PLAN.md — wave 3: 옛 AI 설정 링크 → `/settings/writer/ai`
- [x] 32-10-PLAN.md — wave 4: 자동 검증·사람 최종 확인

### Phase 33: 소장 · 대여 · 정주행 (Phase 6 확장)

**Goal:** 유료 회차에서 소장/대여 선택 팝업, 대여중·대여 만료 표시, 뷰어 정주행 자동 결제, 독자 계정 설정(닉네임 14일 제한·자동 결제 방식)을 제공하고 작가 정산이 대여를 포함한다. 대여 기간은 기존 `entitlements.expires_at`·`can_view`가 처리하므로 스키마 변경이 필요 없다. 설계 근거: 뷰어 결제·대여 상태 표시·독자 계정 설정(9~15번 보드). `06-CONTEXT`가 대여를 후속으로 뺀 결정을 이 phase가 푼다.
**Milestone:** v1.2
**Requirements**: RENT-01, RENT-02, RENT-03, RENT-04, RENT-05
**Depends on:** Phase 6, Phase 5 (실결제), Phase 22 (소장함 필터)
**UI hint**: yes
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd:plan-phase 33 to break down)

### Phase 34: 구독 플랜 · 결제 내역 · 영수증 · 환불

**Goal:** 구독 플랜 3종(무료·Pro·BYOK 플랜, 값은 임시)의 시작·해지·결제 실패 처리와, 결제 내역·영수증·환불 요청 화면을 만든다. 정기결제(빌링) 인프라가 선행이다(PAY-04 승격). 환불 기준은 LEGAL 게이트 결과를 따른다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 구독 플랜·결제 내역(35번 보드).
**Milestone:** v1.2
**Requirements**: SUB-01, SUB-02, SUB-03, SUB-04
**Depends on:** Phase 5 (Toss 실결제), Launch Gate (환불·약관), Phase 32 (설정 허브 결제 내역 링크)
**UI hint**: yes
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd:plan-phase 34 to break down)

### Phase 35: 관리자 확장 (제재 이력 · 조기 해제 · 정산 보류)

**Goal:** 관리자 제재 이력 탭(사용자별 타임라인), 제재 조기 해제·기간 변경(DB `lift`만 있고 호출부 없음)과 해제 알림, 정산 보류·상계 규칙을 구현한다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 관리자 탭 구조(13·31~33번 보드).
**Milestone:** v1.2
**Requirements**: ADMIN-06, ADMIN-07, ADMIN-08
**Depends on:** Phase 7, Phase 29 (댓글 정지 포함 제재), Launch Gate (정산 보류 약관)
**UI hint**: yes
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd:plan-phase 35 to break down)

### Phase 36: Lore 위키 · 세계관 공개 설정 · AI 시각화 에셋

**Goal:** 작가가 설정 문서별 공개·등장 회차·세부 항목 잠금을 정하고 AI 시각화 이미지를 관리하며, 독자가 진도 이후 항목이 가려진 세계관 탭을 본다. 세계수의 스포일러 잠금(WTREE-09)이 함께 확장된다. Phase 18이 만든 최소 세계관 공개 설정을 확장한다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 세계관 탭·세계관 공개 설정(9·10·25번 보드).
**Milestone:** v1.2
**Requirements**: LORE-01, LORE-02, LORE-03, WTREE-09
**Depends on:** Phase 18 (세계수·최소 공개 설정), Phase 26 (독자 진도)
**UI hint**: yes
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd:plan-phase 36 to break down)

### Phase 37: 에셋 스토어 · 판매자 대시보드

**Goal:** 세계관·문체 프롬프트·템플릿을 통째로 사고파는 스토어(메인·상세·장바구니·구매 완료)와 판매자 대시보드, 구매 세계관 편입(세계수 가지 연결, WTREE-11~13)을 만든다. 현재 REQUIREMENTS Out of Scope였던 항목을 v1.2에서 범위 안으로 옮긴다. 설계 근거: `design/UI-DESIGN-BACKLOG.md` 에셋 스토어(36~39번 보드). 환불·저작권은 LEGAL 게이트 확인이 선행.
**Milestone:** v1.2
**Requirements**: STORE-01, STORE-02, STORE-03, STORE-04, STORE-05 (+ WTREE-11, WTREE-12, WTREE-13 해제)
**Depends on:** Phase 18, Phase 5·6 (결제·정산), Phase 29·35 (신고·제재), Launch Gate
**UI hint**: yes
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd:plan-phase 37 to break down)

### Phase 38: 설정 동기화 큐 (문서 링크 그래프 · 회차 저장 시 변경 감지 · 연결 문서 수정 제안 인박스)

**Goal:** 연재가 진행되며 바뀐 설정(인물의 사망·관계 변화·소속 이동 등)이 설정 문서에 반영되지 않고 남는 일을 줄인다. 회차를 저장·발행할 때 이번 회차에서 바뀐 설정을 찾아, 직접 바뀐 문서에는 수정안을, `@`·`[[ ]]`로 연결된 문서에는 "확인 필요" 할 일을 인박스에 올리고 작가가 수락·거절한다. AI가 설정 문서를 직접 고치지는 않는다.
**Requirements**: TBD
**Depends on:** Phase 14 (리뷰 큐·`mcp_kb_proposals`·패치 형식 `edits[]`·전역 인박스를 재사용). Phase 25와는 무관.
**Plans:** 0 plans
**UI hint**: yes

Plans:
- [ ] TBD (`/gsd:discuss-phase 38`부터 — 정책 결정이 여러 개라 plan 전에 discuss가 필요하다)

**Notes** (2026-11-16 대화에서 나온 출발점 — discuss에서 확정한다):
- **자동 수정은 하지 않는다.** Phase 14의 "AI는 제안하고 작가가 결정한다 · 기존 본문은 조용히 바뀌지 않는다"를 앱 내 AI에도 그대로 적용한다. 앱 내 AI의 수정안도 Phase 14와 같은 큐로 들어간다.
- **선행 작업 — 문서 링크 그래프.** 본문의 `[[ ]]`는 현재 일반 텍스트로 취급되고(`lib/ai/prompt.ts` `assembleUserContent` 주석) 문서 간 링크를 저장하는 테이블은 2026-11-16 검색에서 찾지 못했다(마이그레이션 전수 확인은 아님 — research에서 재확인). 문서 저장 시 `@`·`[[ ]]`를 추출해 링크를 저장하는 작업이 먼저다.
- **비용 원칙.** 영향 범위 계산은 링크 조회만으로 한다(AI 호출 없음). 수정안은 직접 바뀐 문서에만 미리 만들고, 연결 문서는 표시만 해 두었다가 작가가 항목을 열 때 만든다. 작가가 누르지 않은 연쇄 호출은 없다.
- **출발 권고(미확정):** 감지 시점은 대화 중이 아니라 회차 저장·발행 시, 링크는 직접 연결 1단계까지만, 발행된 회차는 수정 대상이 아니라 "어긋남" 표시만.
- **회차 요약과 같은 호출로 묶는다.** 회차 저장 시 한 번의 추출 호출로 "회차 요약 + 설정 변경 목록"을 함께 받는다. 회차 요약은 다음 회차 생성 시 앞 회차 맥락으로 붙여, 현재 회차 본문과 멘션 문서만 보는 한계(앞 회차를 모름)를 줄인다.
- **discuss에서 정할 것:** 추출 호출의 비용 부담 주체(지갑 차감 / 서비스 부담 / BYOK), 감지 시점, 링크 단계 수, 일괄 수락 범위, 요약·변경 목록의 저장 위치와 보존 기간, `mcp_kb_proposals` 재사용 시 출처(source) 표기.
- **관련:** 대화 기록 축약·대화 요약은 `.planning/quick/261116-h1c-chat-history-dedupe/`에서 따로 다룬다. 요약 생성 코드는 공유할 수 있다.

---

## Progress

**Execution Order:**
**v1.0 track:** 1 → 2 → 3 → 4 → 04.1 → 5 → 6 → 7
**v1.1 track:** 8 → 9 → 10 → 11 → [하드 경계] → 12 → 13 → 14 → 15 → 16 → 17 → 18 (이후 19~25는 번호 순서와 무관하게 의존 관계로 진행). **v1.1 확장 의존 순서:** 26 → {27, 28} → 29 → 30 → 31 → 32 (21~23은 26과 독립, 28은 22의 작가 알림 스위치보다 먼저). **v1.2 후보:** 33~37 — v1.0 잔여 Phase 5/6/7과는 독립적인 트랙으로 진행한다

**Parallel track (outside phase sequence):** Toss Payments merchant application + 사업자등록 should start no later than Phase 1's kickoff — external review commonly runs ~2+ weeks and should not become the launch-blocking critical path by starting late.

**상태 용어 (2026-10-04 통일):**

- **Complete** — 코드 완료 + 해당 phase 검증 통과.
- **Complete (… pending)** — 코드는 끝났으나 괄호의 검증(live·브라우저·UAT)이 남음. 체크박스 `[x]`는 이 경우도 포함한다.
- **Code complete (activation blocked)** — 코드 완료, 외부 조건(정책 검토·평가·키)이 풀려야 운영 활성화 (Phase 15).
- **Reopened** — 완료됐던 phase가 청사진 필수 기능 누락으로 완료 취소됨. 기존 구현·검증은 유효하고 논의·research·plan을 이어간다. 근거·이어갈 단계는 `.planning/gaps/2026-10-12-blueprint-reconcile.md`. 체크박스는 `[ ]`.
- **Planned** — 계획·검증 완료, 실행 전. **In progress / Not started** — 문자 그대로.

검증 대기 항목의 상세는 STATE.md Pending Todos와 `.planning/gaps/` 점검 문서에 둔다.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Wallet Infrastructure | 5/5 | Complete   | 2026-08-29 |
| 2. Studio Core (Writer Loop, No AI) | 13/13 | Complete (재개 보완 02-07~13 완료) | 2026-10-19 (보완), 2026-08-29 (최초) |
| 3. Reader Core (Reading Loop, No Payment) | 20/20 | Complete — 03-19 사용자 승인·03-20 재판정(2026-12-22, `03-REOPEN-UAT.md`). 실제 터치 기기 확인은 Phase 20으로 이관. READ-09 Superseded | 2026-12-22 |
| 4. AI Gateway (Mention-Based Generation) | 12/12 | Complete — 사용자 승인(2026-12-22). 04-12 PASS(실제 키·실DB·브라우저), BUG-05·06 fixed, 0026 공유 DB 적용(2026-11-05) | 2026-12-22 (보완), 2026-08-30 (최초) |
| 04.1. 사용자 정의 폴더 기능 (KB 커스텀 폴더 + 회차 폴더 트리) | 5/5 | Complete    | 2026-08-31 |
| 5. Real Payment Integration | 8/8 | Complete — 05-07 Toss 테스트 키·샌드박스 흐름 사용자 확인(2026-12-13). 05-03~06·05-08 완료(0027 공유 DB 적용 2026-11-05) | 2026-12-13 |
| 6. Paid Chapter Unlock | n/a (outside GSD) | Reopened — 대여·정주행·소장함 미구현(정산 화면은 2026-12-15 Phase 31로 이관, 정산 DB 동시성·E2E 검증은 여기 남음)(기존 소장·90/10은 유효, E2E 대기); discuss (이전: Complete (live-DB/E2E verification pending)) | 2026-10-01 (최초) |
| 7. Admin Moderation Surface | 15/15 | Complete — 07-15 사용자 승인(2026-12-22, 일회용 DB 78/78·브라우저, BUG-10·11 fixed). 2026-10-12 재개 보완 07-08~14 완료(0029 공유 DB 적용 2026-11-05) | 2026-12-22 (보완), 2026-09-17 (최초) |
| 8. 프로바이더 어댑터 기반 · 멱등 차감 수정 | 9/9 | Complete (BUG-03 빌드 실패는 07-03으로 수정) | 2026-09-18 |
| 9. OpenAI · Anthropic 어댑터 + 제공자별 단가 | 6/6 | Complete (라이브 키·브라우저 UAT 통과; Gemini 라이브는 Phase 4 UAT) | 2026-09-29 |
| 10. BYOK 키 등록 · 검증 · 관리 + 모델 피커 배지 | 11/11 | Complete — 사용자 승인(2026-12-22). 10-10 PASS(일회용 DB 61/61·브라우저), BUG-01·02 fixed. 남은 것: 실제 제공자 라이브 프로브 재실행(사용자) | 2026-12-22 (보완), 2026-09-30 (최초) |
| 11. BYOK 호출 경로 · 사용 기록 · 실패 UX | 13/13 | Complete — 사용자 승인(2026-12-22). 11-08·11-12 PASS, BUG-05·06 fixed, 실패 안내를 우리 쪽/키 쪽으로 구분(`41f9398`). 0030 공유 DB 적용(2026-11-05). 남은 것: 실제 벤더 오류 응답은 가짜 제공자로만 확인 | 2026-12-22 |
| 12. MCP OAuth 기반 · 연결/해제 | 6/6 | Complete — 12-06 Task 2 #3~#6·#10은 Phase 13 세션(`13-VALIDATION.md`), #7(동의 화면 상태)·#8(375px·접근성)·#9(1시간 후 refresh 회전·재호출)는 2026-12-13 Phase 14 인수 세션에서 PASS(사용자 판정, 근거 브랜치 `claude/phase14-accept-90de66`의 `14-09-SUMMARY.md`). 0037·0038 공유 DB 적용 2026-11-05 | 2026-12-13 |
| 13. MCP 읽기 도구 + 집필 컨텍스트 번들 | 6/6 | Complete (2026-11-03 master 병합 6d69b29) — 일회용 DB에서 실제 Claude 커스텀 커넥터 인수 통과(연결·읽기 전용 그룹 인식·항상 허용 후 읽기 도구 무확인 실행·본인 데이터만 반환·해제 후 차단). 성공 기준 4는 사용자 판정으로 충족(메모: 기본 승인 카드는 Claude 클라이언트 정책). 0037~0040 공유 DB 적용 2026-11-05(백업 없이, 테스트 데이터만 있음). 근거 `13-VALIDATION.md` | 2026-11-03 |
| 14. MCP 쓰기 도구 + 스튜디오 리뷰 큐 | 13/13 | Code complete — 14-09 수동 인수 사용자 판정 끝(2026-12-13), 후속 수정 브랜치 `claude/phase14-accept-90de66`(HEAD `a9130b6`) master 병합(`0d4f60e`, 2026-12-13), 병합 후 tsc 0·unit 3779/3779·일회용 DB read-boundary 20/20. 버그 5건 수정(`fixed/14-01~05`, 0045 `mcp_whoami`·0046 되돌리기 재대기, 공유 DB 적용 2026-12-13). VALIDATION Sign-Off pending(사이드 채팅 일부 미확인). 남은 것: 스크린리더는 접근성 트리·포커스·낭독 영역 기준 PASS(실제 음성 미청취, `a9130b6`; 관찰 3건 기록만: 체크박스 상태 이중 낭독·되돌리기 응답 대기 약 1초 포커스 body·앱 전체 문서 제목 "Create Next App"), 사이드 채팅 6회 상한·`empty_answer`·BYOK 경로 미확인, 5.14 다른 탭 에디터 덮어쓰기는 BUG 14-06으로 수정·master 병합(2026-12-14, 저장 시 기준 본문 비교·충돌 대화상자) | - |
| 15. Jev 선계획 기반 AI 문서 생성 · 저장 위치 선택 | 11/11 | Code complete (activation blocked) | 2026-09-27 |
| 16. 스튜디오 작업 흐름 확장 (BYOK 요약 · 설정 문서 AI · 파일 업로드 · 모바일) | 2/3 | Code complete — 16-03(브라우저 UAT, 수동) 대기. 16-01·02 완료(모바일 탭 연결), STUDIO-04 범위 충돌 미결 | - |
| 17. 버그 수정 통합 (Phase 16 UAT 갭 + 누적 미해결 버그) | 7/7 | Code complete — 수동 UAT(실키·실기기·E1·E2 등 `17-UAT.md` M1~M13) 대기. 코드 완료이며 검증 완료 아님 | - |
| 18. 세계수 (셀프 가지 · 연표 · 세계수 보기) | 13/14 | Code complete — 18-12(실DB·브라우저, 수동) 대기. 18-01~11·13·14 완료(0032~0036 공유 DB 적용 2026-11-05, 단위 테스트만 통과) | - |
| 19. 작가용 작품 홈 디자인 (`/studio/[workId]`) | 4/4 | Complete (사용자 실화면 UAT 2026-12-22) | 2026-11-01 |
| 20. 최종 모바일 실기기 확인 | 0/0 | Not planned | - |
| 21. 독자용 연재 목록 (무료·유료 연재, 서브 행 필터) | 4/4 | Complete — 0056 공유 DB 적용(2026-12-14). 브라우저 화면 사용자 확인(2026-12-22, 가격 문구·카드 높이 수정, BUG-01·02 fixed). SUMMARY 21-01~03은 21-04 색인. agy 구현·Claude 검수 | 2026-12-22 |
| 22. 독자용 내서재 (이어 읽기 · 선호작 · 알림 구독 · 소장함) | 7/7 | Complete — 사용자 검증 끝(2026-12-14), master 병합(`556fa0f`·테스트 데이터 수정 재병합, 2026-12-14). 0061 공유 DB 적용, UAT 10/11. 남은 것: 대여 만료 표시(33)·작가 알림 스위치 되돌림(28)·다크/키보드 미확인·`navigation.ts` 23과 충돌 확인 | 2026-12-14 |
| 23. 독자용 랭킹 목록 (주간 랭킹 · 루키 쿼터존 · 명예의 전당 · 완결작) | 6/6 | Complete — 사용자 검증 끝(2026-12-14), master 병합(`fb8d999`, 2026-12-14, 22와 공용 파일 충돌 4개 수동 해소). 0062 공유 DB 적용(랭킹 DB 9/9). 남은 것: Phase 21 필명 임베드 버그, read-boundary 카탈로그 29와 충돌, pg_cron 등록(사용자) | 2026-12-14 |
| 24. 이메일 가입 · 비밀번호 로그인 (+ 미인증 제한) | 0/0 | Code complete (GSD plan 없이 구현, 메일 가입 end-to-end 미검증) | - |
| 25. 본인 확인 수단 연결 (소셜 연결, 번호 인증 미룸) | 3/3 | Complete — 사용자 검증 끝(2026-12-21, 공유 DB 수동 확인 PASS·취소 생략), master 병합(2026-12-21 `b6d7b29`). 마이그레이션 없음, 0051 공유 DB는 배포 뒤 | 2026-12-21 |
| 26. 독자 읽기 진도 · 완독 데이터 (스크롤 진도 · 완독 판정 · 완독률 · 연독률) | 3/3 | Complete — DB 테스트 26/26(2026-11-17), 0053~0055 공유 DB 적용(2026-12-14). 2026-12-22 작품 상세 완독률·연독률을 `work_reading_metrics`에 연결(`8ae9d5d`, 독자 5명 미만이면 "집계 중"), 사용자 승인 | 2026-12-22 |
| 27. 독자 검색 (작품 · 태그 · 작가, 최근·추천 검색어) | 6/6 | Complete — 사용자 검증 끝(2026-12-12), master 병합(`f03c55f`, 후속 `08cc34a`, 2026-12-13). 0058 DB 11/11(후속에서 후보 작품만 점수 계산하도록 제자리 수정), 공유 DB 적용(2026-12-14). 후속에서 관리자 메뉴 이동(Phase 29 충돌 해소)·UI-SPEC 차이 3건·360px 관리자/스튜디오·태그 저장 실패 확인 완료. 남은 것: 검색어 남용 제한·점수 최댓값 집계 전체 스캔·작가 대표작 미표시·키보드/스크린리더 세부·20개 초과 더보기 미확인, `27-VERIFICATION.md` | 2026-12-12 |
| 28. 작가 페이지 · 작가 알림 구독 | 4/4 | Complete — 단위 63/63·DB 16/16, 0057 공유 DB 적용(2026-12-14). 로그인 UAT 1~4(구독 토글·본인 페이지·정지 계정·더보기) 2026-12-22 PASS(4번은 Phase 7 제재 점검 중 확인), 사용자 승인 | 2026-12-22 |
| 29. 댓글 · 댓글 신고 처리 | 9/9 | Complete — 사용자 검증 끝(2026-12-14), master 병합(`97fd7b2`, 2026-12-14). 0059·0060 공유 DB 적용, UAT 통과, BUG-01 수정. 남은 것: 스크린리더 낭독, O4 계정 정지 배너 (목업 Artifact는 2026-11-13 발행본) | 2026-12-14 |
| 30. 작가 대시보드 (작품 카드 · 완독률 · 이탈 구간) | 7/7 | Complete — 사용자 검증 끝(2026-12-16), 브랜치 `refs/heads/claude/phase30-exec-a2138c` master 병합(`3764bef`, 2026-12-17). 0064 공유 DB 적용 | 2026-12-16 |
| 31. 작가 경제 관리 · 정산 화면 | 4/4 | Complete — 사용자 검증 끝(2026-12-16), 브랜치 `refs/heads/claude/phase31-exec-1f6fc0` master 병합(`3764bef`, 2026-12-17). 0065 공유 DB 적용 | 2026-12-16 |
| 32. 통합 설정 허브 (계정 · AI · 작품) | 10/10 | Complete — 사용자 검증 끝(2026-12-17), 브랜치 `refs/heads/claude/phase32-exec-284060` master 병합(`3764bef`, 2026-12-17). 0066 공유 DB 적용 | 2026-12-17 |
| 33. 소장 · 대여 · 정주행 (Phase 6 확장) | 0/0 | Not planned (v1.2) | - |
| 34. 구독 플랜 · 결제 내역 · 영수증 · 환불 | 0/0 | Not planned (v1.2) | - |
| 35. 관리자 확장 (제재 이력 · 조기 해제 · 정산 보류) | 0/0 | Not planned (v1.2) | - |
| 36. Lore 위키 · 세계관 공개 설정 · AI 시각화 에셋 | 0/0 | Not planned (v1.2) | - |
| 37. 에셋 스토어 · 판매자 대시보드 | 0/0 | Not planned (v1.2) | - |
| 38. 설정 동기화 큐 (링크 그래프 · 변경 감지 · 수정 제안 인박스) | 0/0 | Not planned (discuss부터) | - |

**v1.1 병행 트랙 (페이즈 순서 밖):** OpenAI Organization Verification(정부 신분증 기반) + Anthropic 빌링·rate-limit tier 신청은 Phase 8 킥오프와 동시에 시작한다 — v1.0 Phase 5의 PG 심사와 구조적으로 동일한 외부 큐이며, STATE.md Blockers에 추적한다.

Plans:

- [x] 18-01-PLAN.md — 기존 KB를 재사용하는 세계수 데이터 계약·초안 격리 기반
- [x] 18-02-PLAN.md — 셀프 가지 초안·서버 diff·원자 확정·불변성
- [x] 18-03-PLAN.md — 분기 시점 연표 상속과 독립 배치 저장
- [x] 18-04-PLAN.md — 발행 기준 독자 투영·부러진 가지 stub·작가 조회 제외
- [x] 18-05-PLAN.md — 단일 임시 피드 지표 어댑터·근접도·굵기
- [x] 18-06-PLAN.md — 시간순 세계수 좌표·동시 진행·부러진 가지 레이아웃
- [x] 18-07-PLAN.md — 작가 세계수 조회·관리 RPC·세션 액션 경계
- [x] 18-08-PLAN.md — 기존 DnD·버튼으로 데스크톱 연표 편집 연결
- [x] 18-09-PLAN.md — 5단계 셀프 가지 흐름·최소 세계관 공개 설정
- [x] 18-10-PLAN.md — SVG 세계수·선택 상세·모바일 시트·목록 대체 보기
- [x] 18-11-PLAN.md — Phase 3 세계관 슬롯·단독 화면·작가 작품 홈 진입 연결
- [ ] 18-12-PLAN.md — 실DB·브라우저의 자격 게이트·부러진 가지 확정 정책 검증
- [x] 18-13-PLAN.md — 규칙 22 가지 치기 자격의 단일 상수·순수 평가·서버 SQL 정책 생성 계약을 TDD로 만든다.
- [x] 18-14-PLAN.md — 0032 기반 테이블 이후 0033에 자격 평가 DB와 공통 독자 공개 헬퍼를 독립 구현한다.
