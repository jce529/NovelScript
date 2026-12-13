begin;

-- Phase 29-01: 회차 댓글·1단 답글·좋아요, 작품별 댓글 허용, 독자 닉네임 (CMT-01/02/03/06).
--
-- 경계
--   * comments / comment_likes는 어떤 API 역할도 직접 읽거나 쓰지 못한다. 쓰기는 아래
--     SECURITY DEFINER RPC만, 읽기는 삭제·숨김 본문을 null로 바꾸는 조회 RPC만 쓴다.
--   * 작성·수정 권한 판정은 comment_write_blocker(uuid, uuid) 한 곳에 모은다. 29-02(0060)가
--     이 함수만 create or replace 해 댓글 정지(user_can_comment)를 끼워 넣는다.
--   * MCP OAuth 경계(0039 D-17): 새 테이블은 oauth_browser_only, 모든 definer RPC는 첫 문장이
--     public.mcp_reject_oauth_caller(). handle_new_user는 트리거 전용이라 가드 대신 EXECUTE를 막는다.
--
-- handle_new_user 재정의 기준: 0001 정의가 마지막 정의다(0003·0039는 주석·분류만, 0039 가드 주입
-- 대상 아님, 0051·0052 재정의 없음). 프로필·지갑 생성과 search_path를 그대로 두고 닉네임 충돌
-- 재시도만 더한다.

-- ---------------------------------------------------------------------------
-- 1. 작품별 댓글 허용 (D-14). 소유자 UPDATE는 기존 works_owner_all + 쓰기 제한 정책을 따른다.
-- ---------------------------------------------------------------------------
alter table public.works add column comments_enabled boolean not null default true;
revoke insert (comments_enabled), update (comments_enabled) on public.works from public, anon;
grant update (comments_enabled) on public.works to authenticated;

-- ---------------------------------------------------------------------------
-- 2. 독자 닉네임 (D-15). `독자` + 난수 4자리, 대소문자 무시 유일. 4자리에서 30번 연속 충돌하면
--    자리수를 늘린다(계정이 1만을 넘어도 막히지 않게). 변경 UI·14일 제한은 Phase 33.
-- ---------------------------------------------------------------------------
create or replace function public.next_reader_nickname() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_digits integer;
  v_candidate text;
begin
  for v_attempt in 1..180 loop
    v_digits := 4 + (v_attempt - 1) / 30;
    v_candidate := '독자' || lpad((floor(random() * (10 ^ v_digits)))::bigint::text, v_digits, '0');
    if not exists (select 1 from public.profiles p where lower(p.reader_nickname) = lower(v_candidate)) then
      return v_candidate;
    end if;
  end loop;
  raise exception 'reader_nickname_exhausted';
end;
$$;

-- 컬럼 기본값으로도 쓰이므로 프로필을 직접 만드는 서버 역할(service_role)만 EXECUTE한다.
revoke all on function public.next_reader_nickname() from public, anon, authenticated, service_role;
grant execute on function public.next_reader_nickname() to service_role;

alter table public.profiles add column reader_nickname text;

-- 기존 계정 백필: 한 행씩 갱신해야 같은 문장 안의 후보끼리 겹치지 않는다.
do $$
declare
  v_id uuid;
begin
  for v_id in select id from public.profiles where reader_nickname is null order by created_at, id loop
    update public.profiles set reader_nickname = public.next_reader_nickname() where id = v_id;
  end loop;
end;
$$;

alter table public.profiles
  alter column reader_nickname set default public.next_reader_nickname(),
  alter column reader_nickname set not null,
  add constraint profiles_reader_nickname_length check (char_length(reader_nickname) between 1 and 30);
create unique index profiles_reader_nickname_unique on public.profiles (lower(reader_nickname));
-- 브라우저 역할은 닉네임을 바꾸지 못한다(0006의 컬럼 UPDATE 권한 목록에 넣지 않는다).

-- 0001 본문 + 동시 가입이 같은 후보를 뽑았을 때(unique_violation) 재시도.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  for v_attempt in 1..20 loop
    begin
      insert into profiles (id) values (new.id) on conflict (id) do nothing;
      exit;
    exception when unique_violation then
      if v_attempt = 20 then
        raise;
      end if;
    end;
  end loop;
  insert into wallets (id, balance) values (new.id, 0) on conflict (id) do nothing;
  return new;
end;
$$;

-- 트리거 전용: 트리거 발화는 EXECUTE 권한을 보지 않는다. API로 직접 부를 이유가 없다.
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. 댓글·좋아요 테이블
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id),
  chapter_id uuid not null,
  author_id uuid not null references public.profiles(id),
  -- 1단 답글: 부모는 같은 회차의 최상위 댓글(create_comment가 답글의 답글을 최상위로 정규화).
  parent_id uuid,
  body text not null,
  like_count integer not null default 0 check (like_count >= 0),
  edited_at timestamptz,
  deleted_at timestamptz,
  admin_hidden boolean not null default false,
  admin_hidden_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (chapter_id, work_id) references public.chapters(id, work_id),
  unique (id, chapter_id),
  foreign key (parent_id, chapter_id) references public.comments(id, chapter_id),
  check (parent_id is null or parent_id <> id),
  -- 앞뒤 공백을 걷어낸 1~800자만 저장한다.
  constraint comments_body_shape check (
    char_length(body) between 1 and 800 and body !~ '^\s' and body !~ '\s$'
  ),
  constraint comments_admin_hidden_shape check (admin_hidden = (admin_hidden_at is not null))
);

create index comments_chapter_latest_idx
  on public.comments (chapter_id, created_at desc, id desc) where parent_id is null;
create index comments_chapter_likes_idx
  on public.comments (chapter_id, like_count desc, created_at desc, id desc) where parent_id is null;
create index comments_parent_idx
  on public.comments (parent_id, created_at, id) where parent_id is not null;
create index comments_author_recent_idx on public.comments (author_id, created_at desc);

create table public.comment_likes (
  comment_id uuid not null references public.comments(id),
  user_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index comment_likes_user_idx on public.comment_likes (user_id);

alter table public.comments enable row level security;
alter table public.comment_likes enable row level security;
-- RLS 정책을 두지 않고 기본 권한까지 회수한다: 원본 body·admin_hidden은 RPC 밖에서 닿지 않는다.
revoke all on table public.comments from public, anon, authenticated, service_role;
revoke all on table public.comment_likes from public, anon, authenticated, service_role;

drop policy if exists oauth_browser_only on public.comments;
create policy oauth_browser_only on public.comments as restrictive for all to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.comment_likes;
create policy oauth_browser_only on public.comment_likes as restrictive for all to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);

-- ---------------------------------------------------------------------------
-- 4. 내부 헬퍼 (definer RPC 본문에서만 호출, 아무 역할에도 EXECUTE 없음)
-- ---------------------------------------------------------------------------

-- 작성·수정 가능 여부. null이면 가능, 아니면 오류 코드:
--   auth_required | write_suspended | verification_required | comments_closed
-- 29-02가 이 함수를 재정의해 write_suspended 다음에 comment_suspended를 더한다.
create or replace function public.comment_write_blocker(p_user uuid, p_work_id uuid) returns text
language plpgsql stable set search_path = '' as $$
begin
  if p_user is null then
    return 'auth_required';
  end if;
  if not public.user_can_write(p_user) then
    return 'write_suspended';
  end if;
  if not public.user_is_verified(p_user) then
    return 'verification_required';
  end if;
  if p_work_id is not null and not exists (
    select 1 from public.works w where w.id = p_work_id and w.comments_enabled
  ) then
    return 'comments_closed';
  end if;
  return null;
end;
$$;

-- 회차가 같은 작품의 게시·열람 가능 회차인지(작가 본인은 자기 작품의 게시 회차에 항상 가능).
create or replace function public.comment_chapter_available(p_work_id uuid, p_chapter_id uuid, p_user uuid)
returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.chapters c join public.works w on w.id = c.work_id
    where c.id = p_chapter_id and w.id = p_work_id
      and c.is_published and c.deleted_at is null and not c.admin_blinded
      and w.deleted_at is null and not w.admin_blinded
      and (public.can_view(w.id, c.id) or (p_user is not null and w.owner_id = p_user))
  );
$$;

-- 앞뒤 공백 제거 후 1~800자 검사.
create or replace function public.comment_normalize_body(p_body text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_body text;
begin
  v_body := regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g');
  if char_length(v_body) < 1 or char_length(v_body) > 800 then
    raise exception 'invalid_comment_body';
  end if;
  return v_body;
end;
$$;

-- 공개 DTO 한 건. 삭제·숨김이면 본문·작성자·좋아요를 넣지 않는다(D-06).
create or replace function public.comment_public_item(p_comment public.comments, p_viewer uuid)
returns jsonb
language sql stable set search_path = '' as $$
  select case
    when p_comment.admin_hidden or p_comment.deleted_at is not null then jsonb_build_object(
      'id', p_comment.id, 'parent_id', p_comment.parent_id,
      'state', case when p_comment.admin_hidden then 'hidden' else 'deleted' end,
      'body', null, 'author_name', null, 'author_role', null,
      'is_work_author', false, 'is_mine', false, 'like_count', null, 'liked', false,
      'edited', false, 'created_at', p_comment.created_at)
    else jsonb_build_object(
      'id', p_comment.id, 'parent_id', p_comment.parent_id, 'state', 'visible',
      'body', p_comment.body,
      'author_name', case when p.role = 'writer' and p.pen_name is not null then p.pen_name
                          else p.reader_nickname end,
      'author_role', case when p.role = 'writer' and p.pen_name is not null then 'writer' else 'reader' end,
      'is_work_author', w.owner_id = p_comment.author_id,
      'is_mine', p_viewer is not null and p_viewer = p_comment.author_id,
      'like_count', p_comment.like_count,
      'liked', p_viewer is not null and exists (
        select 1 from public.comment_likes l where l.comment_id = p_comment.id and l.user_id = p_viewer),
      'edited', p_comment.edited_at is not null,
      'created_at', p_comment.created_at)
    end
  from public.profiles p, public.works w
  where p.id = p_comment.author_id and w.id = p_comment.work_id;
$$;

revoke all on function public.comment_write_blocker(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.comment_chapter_available(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.comment_normalize_body(text) from public, anon, authenticated, service_role;
revoke all on function public.comment_public_item(public.comments, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. 쓰기 RPC (authenticated 전용)
--    오류(raise exception 메시지): auth_required, write_suspended, verification_required,
--    comments_closed, chapter_unavailable, parent_unavailable, invalid_comment_body,
--    comment_rate_limited, comment_not_found, not_comment_author, comment_unavailable
-- ---------------------------------------------------------------------------

create or replace function public.create_comment(
  p_work_id uuid, p_chapter_id uuid, p_body text, p_parent_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_blocker text;
  v_body text;
  v_parent public.comments;
  v_parent_id uuid;
  v_recent integer;
  v_row public.comments;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  v_blocker := public.comment_write_blocker(v_uid, p_work_id);
  if v_blocker is not null and v_blocker <> 'comments_closed' then
    raise exception '%', v_blocker;
  end if;
  if not public.comment_chapter_available(p_work_id, p_chapter_id, v_uid) then
    raise exception 'chapter_unavailable';
  end if;
  if v_blocker is not null then
    raise exception '%', v_blocker;
  end if;
  v_body := public.comment_normalize_body(p_body);

  if p_parent_id is not null then
    select * into v_parent from public.comments c where c.id = p_parent_id and c.chapter_id = p_chapter_id;
    -- 답글의 답글은 같은 스레드의 최상위 댓글에 붙인다(D-03).
    if found and v_parent.parent_id is not null then
      select * into v_parent from public.comments c where c.id = v_parent.parent_id;
    end if;
    if v_parent.id is null or v_parent.deleted_at is not null or v_parent.admin_hidden then
      raise exception 'parent_unavailable';
    end if;
    v_parent_id := v_parent.id;
  end if;

  -- 사용자 단위 직렬화 후 60초 창을 센다. 소프트 삭제한 글도 창 안에서는 센다.
  perform pg_advisory_xact_lock(hashtextextended('comment_rate:' || v_uid::text, 0));
  select count(*) into v_recent from public.comments c
    where c.author_id = v_uid and c.created_at > now() - interval '60 seconds';
  if v_recent >= 5 then
    raise exception 'comment_rate_limited';
  end if;

  insert into public.comments (work_id, chapter_id, author_id, parent_id, body)
    values (p_work_id, p_chapter_id, v_uid, v_parent_id, v_body)
    returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'parent_id', v_row.parent_id,
    'chapter_id', v_row.chapter_id, 'created_at', v_row.created_at);
end;
$$;

create or replace function public.edit_comment(p_comment_id uuid, p_body text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_blocker text;
  v_body text;
  v_row public.comments;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'auth_required';
  end if;
  select * into v_row from public.comments c where c.id = p_comment_id for update;
  if not found then
    raise exception 'comment_not_found';
  end if;
  if v_row.author_id <> v_uid then
    raise exception 'not_comment_author';
  end if;
  if v_row.deleted_at is not null or v_row.admin_hidden then
    raise exception 'comment_unavailable';
  end if;
  v_blocker := public.comment_write_blocker(v_uid, v_row.work_id);
  if v_blocker is not null then
    raise exception '%', v_blocker;
  end if;
  if not public.comment_chapter_available(v_row.work_id, v_row.chapter_id, v_uid) then
    raise exception 'chapter_unavailable';
  end if;
  v_body := public.comment_normalize_body(p_body);
  update public.comments c set body = v_body, edited_at = now()
    where c.id = p_comment_id returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'edited_at', v_row.edited_at);
end;
$$;

-- 소프트 삭제(작성자 본인). 본인 확인·작품 닫힘과 무관하게 지울 수 있고 계정 정지만 막는다.
-- 이미 지운 글은 처음 지운 시각을 그대로 돌려준다.
create or replace function public.delete_comment(p_comment_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_row public.comments;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'auth_required';
  end if;
  select * into v_row from public.comments c where c.id = p_comment_id for update;
  if not found then
    raise exception 'comment_not_found';
  end if;
  if v_row.author_id <> v_uid then
    raise exception 'not_comment_author';
  end if;
  if not public.user_can_write(v_uid) then
    raise exception 'write_suspended';
  end if;
  if v_row.deleted_at is null then
    update public.comments c set deleted_at = now() where c.id = p_comment_id returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'deleted_at', v_row.deleted_at);
end;
$$;

-- 좋아요 토글: 로그인만 필요(본인 확인 불필요, 본인 글 가능, D-07). 계정 정지·작품 닫힘은 막는다.
create or replace function public.toggle_comment_like(p_comment_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_row public.comments;
  v_liked boolean;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'auth_required';
  end if;
  if not public.user_can_write(v_uid) then
    raise exception 'write_suspended';
  end if;
  select * into v_row from public.comments c where c.id = p_comment_id for update;
  if not found then
    raise exception 'comment_not_found';
  end if;
  if v_row.deleted_at is not null or v_row.admin_hidden then
    raise exception 'comment_unavailable';
  end if;
  if not public.comment_chapter_available(v_row.work_id, v_row.chapter_id, v_uid) then
    raise exception 'chapter_unavailable';
  end if;
  if not exists (select 1 from public.works w where w.id = v_row.work_id and w.comments_enabled) then
    raise exception 'comments_closed';
  end if;

  delete from public.comment_likes l where l.comment_id = p_comment_id and l.user_id = v_uid;
  if found then
    v_liked := false;
    update public.comments c set like_count = c.like_count - 1 where c.id = p_comment_id returning * into v_row;
  else
    insert into public.comment_likes (comment_id, user_id) values (p_comment_id, v_uid);
    v_liked := true;
    update public.comments c set like_count = c.like_count + 1 where c.id = p_comment_id returning * into v_row;
  end if;
  return jsonb_build_object('liked', v_liked, 'like_count', v_row.like_count);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. 조회 RPC (anon·authenticated). 작품 댓글이 닫혀도 읽기는 된다(D-14).
-- ---------------------------------------------------------------------------

-- 최상위 댓글 한 페이지 + 각 댓글의 첫 답글 3개(오래된 순).
--   p_sort: 'latest'(created_at desc, id desc) | 'likes'(like_count desc, created_at desc, id desc)
--   커서: 직전 페이지 next_cursor의 id(와 likes 정렬이면 like_count). created_at은 DB가 커서 행에서
--   읽는다(JS Date를 거치면 마이크로초가 잘려 경계 행이 중복된다). p_limit은 1~50(기본 20).
--   total: 삭제·숨김을 뺀 회차 댓글+답글 수. viewer_blocker: comment_write_blocker 결과.
create or replace function public.get_chapter_comments(
  p_work_id uuid, p_chapter_id uuid, p_sort text default 'latest', p_limit integer default 20,
  p_cursor_id uuid default null, p_cursor_like_count integer default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_limit integer;
  v_cursor public.comments;
  v_cursor_likes integer;
  v_rows public.comments[];
  v_items jsonb;
  v_last public.comments;
  v_total integer;
  v_enabled boolean;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if p_sort is null or p_sort not in ('latest', 'likes') then
    raise exception 'invalid_sort';
  end if;
  if not public.comment_chapter_available(p_work_id, p_chapter_id, v_uid) then
    raise exception 'chapter_unavailable';
  end if;
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  if p_cursor_id is not null then
    select * into v_cursor from public.comments c
      where c.id = p_cursor_id and c.chapter_id = p_chapter_id and c.parent_id is null;
    if not found then
      raise exception 'invalid_cursor';
    end if;
    -- likes 정렬은 앞 페이지가 본 좋아요 수를 기준으로 이어 간다(없으면 현재 값).
    v_cursor_likes := coalesce(p_cursor_like_count, v_cursor.like_count);
  end if;

  -- limit + 1행을 읽어 다음 페이지 유무를 안다. 정렬 키 끝의 id로 동점을 결정한다.
  select array_agg(s.rc order by s.ord) into v_rows from (
    select x as rc, row_number() over (
        order by case when p_sort = 'likes' then x.like_count end desc nulls last,
          x.created_at desc, x.id desc) as ord
    from public.comments x
    where x.chapter_id = p_chapter_id and x.parent_id is null
      and (p_cursor_id is null or (
        case when p_sort = 'latest'
          then (x.created_at, x.id) < (v_cursor.created_at, v_cursor.id)
          else (x.like_count, x.created_at, x.id) < (v_cursor_likes, v_cursor.created_at, v_cursor.id)
        end))
    order by ord
    limit v_limit + 1
  ) s;

  select coalesce(jsonb_agg(
      public.comment_public_item(v_rows[i], v_uid) || jsonb_build_object(
        'reply_count', (select count(*) from public.comments r where r.parent_id = (v_rows[i]).id),
        'replies', coalesce((
          select jsonb_agg(public.comment_public_item(sub.rc, v_uid) order by (sub.rc).created_at, (sub.rc).id)
          from (select r as rc from public.comments r where r.parent_id = (v_rows[i]).id
                order by r.created_at, r.id limit 3) sub
        ), '[]'::jsonb))
      order by i), '[]'::jsonb)
    into v_items
    from generate_subscripts(v_rows, 1) as i
    where i <= v_limit;

  if coalesce(array_length(v_rows, 1), 0) > v_limit then
    v_last := v_rows[v_limit];
  end if;
  select count(*) into v_total from public.comments c
    where c.chapter_id = p_chapter_id and c.deleted_at is null and not c.admin_hidden;
  select w.comments_enabled into v_enabled from public.works w where w.id = p_work_id;

  return jsonb_build_object(
    'total', v_total,
    'comments_enabled', v_enabled,
    'viewer_blocker', public.comment_write_blocker(v_uid, p_work_id),
    'items', v_items,
    'next_cursor', case when v_last.id is not null then jsonb_build_object(
      'created_at', v_last.created_at, 'id', v_last.id, 'like_count', v_last.like_count) end);
end;
$$;

-- 한 댓글의 답글(오래된 순). 커서는 직전 페이지 next_cursor의 id. p_limit 1~50(기본 20).
create or replace function public.get_comment_replies(
  p_parent_id uuid, p_limit integer default 20, p_cursor_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_parent public.comments;
  v_limit integer;
  v_items jsonb;
  v_rows public.comments[];
  v_last public.comments;
  v_cursor public.comments;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  select * into v_parent from public.comments c where c.id = p_parent_id and c.parent_id is null;
  if not found or not public.comment_chapter_available(v_parent.work_id, v_parent.chapter_id, v_uid) then
    raise exception 'comment_not_found';
  end if;
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  if p_cursor_id is not null then
    select * into v_cursor from public.comments c where c.id = p_cursor_id and c.parent_id = p_parent_id;
    if not found then
      raise exception 'invalid_cursor';
    end if;
  end if;

  select array_agg(s.rc order by (s.rc).created_at, (s.rc).id) into v_rows from (
    select r as rc from public.comments r
    where r.parent_id = p_parent_id
      and (p_cursor_id is null or (r.created_at, r.id) > (v_cursor.created_at, v_cursor.id))
    order by r.created_at, r.id
    limit v_limit + 1
  ) s;

  select coalesce(jsonb_agg(public.comment_public_item(v_rows[i], v_uid) order by i), '[]'::jsonb)
    into v_items
    from generate_subscripts(v_rows, 1) as i
    where i <= v_limit;

  if coalesce(array_length(v_rows, 1), 0) > v_limit then
    v_last := v_rows[v_limit];
  end if;
  return jsonb_build_object(
    'items', v_items,
    'next_cursor', case when v_last.id is not null then jsonb_build_object(
      'created_at', v_last.created_at, 'id', v_last.id) end);
end;
$$;

revoke all on function public.create_comment(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.edit_comment(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.delete_comment(uuid) from public, anon, authenticated, service_role;
revoke all on function public.toggle_comment_like(uuid) from public, anon, authenticated, service_role;
revoke all on function public.get_chapter_comments(uuid, uuid, text, integer, uuid, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.get_comment_replies(uuid, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.create_comment(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.edit_comment(uuid, text) to authenticated;
grant execute on function public.delete_comment(uuid) to authenticated;
grant execute on function public.toggle_comment_like(uuid) to authenticated;
grant execute on function public.get_chapter_comments(uuid, uuid, text, integer, uuid, integer)
  to anon, authenticated;
grant execute on function public.get_comment_replies(uuid, integer, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
