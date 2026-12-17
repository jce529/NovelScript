---
phase: 32-settings-hub
plan: "06"
subsystem: settings
tags: [settings, writer, works, defaults]
requires: [32-01, 32-02]
provides: ["/settings/writer/works 화면", "새 작품 댓글 허용 기본값 저장"]
key-files:
  created:
    - app/settings/writer/works/page.tsx
    - app/settings/writer/works/actions.ts
    - components/settings/work-defaults.tsx
    - tests/settings/work-defaults.test.ts
    - tests/settings/works-page.test.ts
requirements: [HUB-09]
---

# Phase 32 Plan 06: 작품 기본값과 내 작품 Summary

`/settings/writer/works`에 새 작품 댓글 허용 기본값(즉시 저장 스위치)과 내 작품 목록(실제 제목·연재 상태·작품 설정 링크)을 구현했다.

## 구현

- `actions.ts`: `saveDefaultCommentsEnabledAction(enabled)`. `getWriterSettingsViewer()`로 세션·작가를 확인하고 `profiles.default_comments_enabled`만 갱신한다(0066 컬럼). 변경 뒤 DB 값을 반환하며 기존 작품의 `works.comments_enabled`는 건드리지 않는다.
- `work-defaults.tsx`: `{key,label,description,control}` 배열 기반 기본값 목록(현재 `댓글 허용` 1행). `role="switch"`, 44px 히트 영역, `켜짐/꺼짐` 텍스트, pending 중 스위치 비활성 + 스피너, 성공 시 서버 값으로 확정·성공 토스트, 실패 시 원래 값 복귀·실패 토스트. 상태 전이는 순수 컨트롤러(`createWorkDefaultsController`)로 분리해 테스트한다.
- `page.tsx`: 소유(owner_id)·미삭제(deleted_at) 작품을 수정일 최신순 최대 50개. 실제 `serial_status`('ongoing'→연재 중, 'completed'→완결) badge, `/studio/{id}/settings` 링크(링크 aria-label에 제목 포함). 0건이면 빈 상태 + `/studio/works/new` CTA, 50개 초과면 스튜디오 링크, 조회 실패면 오류 + 다시 시도 링크. `세계관 공개` 링크 없음. 셸 안 페이지라 SiteHeader·main·h1 없이 h2 카드부터 시작.

## 테스트

- `tests/settings/work-defaults.test.ts` 8개, `tests/settings/works-page.test.ts` 5개 통과(unit). `npx tsc --noEmit`, eslint 오류 없음.
- 실제 클릭·포커스·모바일 말줄임은 32-10 브라우저 점검 대상. 생성 시점 적용은 32-01 DB 테스트 소관(이번에 DB는 건드리지 않음).

## Deviations from Plan

1. **연재 상태 badge**: UI-SPEC의 `임시저장`/`휴재`는 `works_serial_status_check`(0056)가 허용하는 실제 값이 아니라 만들지 않았다. 값은 `ongoing`/`completed` 두 개만 매핑한다(스펙의 "값에 없는 상태는 만들지 않는다" 준수).
2. **로딩 skeleton 3개 미구현**: 페이지가 서버에서 한 번에 조회하며, `loading.tsx`는 허용 파일 범위 밖이라 추가하지 않았다. 필요하면 후속(32-10 또는 셸 단계)에서 `loading.tsx`로 보강한다.
3. **checkWriteAccess 미사용**: 기본값은 글쓰기 행위가 아닌 프로필 선호 설정이라 허브 공유 가드(`getWriterSettingsViewer`)만 사용했다.

## Commits

- e8c787b: feat(32-06): 새 작품 댓글 허용 기본값 스위치와 즉시 저장
- 788ce9c: feat(32-06): 내 작품 목록과 작품 설정 링크

## Self-Check: PASSED
