begin;

-- Phase 05 BUG-02 (2026-12-24): 토스에서 취소된 충전의 토큰 회수와 환불 요청.
--
-- 정책(사용자 결정, 환불 조건은 법률 검토 전 임시 기준):
--   * 취소 금액 비율로 회수하고 소수점은 사용자에게 유리하게 버린다. 전액 취소면 전부 회수한다.
--   * 이미 쓴 토큰은 남은 잔액까지만 회수하고 모자란 양을 주문에 기록한다. 이후 충전에서 자동으로 빼지 않는다.
--   * 소장한 회차와 작가 크레딧은 되돌리지 않는다.
-- 원장은 추가 전용이다. 회수는 새 음수 행(toss_refund)으로만 남긴다. 기존 주문은 바꾸지 않는다.
--
-- 배포 순서: 이 마이그레이션을 먼저 적용한 뒤 앱을 배포한다. 새 결제 알림 코드가 settle_topup_order를 부른다.

alter table public.payment_orders
  add column canceled_amount_krw integer not null default 0,
  add column reclaimed_tokens bigint not null default 0,
  add column reclaim_shortfall_tokens bigint not null default 0,
  add column last_canceled_at timestamptz,
  add constraint payment_orders_canceled_amount_check
    check (canceled_amount_krw between 0 and amount_krw),
  add constraint payment_orders_reclaim_check
    check (reclaimed_tokens >= 0 and reclaim_shortfall_tokens >= 0
      and reclaimed_tokens + reclaim_shortfall_tokens <= token_amount);

comment on column public.payment_orders.canceled_amount_krw is
  '토스 재조회로 확인한 취소 누계. 늘어나기만 하므로 순서가 바뀐 알림이나 오래된 조회 결과가 되돌리지 못한다.';
comment on column public.payment_orders.reclaim_shortfall_tokens is
  '이미 써서 회수하지 못한 토큰. 기록만 하며 이후 충전에서 자동으로 빼지 않는다.';

create table public.payment_refund_requests (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.payment_orders(order_id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 500),
  status text not null default 'requested' check (status in ('requested', 'completed', 'rejected')),
  response_note text check (response_note is null or char_length(response_note) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  constraint payment_refund_requests_resolution_check
    check ((status = 'requested') = (resolved_at is null)),
  constraint payment_refund_requests_note_check
    check (status <> 'rejected' or response_note is not null)
);
create unique index payment_refund_requests_open_idx
  on public.payment_refund_requests(order_id) where status = 'requested';
create index payment_refund_requests_user_idx on public.payment_refund_requests(user_id, created_at desc);
create index payment_refund_requests_queue_idx
  on public.payment_refund_requests(created_at) where status = 'requested';

alter table public.payment_refund_requests enable row level security;
create policy payment_refund_requests_select_own on public.payment_refund_requests
  for select using (auth.uid() = user_id);
-- 0038과 같은 경계: OAuth(MCP) 토큰은 결제 정보를 읽지 못한다.
create policy oauth_browser_only on public.payment_refund_requests
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

revoke all on public.payment_refund_requests from public, anon, authenticated;
-- resolved_by(관리자 ID)는 사용자에게 주지 않는다.
grant select (id, order_id, user_id, reason, status, response_note, created_at, resolved_at)
  on public.payment_refund_requests to authenticated;
grant all on public.payment_refund_requests to service_role;

-- 적립과 회수의 유일한 경로. p_canceled_amount_krw는 토스를 다시 조회해 얻은 취소 누계다.
-- 주문 행을 잠그므로 적립과 취소가 겹쳐도 한 번에 하나만 처리되고, 몇 번을 불러도 결과가 같다.
create function public.settle_topup_order(p_order_id text, p_canceled_amount_krw integer)
returns jsonb
language plpgsql set search_path = public as $$
declare
  v_order payment_orders%rowtype;
  v_canceled integer;
  v_credited boolean;
  v_target bigint := 0;
  v_due bigint := 0;
  v_take bigint := 0;
  v_balance bigint;
begin
  select * into v_order from payment_orders where order_id = p_order_id for update;
  if not found then raise exception 'topup_order_not_found'; end if;
  if p_canceled_amount_krw is null or p_canceled_amount_krw < 0
     or p_canceled_amount_krw > v_order.amount_krw then
    raise exception 'invalid_canceled_amount';
  end if;

  v_canceled := greatest(v_order.canceled_amount_krw, p_canceled_amount_krw);
  -- 0071 이전 코드가 원장만 쓰고 credited_at을 못 남긴 주문도 적립된 것으로 본다.
  v_credited := v_order.credited_at is not null or exists(
    select 1 from ledger_entries
     where wallet_id = v_order.user_id and reference_type = 'toss_topup' and reference_id = p_order_id);

  -- 적립 전에 전액 취소된 주문은 적립하지 않는다. 일부만 취소됐으면 전량 적립한 뒤 취소분을 회수한다.
  if not v_credited and v_canceled < v_order.amount_krw then
    perform apply_wallet_delta(
      v_order.user_id, v_order.token_amount, 'toss_topup', p_order_id, 'topup:' || v_order.tier_id);
    v_credited := true;
  end if;

  if v_credited and v_canceled > 0 then
    v_target := case when v_canceled = v_order.amount_krw then v_order.token_amount
      else floor(v_order.token_amount::numeric * v_canceled / v_order.amount_krw)::bigint end;
    v_due := greatest(v_target - v_order.reclaimed_tokens - v_order.reclaim_shortfall_tokens, 0);
  end if;

  if v_due > 0 then
    select balance into v_balance from wallets where id = v_order.user_id for update;
    if not found then raise exception 'wallet_not_found'; end if;
    v_take := least(v_balance, v_due);
    if v_take > 0 then
      -- 취소 누계가 키라서 같은 취소는 원장에 한 번만 남는다.
      perform apply_wallet_delta(
        v_order.user_id, -v_take, 'toss_refund', p_order_id || ':' || v_canceled, 'topup_cancel:' || v_order.tier_id);
    end if;
  end if;

  update payment_orders set
    credited_at = case when v_credited then coalesce(credited_at, now()) else credited_at end,
    last_canceled_at = case when v_canceled > canceled_amount_krw then now() else last_canceled_at end,
    canceled_amount_krw = v_canceled,
    reclaimed_tokens = reclaimed_tokens + v_take,
    reclaim_shortfall_tokens = reclaim_shortfall_tokens + (v_due - v_take)
  where order_id = p_order_id;

  if v_canceled > v_order.canceled_amount_krw then
    update payment_refund_requests set status = 'completed', resolved_at = now()
     where order_id = p_order_id and status = 'requested';
  end if;

  return jsonb_build_object(
    'credited', v_credited,
    'canceledAmountKrw', v_canceled,
    'reclaimedNow', v_take,
    'shortfallNow', v_due - v_take);
end;
$$;
revoke all on function public.settle_topup_order(text, integer) from public, anon, authenticated;
grant execute on function public.settle_topup_order(text, integer) to service_role;

-- 서버 액션이 세션에서 얻은 사용자 ID로만 부른다. 정지된 사용자도 환불은 요청할 수 있다.
create function public.request_topup_refund(p_user_id uuid, p_order_id text, p_reason text)
returns uuid
language plpgsql set search_path = public as $$
declare
  v_order payment_orders%rowtype;
  v_id uuid;
begin
  select * into v_order from payment_orders
   where order_id = p_order_id and user_id = p_user_id for update;
  if not found then raise exception 'topup_order_not_found'; end if;
  if v_order.credited_at is null or v_order.canceled_amount_krw >= v_order.amount_krw then
    raise exception 'refund_not_available';
  end if;
  insert into payment_refund_requests(order_id, user_id, reason)
    values (p_order_id, p_user_id, nullif(btrim(p_reason), ''))
    on conflict (order_id) where status = 'requested' do nothing
    returning id into v_id;
  if v_id is null then
    select id into v_id from payment_refund_requests where order_id = p_order_id and status = 'requested';
  end if;
  return v_id;
end;
$$;
revoke all on function public.request_topup_refund(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_topup_refund(uuid, text, text) to service_role;

notify pgrst, 'reload schema';
commit;
