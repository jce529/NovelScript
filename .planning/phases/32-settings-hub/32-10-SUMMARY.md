---
phase: 32-settings-hub
plan: "10"
subsystem: settings
tags: [settings, verification, uat]
requires: [32-01, 32-02, 32-03, 32-04, 32-05, 32-06, 32-07, 32-08, 32-09]
provides: ["Phase 32 자동 검증 결과", "사용자 화면 확인(2026-12-17 '검증 끝')", "화면 확인 중 수정 3건"]
affects: [components/settings/settings-nav.tsx, app/settings/writer/ai/page.tsx]
key-files:
  created: []
  modified:
    - components/settings/settings-nav.tsx
    - app/settings/writer/ai/page.tsx
    - tests/settings/settings-shell.test.ts
    - tests/settings/ai-redirects.test.ts
requirements-completed: [HUB-07, HUB-08, HUB-09]
---

# Phase 32 Plan 10: 최종 검증 Summary

자동 회귀, 일회용 DB 테스트, 브라우저 점검을 마쳤다. 2026-12-17 사용자가 화면을 확인하고 "검증 끝"으로 승인했다.

## 자동 검증

- unit 전체(`npx vitest run --project unit`): 272 files, 4465 tests 통과. 화면 확인 중 수정 후 settings 테스트 72개 재통과.
- `npx tsc --noEmit`: 통과(수정마다 재실행).
- `npm run lint`: 경고 1건으로 max-warnings 0 실패. `tests/author/subscriptions.test.ts:30`의 미사용 `_table`이며 Phase 28(`ae9e47a`) 파일이라 Phase 32 범위 밖이다. 이번 phase에서 건드린 파일은 eslint 깨끗하다.
- DB 테스트(일회용 DB, 공유 ref 아님 확인 후, 0066 적용): settings-migration, read-boundary, account-deletion, writer-upgrade 51/51 통과.
- 감사: `/account` 및 구 AI 설정 경로가 기능 링크에 남아 있지 않다(`app/account/page.tsx` 리다이렉트 제외). `pen_name_set_at`·`comments_enabled`는 app/lib에서 읽기만 한다.
- `graphify update`는 하위 세션 규칙에 따라 총괄 세션 몫으로 남겼다.

## 브라우저 점검 (port 3100, 일회용 DB, 시드 독자·작가 계정)

- 독자 메뉴: 내 계정·지갑만 보이고 작가 시작 카드·닉네임 행이 있다. `/settings/writer`는 `/settings/account`로 보낸다.
- 리다이렉트: `/account?next=/works&identity=linked&foo=1#delete` → `/settings/account?next=%2Fworks&identity=linked#delete`. 구 AI providers 주소는 `saved=1`을 유지하고 `x`는 버린다. mcp-connections 주소는 `error`를 유지한다.
- 계정 탈퇴: 오타면 버튼 비활성, 앞뒤 공백이 있는 "탈퇴"면 활성. Esc 후 포커스가 '계정 탈퇴하기'로 돌아온다.
- 필명 변경: 확인 대화상자의 첫 포커스가 '취소'다. 저장 후 필드가 잠기고 14일 안내와 토스트가 나온다.
- 댓글 기본값 끔 → 새로 만든 작품이 '댓글 닫힘'.
- 375px: 가로 넘침 없음, 칩 메뉴 동작. 지갑 화면 렌더링 정상.
- 확인하지 못한 것: 다크 모드, 200% 확대, 스위치 저장 실패 상태.

## 화면 확인 중 수정

- `ca83be0` (32-02): Strict Mode가 마운트 effect를 두 번 실행해 첫 진입에도 제목에 포커스가 잡혔다. 첫 렌더 플래그 대신 직전 pathname 비교로 바꿨다.
- `60fa9ea` (32-07, 사용자 요청): AI 키 화면 하단의 'AI 커넥터 관리' 링크를 지웠다. 허브 메뉴에 이미 있다. 링크가 돌아오지 않게 테스트를 추가했다.
- `57e9faa` (32-02): 긴 화면에서 왼쪽 메뉴가 스크롤과 함께 사라졌다. 부모가 `md:items-start`라 nav 칸이 메뉴 높이만큼만 잡혔기 때문이다. `md:self-stretch`로 고쳤다.

## 남은 문제

- 0066과 32-04 코드는 같이 배포해야 한다. `pen_name_set_at` update 권한을 회수하므로 구 코드가 남은 상태에서 필명 저장이 실패한다.
- Phase 25 미병합: 본인 확인 버튼이 숨어 있다. 병합 시 돌아오는 경로를 `/settings/account`로 맞춰야 한다.
- 지갑·작품 화면의 계획 대비 차이: 결제 수단 Toss 고정, '취소됨' 미표시, 로딩 스켈레톤 없음.
- 위 lint 경고(기존 파일).
- dev 서버에서 커넥터 페이지가 한 번 404를 냈다가 파일을 건드리자 200이 됐다. 라우트 등록 문제로 보이며 코드 문제는 아니다.
- 로그인 리다이렉트가 해시(`#delete`)를 버린다. 로그인 동작이라 Phase 32 범위 밖이다.
