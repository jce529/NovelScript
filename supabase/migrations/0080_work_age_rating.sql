-- A-17 (2026-12-25 사용자 결정): 작품 연령 등급. 성인 작품은 받지 않는다.
--   * 'all' 전체 · '12' 12세 이상 · '15' 15세 이상. 기존 작품은 비워 두고(null) 다음 발행 때 작가가 고른다.
--   * 등급이 없으면 새로 발행할 수 없다. 이미 발행된 회차와 작품은 그대로 공개된다(행을 고치지 않는다).
--   * create_work에 등급을 더한다. 표지는 0081의 올리기 경로로만 정하므로 여기서 더 쓰지 않는다.
-- 적용 순서: 0080 -> 0081 -> 0082를 이어서 적용하고 바로 새 앱을 배포한다. 새 앱의 목록은 age_rating 열을 읽으므로
-- 먼저 적용해야 하고, 이전 앱은 등급을 고르는 칸이 없어 배포 전까지 등급 없는 작품의 새 발행만 실패한다.
begin;

alter table public.works
  add column age_rating text constraint works_age_rating_check check (age_rating in ('all', '12', '15'));

grant insert (age_rating), update (age_rating) on public.works to authenticated;

-- 한 번 고른 등급은 다른 등급으로만 바꾼다. 로그인 사용자가 다시 비우지 못한다.
create or replace function public.guard_work_age_rating()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is not null and old.age_rating is not null and new.age_rating is null then
    raise exception 'age_rating_required' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_work_age_rating() from public, anon, authenticated, service_role;
create trigger works_guard_age_rating
  before update of age_rating on public.works
  for each row execute function public.guard_work_age_rating();

-- 새로 발행할 때만 본다(미발행 -> 발행, 발행 상태로 추가). 이미 발행된 회차의 수정과 가격 변경은 막지 않는다.
-- auth.uid()가 없는 service_role·운영 SQL은 0070과 같이 대상이 아니다.
create or replace function public.enforce_age_rating_for_publish()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.is_published and (tg_op = 'INSERT' or not old.is_published)
     and not exists (select 1 from public.works w where w.id = new.work_id and w.age_rating is not null)
  then
    raise exception 'age_rating_required' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_age_rating_for_publish() from public, anon, authenticated, service_role;
create trigger chapters_age_rating_gate
  before insert or update of is_published on public.chapters
  for each row execute function public.enforce_age_rating_for_publish();

-- 인자가 늘어 새로 만든다. begin_world_branch(0034)는 앞의 5개만 넘기며, 가지 작품의 등급은 비어 있다가 발행 때 고른다.
drop function public.create_work(uuid, text, text, text, text);
create function public.create_work(
  p_owner_id uuid, p_title text, p_synopsis text, p_cover_image_url text, p_genre text, p_age_rating text default null
) returns uuid
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_work_id uuid;
  v_category text;
  v_child_category text;
  v_template_root_id uuid;
begin
  if p_cover_image_url is not null then
    raise exception 'cover_upload_only' using errcode = '22023';
  end if;
  insert into works (owner_id, title, synopsis, genre, age_rating)
  values (p_owner_id, p_title, p_synopsis, p_genre, p_age_rating)
  returning id into v_work_id;

  foreach v_category in array array['회차','template','인물','장소','사건','세력','아이템'] loop
    insert into kb_nodes (owner_id, work_id, scope, parent_id, node_type, category, is_locked, name)
    values (p_owner_id, v_work_id, 'work', null, 'folder', v_category, true, v_category)
    returning id into v_template_root_id;
    if v_category = 'template' then
      foreach v_child_category in array array['인물','장소','사건','세력','아이템'] loop
        insert into kb_nodes (owner_id, work_id, scope, parent_id, node_type, category, is_locked, name)
        values (p_owner_id, v_work_id, 'work', v_template_root_id, 'folder', 'template', true, v_child_category);
      end loop;
    end if;
  end loop;
  return v_work_id;
end;
$$;
revoke all on function public.create_work(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.create_work(uuid, text, text, text, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
