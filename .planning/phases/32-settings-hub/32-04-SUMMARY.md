---
phase: 32-settings-hub
plan: "04"
subsystem: settings
tags: [settings, writer, pen-name, profile]
requires: [32-01, 32-02]
provides: ["/settings/writer 작가 프로필", "saveWriterProfileAction", "upgradeToWriter의 pen_name_set_at 제거"]
affects: [app/settings/writer, lib/auth/writer.ts]
key-files:
  created:
    - app/settings/writer/page.tsx
    - app/settings/writer/actions.ts
    - app/settings/writer/ProfileForm.tsx
    - lib/settings/writer-profile.ts
    - tests/settings/writer-profile.test.ts
  modified:
    - lib/auth/writer.ts
    - tests/auth/writer-upgrade.test.ts
requirements-completed: [HUB-08]
---

# Phase 32 Plan 04: 작가 프로필 편집 Summary

32-01(0066)과 함께 배포해야 한다: 0066이 `pen_name_set_at` grant를 회수하고, 이 plan이 `upgradeToWriter`에서 그 값을 뺀다.

## 구현

- `lib/settings/writer-profile.ts`: 2~20자·소개 300자(D-07 상한 확정), `penNameLock`(336시간, 남은 일수 올림·최소 1, 24시간 미만은 `내일부터`), 잠금 안내 문구, DB 오류 매핑(23505 → `이미 사용 중인 필명입니다.`, `pen_name_change_too_soon` hint → `{n}일 뒤에 바꿀 수 있어요.`, 길이 → `2~20자로 입력해 주세요.`, 그 밖 → 저장 실패 문구).
- `saveWriterProfileAction`: `getWriterSettingsViewer()`(세션 user.id만, 독자는 리다이렉트), 소개 검증, 현재 이름과 다를 때만 이름 검증·`pen_name` 전송, `pen_name_set_at`은 보내지 않음(트리거 몫). 저장 뒤 `/settings/writer` revalidate, DB가 돌려준 이름·소개·시각 반환.
- `ProfileForm`: 이름 입력(44px, maxLength 20, 잠금 시 disabled + Lock 아이콘 + `aria-describedby` 안내), 소개 textarea(4줄, 300, 카운터), 변경이 있을 때만 `프로필 저장` 활성, pending `프로필 저장 중…`. 이름이 바뀌면 `작가 이름을 바꿀까요?` 대화상자(포커스 `취소`→닫히면 저장 버튼), 소개만이면 즉시 저장. 성공 토스트 후 서버 시각으로 즉시 잠금 전환, 실패 시 입력 유지·필드 오류(`role=alert`) 또는 토스트. 서버 렌더 시각을 prop으로 넘겨 하이드레이션 불일치 방지.
- `upgradeToWriter`: `pen_name_set_at` 전송 제거.

## 검증

- unit `tests/settings/writer-profile.test.ts` 13 passed(잠금 경계·문구, 검증, 오류 매핑, action: 세션·역할·소개만 저장·이름 변경 시만 전송·`pen_name_set_at` 미전송·사전 거절·23505/14일 매핑, 마크업: 카운터·잠금 aria-describedby·소개 편집 가능·대화상자 초기 미표시).
- DB `tests/auth/writer-upgrade.test.ts` 5/5(일회용 DB, ref 가드 추가, 로그인 세션으로 전환 — grant 회수 뒤에도 동작하고 시각은 DB가 기록).
- tsc·eslint 통과. 대화상자 포커스·pending은 32-10.

## Deviations from Plan

1. **[추가] `lib/settings/writer-profile.ts`** — 서버·클라이언트가 같은 규칙을 쓰도록 순수 함수 분리.
