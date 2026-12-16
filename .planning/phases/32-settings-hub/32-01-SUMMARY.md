---
phase: 32-settings-hub
plan: "01"
subsystem: database
tags: [migration, profiles, works, comments, pen-name]
requires: [0059-comments-foundation, 0028-account-deletion-purge]
provides: ["profiles.default_comments_enabled + works 댓글 기본값 트리거", "작가 이름 14일 변경 DB 가드"]
affects: [supabase/migrations/0066_settings_hub_defaults_pen_name_guard.sql]
key-files:
  created:
    - supabase/migrations/0066_settings_hub_defaults_pen_name_guard.sql
    - tests/settings/settings-migration.database.test.ts
requirements-completed: [HUB-08, HUB-09]
---

# Phase 32 Plan 01: 0066 댓글 기본값·작가 이름 14일 가드 Summary

새 작품 댓글 기본값과 작가 이름 14일 변경 제한을 DB에서 강제한다. 새 테이블·SECURITY DEFINER 함수 없음.

## 구현

- `profiles.default_comments_enabled boolean not null default true`, authenticated에 이 컬럼 UPDATE grant.
- `works_apply_comment_default` BEFORE INSERT 트리거(SECURITY INVOKER): 소유자 프로필(미삭제)의 값을 `comments_enabled`에 대입. 명시값도 덮어쓰고, 프로필이 없거나 삭제됐으면 true. `create_work`와 직접 INSERT 모두 지난다. 기존 작품은 건드리지 않는다.
- `profiles_guard_pen_name_change` BEFORE UPDATE 트리거(SECURITY INVOKER):
  - 탈퇴 정리(이름 null + `deleted_at` 기록, 0028 purge)는 맨 먼저 통과.
  - 앞뒤 공백(탭·줄바꿈·전각 공백) 정규화 → 같은 이름이면 `pen_name_set_at`을 OLD로 유지(직접 시각 변경도 무효).
  - 탈퇴 외 이름 비우기 거절(`pen_name_required`, 23514) — 비웠다 다시 정하는 14일 우회 차단.
  - 2~20자(`pen_name_invalid_length`, 23514), 작가 전환(OLD null)은 14일 검사 제외.
  - 14일 = 고정 336시간. 위반 시 `pen_name_change_too_soon`(P0001), hint = 다음 변경 가능 시각(UTC ISO, 초 단위 올림).
  - 변경이면 `pen_name_set_at := now()`.
- `pen_name_set_at` UPDATE grant를 public·anon·authenticated에서 회수. 트리거 함수 EXECUTE는 API 역할 전부에서 회수.

## 검증

- 일회용 DB(ref 검사 통과, 공유 `ymudwg` 아님)에만 적용. 공유 DB 미적용.
- `tests/settings/settings-migration.database.test.ts` 19/19: 생성 경로 기본값 on/off·기존 작품 불변·명시값 덮어쓰기·삭제 소유자 true·authenticated의 `comments_enabled` 직접 INSERT 42501·타인 기본값 수정 불가, 작가 전환·14일 미만 거절(hint 값 검증)·경계 이후 허용·동일 이름/소개만 저장 시 시각 유지·직접 시각 UPDATE 42501·대소문자만 변경 거절·공백 패딩 동일 이름·길이(비ASCII 공백 포함)·대소문자 무시 중복과 공백 패딩 중복 23505·탈퇴 외 비우기 거절·purge 허용, grant·트리거 함수 권한.
- `tests/mcp/read-boundary.database.test.ts` 20/20, `tests/mcp/migration-oauth-boundary.test.ts` 5/5 — 카탈로그 변경 불필요(새 definer 없음).

## 검증자 (Gemini 4 Neon high, agy `--mode plan`)

BLOCKER 1, WARNING 4, INFO 2. 반영: 앞뒤 공백 정규화(BLOCKER: `' 홍길동 '`으로 고유 인덱스·길이 우회), hint 초 단위 올림, 336시간 고정, 테스트 보강(대소문자 fixture 보장·hint 값·공백·직접 INSERT), purge 분기 순서, EXECUTE 회수 범위. 미반영 1건은 아래 이슈.

## Deviations from Plan

1. **[추가] 탈퇴 외 이름 비우기 거절** — 계획에 없던 우회 경로(null로 비운 뒤 작가 전환 경로로 재설정) 차단.
2. **[추가] 앞뒤 공백 정규화** — 검증자 BLOCKER.
3. 테스트 정리에서 create_work의 잠긴 폴더는 `session_replication_role = replica`로 지운다(`tests/helpers/proposals-db.ts`와 같은 방식).

## 남은 이슈

- **배포 순서**: 0066은 authenticated의 `pen_name_set_at` grant를 회수하므로 구버전 앱의 `upgradeToWriter`(시각 전송)는 42501로 실패한다. 32-04와 반드시 함께 배포(계획대로). 롤링 배포라면 grant 회수만 별도 후속 마이그레이션으로 미루는 방법도 있다(트리거가 이미 클라이언트 시각을 무시하므로 보안 공백 없음) — 검증자 WARNING, 배포 시 결정.
