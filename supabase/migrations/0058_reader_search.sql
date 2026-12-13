-- Phase 27-01 / SEARCH-01..03 (D-01..D-05). Requires 0033 (world_work_reader_visible),
-- 0006 (admin_users), 0008 (user_can_write), 0056 (works.serial_status), 0057 (public author rules).
--
-- Security model:
--   * work_tags: anon/other users read only tags of world_work_reader_visible works; owners read
--     their own (draft included). No direct write grants: replace_work_tags() is the only writer.
--   * search_queries: normalized lowercase term + created_at only (no user_id / IP / raw input).
--     No API grants; record_search_query() inserts, list_popular_search_terms() aggregates.
--   * search_featured_terms / search_settings: public read, admin-only writes via RPCs that
--     re-check the caller's active admin_users membership on every call.
--   * search_hidden_terms (D-05): admin-managed exclusion list for popular suggestions.
--   * PII patterns (email / phone / resident number) are never recorded nor surfaced (D-03).
--   * Every SECURITY DEFINER function pins search_path = '' and returns whitelisted columns only.
--   * D-17 (0039): every API-callable definer RPC starts with mcp_reject_oauth_caller() and every
--     table carries the restrictive oauth_browser_only policy, so MCP OAuth bearers get nothing.
-- Re-runnable: if-not-exists DDL, create-or-replace functions, drop-policy-if-exists.
begin;

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.work_tags (
  work_id uuid not null references public.works(id) on delete cascade,
  tag text not null check (tag ~ '^[0-9a-z_가-힣ㄱ-ㅎㅏ-ㅣ]{1,20}$'),
  position smallint not null check (position between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (work_id, tag)
);
create index if not exists work_tags_tag_idx on public.work_tags (tag, work_id);

create table if not exists public.search_queries (
  id bigint generated always as identity primary key,
  term text not null check (char_length(term) between 2 and 50 and term = lower(term)),
  created_at timestamptz not null default now()
);
create index if not exists search_queries_created_term_idx on public.search_queries (created_at, term);

create table if not exists public.search_featured_terms (
  term text primary key check (char_length(term) between 2 and 20),
  position integer not null check (position between 1 and 20),
  created_at timestamptz not null default now(),
  constraint search_featured_terms_position_key unique (position) deferrable initially deferred
);
create unique index if not exists search_featured_terms_lower_term_key
  on public.search_featured_terms (lower(term));

create table if not exists public.search_settings (
  id boolean primary key default true check (id),
  featured_slots smallint not null default 3 check (featured_slots between 0 and 5),
  updated_at timestamptz not null default now()
);
insert into public.search_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.search_hidden_terms (
  term text primary key check (char_length(term) between 2 and 50 and term = lower(term)),
  hidden_at timestamptz not null default now()
);

-- Trigram indexes: resolve the opclass schema from wherever pg_trgm is installed.
do $$
declare v_schema text;
begin
  select n.nspname into v_schema
    from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm';
  execute format('create index if not exists works_title_trgm_idx on public.works using gin (title %I.gin_trgm_ops)', v_schema);
  execute format('create index if not exists profiles_pen_name_trgm_idx on public.profiles using gin (pen_name %I.gin_trgm_ops) where deleted_at is null and pen_name is not null', v_schema);
  execute format('create index if not exists work_tags_tag_trgm_idx on public.work_tags using gin (tag %I.gin_trgm_ops)', v_schema);
end
$$;

-- ---------------------------------------------------------------------------
-- 2. RLS and table privileges (revoke Supabase default grants explicitly)
-- ---------------------------------------------------------------------------
alter table public.work_tags enable row level security;
alter table public.search_queries enable row level security;
alter table public.search_featured_terms enable row level security;
alter table public.search_settings enable row level security;
alter table public.search_hidden_terms enable row level security;

drop policy if exists work_tags_public_or_owner_read on public.work_tags;
create policy work_tags_public_or_owner_read on public.work_tags for select to anon, authenticated
  using (
    public.world_work_reader_visible(work_id)
    or (auth.uid() is not null and exists (
      select 1 from public.works w
       where w.id = work_tags.work_id and w.owner_id = auth.uid() and w.deleted_at is null))
  );
drop policy if exists search_featured_terms_public_read on public.search_featured_terms;
create policy search_featured_terms_public_read on public.search_featured_terms
  for select to anon, authenticated using (true);
drop policy if exists search_settings_public_read on public.search_settings;
create policy search_settings_public_read on public.search_settings
  for select to anon, authenticated using (true);
-- search_queries / search_hidden_terms: no API policies at all.
-- 0039 D-17: OAuth bearers (JWT client_id) are blocked on every table outside the four MCP read
-- tables (restrictive, intersects the read policies above; browser sessions and anon unchanged).
drop policy if exists oauth_browser_only on public.work_tags;
create policy oauth_browser_only on public.work_tags
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.search_queries;
create policy oauth_browser_only on public.search_queries
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.search_featured_terms;
create policy oauth_browser_only on public.search_featured_terms
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.search_settings;
create policy oauth_browser_only on public.search_settings
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.search_hidden_terms;
create policy oauth_browser_only on public.search_hidden_terms
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

revoke all on table public.work_tags, public.search_queries, public.search_featured_terms,
  public.search_settings, public.search_hidden_terms from public, anon, authenticated, service_role;
grant select on table public.work_tags, public.search_featured_terms, public.search_settings
  to anon, authenticated;
grant all on table public.work_tags, public.search_queries, public.search_featured_terms,
  public.search_settings, public.search_hidden_terms to service_role;

-- ---------------------------------------------------------------------------
-- 3. Internal helpers (no API execute grants)
-- ---------------------------------------------------------------------------
-- Same rules as lib/search normalizeSearchTerm (UI-SPEC 12): Unicode spaces -> one space, trim,
-- strip one leading '#', trim again. Length is checked by callers (no silent truncation).
create or replace function public.search_normalize_term(p_term text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(
    pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_term, ''),
      '[[:space:]   -​    　﻿]+', ' ', 'g'), ' '),
    '^#', ''), ' ');
$$;

create or replace function public.search_normalize_tag(p_tag text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.lower(public.search_normalize_term(p_tag));
$$;

create or replace function public.search_term_is_sensitive(p_term text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_term, '') ~* '[[:alnum:]._%+-]+@[[:alnum:]-]+(\.[[:alnum:]-]+)*\.[[:alpha:]]{2,}'
      -- any separator (incl. ·, _, fullwidth digits) is ignored: 9+ digits in total = phone/RRN-like
      or pg_catalog.regexp_replace(pg_catalog.translate(coalesce(p_term, ''), '０１２３４５６７８９', '0123456789'), '[^0-9]', '', 'g') ~ '[0-9]{9,}'
      or coalesce(p_term, '') ~ '[0-9]{6}[- ]?[1-8][0-9]{6}';
$$;

-- Returns the lowercase loggable term, or NULL when it must not be recorded/surfaced.
create or replace function public.search_safe_term(p_term text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := pg_catalog.lower(public.search_normalize_term(p_term));
begin
  if char_length(v) not between 2 and 50 or v ~ '[[:cntrl:]]' or public.search_term_is_sensitive(v) then
    return null;
  end if;
  return v;
end;
$$;

-- Validated ILIKE pattern; % _ \ are escaped so they match literally (default escape '\').
create or replace function public.search_like_pattern(p_query text, p_prefix boolean default false)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := public.search_normalize_term(p_query);
begin
  if p_query is null or char_length(v) not between 2 and 50 or v ~ '[[:cntrl:]]' then
    raise exception 'invalid_query' using errcode = '22023';
  end if;
  v := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(v, '\', '\\'), '%', '\%'), '_', '\_');
  return case when p_prefix then v || '%' else '%' || v || '%' end;
end;
$$;

-- Active admin (re-checked each call) or the trusted service role. Raises otherwise.
create or replace function public.search_assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' then
    return;
  end if;
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a join public.profiles p on p.id = a.user_id
     where a.user_id = auth.uid() and a.revoked_at is null and p.deleted_at is null) then
    raise exception 'admin_required' using errcode = '42501';
  end if;
end;
$$;

-- Popularity contract (28-PLAN-INDEX, identical to 0057 list_public_author_works): over ALL
-- public works, 0.4 * views/max + 0.3 * likes/max + 0.3 * mean adjacent view ratio.
-- Cost split (27-01 follow-up): the two normalisation maxima need every public work, but only
-- per-work SUM(views) and COUNT(likes), set-based (no window function, no text columns, no
-- per-work helper calls). The expensive per-work metrics (lag/ctr, latest_published_at, row
-- payload) run only for the candidate ids the caller already matched, so a narrow query no longer
-- materialises every public work.
-- (0058 not yet applied to the shared DB: the old zero-arg scorer is dropped for re-runs.)
-- No pg_cron / refresh job exists in this repo, so there is no cached score table.
drop function if exists public.search_public_work_scores();

create or replace function public.search_public_work_baseline()
returns table (max_total_views bigint, max_like_count bigint)
language sql stable security definer set search_path = '' as $$
  -- Set-based copy of world_work_reader_visible (0033): live, non-branch-draft, non-blinded work
  -- with >= 1 live published chapter (implied by grouping those chapters). Calling the helper per
  -- work costs one SECURITY DEFINER call per public work, which dominated the whole search; the
  -- DB test pins this population against world_work_reader_visible so drift fails loudly.
  with public_views as materialized (
    select c.work_id, sum(greatest(c.view_count, 0))::bigint as total_views
    from public.chapters c
    join public.works w on w.id = c.work_id
    where c.is_published and c.deleted_at is null
      and w.deleted_at is null and not w.is_branch_draft and not w.admin_blinded
    group by c.work_id
  )
  select (select max(v.total_views) from public_views v),
         (select max(l.n) from (select count(*)::bigint as n from public.work_likes k
                                  join public_views v on v.work_id = k.work_id
                                 group by k.work_id) l);
$$;

create or replace function public.search_public_work_scores(p_ids uuid[])
returns table (
  id uuid, owner_id uuid, title text, synopsis text, cover_image_url text, genre text,
  serial_status text, created_at timestamptz, latest_published_at timestamptz,
  chapter_count bigint, total_views bigint, like_count bigint, ctr numeric, popularity_score integer
)
language sql stable security definer set search_path = '' as $$
  with public_works as materialized (
    select w.id, w.owner_id, w.title, w.synopsis, w.cover_image_url,
           w.genre, w.serial_status, w.created_at
    from public.works w
    where w.id in (select u.id from unnest(p_ids) as u(id))
      -- world_work_reader_visible (0033) inlined set-based, like search_public_work_baseline; the
      -- published-chapter half is enforced by the inner join with chapter_metrics below.
      and w.deleted_at is null and not w.is_branch_draft and not w.admin_blinded
  ), chapter_views as (
    select c.work_id, c.id, c.order_index, c.published_at, greatest(c.view_count, 0) as views
    from public.chapters c join public_works w on w.id = c.work_id
    where c.is_published and c.deleted_at is null
  ), adjacent as (
    select c.*, lag(c.views) over (partition by c.work_id order by c.order_index, c.id) as prev_views
    from chapter_views c
  ), chapter_metrics as (
    select c.work_id, count(*) as chapter_count, sum(c.views) as total_views,
           max(c.published_at) as latest_published_at,
           coalesce(avg(case when c.prev_views > 0 then least(c.views::numeric / c.prev_views, 1)
                             when c.prev_views is not null then 0::numeric end), 0) as ctr
    from adjacent c group by c.work_id
  ), likes as (
    select l.work_id, count(*) as like_count
    from public.work_likes l join public_works w on w.id = l.work_id group by l.work_id
  ), raw_metrics as (
    select w.*, c.chapter_count, c.total_views, c.latest_published_at, c.ctr,
           coalesce(l.like_count, 0::bigint) as like_count
    from public_works w join chapter_metrics c on c.work_id = w.id
    left join likes l on l.work_id = w.id
  )
  select r.id, r.owner_id, r.title, r.synopsis, r.cover_image_url, r.genre, r.serial_status,
         r.created_at, r.latest_published_at, r.chapter_count, r.total_views::bigint, r.like_count, r.ctr,
         round(100 * (
           0.4 * coalesce(r.total_views::numeric / nullif(b.max_total_views, 0), 0)
           + 0.3 * coalesce(r.like_count::numeric / nullif(b.max_like_count, 0), 0)
           + 0.3 * least(greatest(r.ctr, 0), 1)))::integer
  from raw_metrics r cross join public.search_public_work_baseline() b;
$$;

revoke all on function public.search_normalize_term(text), public.search_normalize_tag(text),
  public.search_term_is_sensitive(text), public.search_safe_term(text),
  public.search_like_pattern(text, boolean), public.search_assert_admin(),
  public.search_public_work_baseline(), public.search_public_work_scores(uuid[])
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Tag writes (owner only, atomic full replace, max 10)
-- ---------------------------------------------------------------------------
create or replace function public.replace_work_tags(p_work_id uuid, p_tags text[])
returns text[] language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_tags text[] := '{}';
  v_raw text;
  v_tag text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if v_uid is null or not public.user_can_write(v_uid) then
    raise exception 'write_access_denied' using errcode = '42501';
  end if;
  perform 1 from public.works w
   where w.id = p_work_id and w.owner_id = v_uid and w.deleted_at is null for update;
  if not found then
    raise exception 'work_not_found' using errcode = '42501';
  end if;
  if p_tags is null then
    raise exception 'invalid_tag' using errcode = '22023';
  end if;
  foreach v_raw in array p_tags loop
    v_tag := public.search_normalize_tag(v_raw);
    if v_raw is null or v_tag !~ '^[0-9a-z_가-힣ㄱ-ㅎㅏ-ㅣ]{1,20}$' then
      raise exception 'invalid_tag' using errcode = '22023';
    end if;
    if not v_tag = any(v_tags) then
      v_tags := v_tags || v_tag;
    end if;
  end loop;
  if coalesce(array_length(v_tags, 1), 0) > 10 then
    raise exception 'too_many_tags' using errcode = '22023';
  end if;
  delete from public.work_tags t where t.work_id = p_work_id;
  insert into public.work_tags (work_id, tag, position)
    select p_work_id, x.tag, x.n::smallint from unnest(v_tags) with ordinality as x(tag, n);
  return v_tags;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Public search RPCs (anon + authenticated)
-- ---------------------------------------------------------------------------
create or replace function public.search_public_works(
  p_query text, p_offset integer default 0, p_limit integer default 20
)
returns table (
  id uuid, title text, synopsis text, cover_image_url text, genre text, serial_status text,
  author_id uuid, pen_name text, tags text[], created_at timestamptz, latest_published_at timestamptz,
  chapter_count bigint, total_views bigint, like_count bigint, ctr numeric, popularity_score integer,
  match_group integer
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_pattern text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_pattern := public.search_like_pattern(p_query);
  return query
  -- Candidates first (both branches can use their trigram index), metrics only for them.
  with candidates as materialized (
    select x.id, min(x.grp) as grp
    from (select w.id, 1 as grp from public.works w where w.title ilike v_pattern
          union all
          select t.work_id, 2 from public.work_tags t where t.tag ilike v_pattern) x
    group by x.id
  ),
  matched as (
    select s.*, c.grp
    from public.search_public_work_scores(array(select c.id from candidates c)) s
    join candidates c on c.id = s.id
  )
  select m.id, m.title, m.synopsis, m.cover_image_url, m.genre, m.serial_status, m.owner_id,
         case when p.deleted_at is null then nullif(btrim(p.pen_name), '') end,
         coalesce((select array_agg(t.tag order by t.position, t.tag) from public.work_tags t
                    where t.work_id = m.id), '{}'::text[]),
         m.created_at, m.latest_published_at, m.chapter_count, m.total_views, m.like_count, m.ctr,
         m.popularity_score, m.grp
  from matched m left join public.profiles p on p.id = m.owner_id
  order by m.grp, m.popularity_score desc, m.created_at desc, m.id
  limit least(greatest(coalesce(p_limit, 20), 0), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.list_public_works_by_tag(
  p_tag text, p_offset integer default 0, p_limit integer default 20
)
returns table (
  id uuid, title text, synopsis text, cover_image_url text, genre text, serial_status text,
  author_id uuid, pen_name text, tags text[], created_at timestamptz, latest_published_at timestamptz,
  chapter_count bigint, total_views bigint, like_count bigint, ctr numeric, popularity_score integer
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_tag text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_tag := public.search_normalize_tag(p_tag);
  if p_tag is null or v_tag !~ '^[0-9a-z_가-힣ㄱ-ㅎㅏ-ㅣ]{1,20}$' then
    raise exception 'invalid_tag' using errcode = '22023';
  end if;
  return query
  select s.id, s.title, s.synopsis, s.cover_image_url, s.genre, s.serial_status, s.owner_id,
         case when p.deleted_at is null then nullif(btrim(p.pen_name), '') end,
         coalesce((select array_agg(t.tag order by t.position, t.tag) from public.work_tags t
                    where t.work_id = s.id), '{}'::text[]),
         s.created_at, s.latest_published_at, s.chapter_count, s.total_views, s.like_count, s.ctr,
         s.popularity_score
  from public.search_public_work_scores(
         array(select t.work_id from public.work_tags t where t.tag = v_tag)) s
  left join public.profiles p on p.id = s.owner_id
  order by s.popularity_score desc, s.created_at desc, s.id
  limit least(greatest(coalesce(p_limit, 20), 0), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.search_public_tags(p_query text, p_limit integer default 10)
returns table (tag text, work_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_pattern text;
  v_exact text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_pattern := public.search_like_pattern(p_query);
  v_exact := pg_catalog.lower(public.search_normalize_term(p_query));
  return query
  select t.tag, count(*)::bigint as n
  from public.work_tags t
  where t.tag ilike v_pattern and public.world_work_reader_visible(t.work_id)
  group by t.tag
  order by (t.tag = v_exact) desc, count(*) desc, t.tag
  limit least(greatest(coalesce(p_limit, 10), 0), 50);
end;
$$;

create or replace function public.search_public_authors(p_query text, p_limit integer default 5)
returns table (author_id uuid, pen_name text, pen_name_bio text, work_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_pattern text;
  v_prefix text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_pattern := public.search_like_pattern(p_query);
  v_prefix := public.search_like_pattern(p_query, true);
  return query
  select p.id, p.pen_name, p.pen_name_bio, count(w.id)::bigint
  from public.profiles p
  join public.works w on w.owner_id = p.id and public.world_work_reader_visible(w.id)
  where p.deleted_at is null and nullif(btrim(p.pen_name), '') is not null
    and p.pen_name ilike v_pattern
  group by p.id, p.pen_name, p.pen_name_bio
  order by (p.pen_name ilike v_prefix) desc, count(w.id) desc, p.pen_name, p.id
  limit least(greatest(coalesce(p_limit, 5), 0), 50);
end;
$$;

create or replace function public.get_search_counts(p_query text)
returns table (work_count bigint, tag_count bigint, author_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_pattern text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_pattern := public.search_like_pattern(p_query);
  return query
  select
    -- Index-friendly union of title/tag matches; visibility is checked only for matched ids.
    (select count(*) from (select w.id from public.works w where w.title ilike v_pattern
                           union
                           select t.work_id from public.work_tags t where t.tag ilike v_pattern) x
      where public.world_work_reader_visible(x.id))::bigint,
    (select count(distinct t.tag) from public.work_tags t
      where t.tag ilike v_pattern and public.world_work_reader_visible(t.work_id))::bigint,
    (select count(*) from public.profiles p
      where p.deleted_at is null and nullif(btrim(p.pen_name), '') is not null
        and p.pen_name ilike v_pattern
        and exists (select 1 from public.works w
                     where w.owner_id = p.id and public.world_work_reader_visible(w.id)))::bigint;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Search log and popular terms (D-03, D-05)
-- ---------------------------------------------------------------------------
create or replace function public.record_search_query(p_term text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_term text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_term := public.search_safe_term(p_term);
  if p_term is null or v_term is null then
    return false;
  end if;
  insert into public.search_queries (term) values (v_term);
  return true;
end;
$$;

create or replace function public.list_popular_search_terms(p_limit integer default 5)
returns table (term text, search_count bigint)
language sql stable security definer set search_path = '' as $$
  select q.term, count(*)::bigint
  from public.search_queries q
  where public.mcp_reject_oauth_caller()
    and q.created_at >= now() - interval '7 days'
    and public.search_safe_term(q.term) is not null
    and not exists (select 1 from public.search_hidden_terms h where h.term = q.term)
  group by q.term
  having count(*) >= 3
  order by count(*) desc, q.term
  limit least(greatest(coalesce(p_limit, 5), 0), 20);
$$;

-- ---------------------------------------------------------------------------
-- 7. Admin RPCs (authenticated active admin or service role)
-- ---------------------------------------------------------------------------
create or replace function public.save_search_featured_slots(p_slots integer) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  perform public.search_assert_admin();
  if p_slots is null or p_slots not between 0 and 5 then
    raise exception 'invalid_slots' using errcode = '22023';
  end if;
  insert into public.search_settings (id, featured_slots, updated_at) values (true, p_slots, now())
  on conflict (id) do update set featured_slots = excluded.featured_slots, updated_at = excluded.updated_at;
  return p_slots;
end;
$$;

create or replace function public.add_search_featured_term(p_term text)
returns table (term text, "position" integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_term text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_term := public.search_normalize_term(p_term);
  perform public.search_assert_admin();
  if p_term is null or char_length(v_term) not between 2 and 20 or v_term ~ '[[:cntrl:]]'
     or public.search_term_is_sensitive(v_term) then
    raise exception 'invalid_term' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('search_featured_terms', 0));
  if exists (select 1 from public.search_featured_terms f where lower(f.term) = lower(v_term)) then
    raise exception 'duplicate_term' using errcode = '23505';
  end if;
  if (select count(*) from public.search_featured_terms) >= 20 then
    raise exception 'too_many_terms' using errcode = '22023';
  end if;
  insert into public.search_featured_terms (term, position)
    select v_term, coalesce(max(f.position), 0) + 1 from public.search_featured_terms f;
  return query select f.term, f.position from public.search_featured_terms f order by f.position;
end;
$$;

create or replace function public.move_search_featured_term(p_term text, p_direction text)
returns table (term text, "position" integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_term text;
  v_pos integer;
  v_other text;
  v_other_pos integer;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_term := public.search_normalize_term(p_term);
  perform public.search_assert_admin();
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception 'invalid_direction' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('search_featured_terms', 0));
  select f.position into v_pos from public.search_featured_terms f where lower(f.term) = lower(v_term);
  if v_pos is null then
    raise exception 'term_not_found' using errcode = '22023';
  end if;
  select f.term, f.position into v_other, v_other_pos from public.search_featured_terms f
   where case when p_direction = 'up' then f.position < v_pos else f.position > v_pos end
   order by case when p_direction = 'up' then -f.position else f.position end
   limit 1;
  if v_other is not null then
    update public.search_featured_terms f
       set position = case when f.term = v_other then v_pos else v_other_pos end
     where lower(f.term) = lower(v_term) or f.term = v_other;
  end if;
  return query select f.term, f.position from public.search_featured_terms f order by f.position;
end;
$$;

create or replace function public.delete_search_featured_term(p_term text)
returns table (term text, "position" integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_term text;
  v_pos integer;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_term := public.search_normalize_term(p_term);
  perform public.search_assert_admin();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('search_featured_terms', 0));
  delete from public.search_featured_terms f where lower(f.term) = lower(v_term) returning f.position into v_pos;
  if v_pos is null then
    raise exception 'term_not_found' using errcode = '22023';
  end if;
  update public.search_featured_terms f set position = f.position - 1 where f.position > v_pos;
  return query select f.term, f.position from public.search_featured_terms f order by f.position;
end;
$$;

create or replace function public.set_search_term_hidden(p_term text, p_hidden boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_term text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_term := pg_catalog.lower(public.search_normalize_term(p_term));
  perform public.search_assert_admin();
  if p_term is null or p_hidden is null or char_length(v_term) not between 2 and 50 or v_term ~ '[[:cntrl:]]' then
    raise exception 'invalid_term' using errcode = '22023';
  end if;
  if p_hidden then
    insert into public.search_hidden_terms (term) values (v_term) on conflict (term) do nothing;
  else
    delete from public.search_hidden_terms h where h.term = v_term;
  end if;
  return p_hidden;
end;
$$;

-- 7-day popular candidates (>= 3, PII excluded) plus every hidden term, for /admin/search.
create or replace function public.list_search_term_moderation(p_limit integer default 50)
returns table (term text, search_count bigint, hidden boolean, hidden_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  perform public.search_assert_admin();
  return query
  with counts as (
    select q.term, count(*)::bigint as n
    from public.search_queries q
    where q.created_at >= now() - interval '7 days' and public.search_safe_term(q.term) is not null
    group by q.term
  )
  select coalesce(c.term, h.term), coalesce(c.n, 0::bigint), h.term is not null, h.hidden_at
  from (select * from counts where n >= 3) c
  full join public.search_hidden_terms h on h.term = c.term
  order by coalesce(c.n, 0) desc, coalesce(c.term, h.term)
  limit least(greatest(coalesce(p_limit, 50), 0), 200);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.replace_work_tags(uuid, text[]),
  public.search_public_works(text, integer, integer),
  public.list_public_works_by_tag(text, integer, integer),
  public.search_public_tags(text, integer),
  public.search_public_authors(text, integer),
  public.get_search_counts(text),
  public.record_search_query(text),
  public.list_popular_search_terms(integer),
  public.save_search_featured_slots(integer),
  public.add_search_featured_term(text),
  public.move_search_featured_term(text, text),
  public.delete_search_featured_term(text),
  public.set_search_term_hidden(text, boolean),
  public.list_search_term_moderation(integer)
  from public, anon, authenticated, service_role;
grant execute on function
  public.search_public_works(text, integer, integer),
  public.list_public_works_by_tag(text, integer, integer),
  public.search_public_tags(text, integer),
  public.search_public_authors(text, integer),
  public.get_search_counts(text),
  public.record_search_query(text),
  public.list_popular_search_terms(integer)
  to anon, authenticated;
grant execute on function public.replace_work_tags(uuid, text[]) to authenticated;
grant execute on function
  public.save_search_featured_slots(integer),
  public.add_search_featured_term(text),
  public.move_search_featured_term(text, text),
  public.delete_search_featured_term(text),
  public.set_search_term_hidden(text, boolean),
  public.list_search_term_moderation(integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
