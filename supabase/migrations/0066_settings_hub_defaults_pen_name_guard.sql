begin;

-- 32-01 (HUB-08·HUB-09, 32-CONTEXT D-06·D-11): 설정 허브의 DB 경계.
--
-- 1. 새 작품 댓글 기본값 (D-11)
--    profiles.default_comments_enabled 하나만 둔다(작가당 값 하나, 새 테이블·RPC 없음).
--    works BEFORE INSERT 트리거가 소유자 프로필 값을 comments_enabled에 넣는다. create_work RPC와
--    직접 INSERT가 모두 이 트리거를 지나므로 사후 UPDATE가 없다. 명시한 INSERT 값도 덮어쓴다
--    (0059는 comments_enabled INSERT grant를 열지 않았다). 소유자 프로필이 없거나 삭제됐으면 true.
--    이미 만든 작품은 건드리지 않는다.
--
-- 2. 작가 이름 14일 변경 제한 (D-06)
--    profiles BEFORE UPDATE 트리거가 pen_name이 바뀔 때만 2~20자와 14일 경계를 검사하고
--    pen_name_set_at을 DB now()로 찍는다. 이름이 같으면 pen_name_set_at은 OLD 값을 유지한다
--    (클라이언트가 보낸 시각은 무시). 예외:
--      * 작가 전환(OLD.pen_name null -> 새 이름): 14일 검사 없음, 길이 검사와 시각 기록은 한다.
--      * 탈퇴 정리(0028 purge_account_data: pen_name·bio·set_at null + deleted_at 기록): 허용.
--    탈퇴가 아닌 이름 비우기(null)는 거절한다 — 비운 뒤 다시 정하는 방식으로 14일을 우회하지 못하게.
--    authenticated의 pen_name_set_at UPDATE grant는 회수한다(lib/auth/writer.ts가 더는 보내지 않음, 32-04).
--    대소문자 무시 중복은 기존 profiles_pen_name_unique(23505)가 막는다.
--
-- 두 트리거 함수는 SECURITY INVOKER이고 EXECUTE를 API 역할에서 회수한다(트리거 발화에는 필요 없음).
-- 새 SECURITY DEFINER 함수·테이블이 없으므로 0039 OAuth 경계 추가 항목은 없다.

-- ---------------------------------------------------------------------------
-- 1. 새 작품 댓글 기본값
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists default_comments_enabled boolean not null default true;

revoke update (default_comments_enabled) on public.profiles from public, anon;
grant update (default_comments_enabled) on public.profiles to authenticated;

create or replace function public.apply_work_comment_default()
returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_default boolean;
begin
  select p.default_comments_enabled into v_default
    from public.profiles p
   where p.id = new.owner_id
     and p.deleted_at is null;
  -- 소유자 프로필이 없거나(보이지 않거나) 삭제됐으면 works 컬럼 기본값 true를 유지한다.
  new.comments_enabled := coalesce(v_default, true);
  return new;
end;
$$;

revoke execute on function public.apply_work_comment_default() from public, anon, authenticated;

drop trigger if exists works_apply_comment_default on public.works;
create trigger works_apply_comment_default before insert on public.works
  for each row execute function public.apply_work_comment_default();

-- ---------------------------------------------------------------------------
-- 2. 작가 이름 14일 변경 제한
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_pen_name_change()
returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_len integer;
  v_available_at timestamptz;
begin
  -- 이름이 그대로면 기준 시각도 그대로 둔다(직접 시각 변경·동일 이름 저장 모두).
  if new.pen_name is not distinct from old.pen_name then
    new.pen_name_set_at := old.pen_name_set_at;
    return new;
  end if;

  -- 이름 비우기: 탈퇴 정리(deleted_at 기록)일 때만 허용한다.
  if new.pen_name is null then
    if new.deleted_at is null then
      raise exception 'pen_name_required' using errcode = '23514';
    end if;
    new.pen_name_set_at := null;
    return new;
  end if;

  v_len := char_length(btrim(new.pen_name));
  if v_len < 2 or v_len > 20 then
    raise exception 'pen_name_invalid_length' using errcode = '23514';
  end if;

  -- 작가 전환(이전 이름 없음)은 14일 검사에서 제외한다.
  if old.pen_name is not null and old.pen_name_set_at is not null then
    v_available_at := old.pen_name_set_at + interval '14 days';
    if now() < v_available_at then
      raise exception 'pen_name_change_too_soon'
        using errcode = 'P0001',
              hint = to_char(v_available_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    end if;
  end if;

  new.pen_name_set_at := now();
  return new;
end;
$$;

revoke execute on function public.guard_profile_pen_name_change() from public, anon, authenticated;

drop trigger if exists profiles_guard_pen_name_change on public.profiles;
create trigger profiles_guard_pen_name_change before update on public.profiles
  for each row execute function public.guard_profile_pen_name_change();

-- 기준 시각은 트리거만 쓴다.
revoke update (pen_name_set_at) on public.profiles from authenticated;

notify pgrst, 'reload schema';
commit;
