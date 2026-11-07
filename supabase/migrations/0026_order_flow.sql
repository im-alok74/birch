-- Order flow for Birch:
--   guest orders arrive "received" -> staff Confirm (kitchen starts, KOT prints) -> Served.
--   Delivery: staff call to verify, then "Payment received" confirms it and sends it to the kitchen.
--   Payment is always offline (UPI QR or cash), recorded by staff. The bill prints only after payment.
--   Orders typed in by a waiter on a guest's behalf are confirmed at once.

alter table public.orders
  add column confirmed_at timestamptz,
  add column kot_printed_at timestamptz;

-- ---- Calling a waiter without a table code (everyone scans the same QR now) -------------------------------------------------
alter table public.service_requests alter column bench_id drop not null;
alter table public.service_requests add column table_hint text;
alter table public.service_requests add constraint service_requests_place check (bench_id is not null or table_hint is not null);

-- A guest who has not ordered: "Call a waiter" from the scan page, with the table number they typed.
create function public.call_waiter(p_table text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t text := left(trim(coalesce(p_table, '')), 20); c uuid; existing uuid; recent int; sid uuid;
begin
  if t = '' then raise exception 'Enter your table number'; end if;
  select id into c from public.cafes order by created_at limit 1;
  select id into existing from public.service_requests
   where cafe_id = c and kind = 'waiter' and status = 'open' and lower(table_hint) = lower(t) and created_at > now() - interval '15 minutes' limit 1;
  if existing is not null then return jsonb_build_object('id', existing, 'duplicate', true); end if;
  select count(*) into recent from public.service_requests where cafe_id = c and created_at > now() - interval '10 minutes';
  if recent >= 40 then raise exception 'Please wait, the staff has been notified'; end if;
  insert into public.service_requests (cafe_id, table_hint, kind) values (c, t, 'waiter') returning id into sid;
  return jsonb_build_object('id', sid, 'duplicate', false);
end $$;

-- A guest with a dine-in order: waiter or bill for their table. The unguessable order id shows the order is theirs.
create function public.request_service_for_order(p_order uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o record; existing uuid; recent int; sid uuid;
begin
  if p_kind not in ('waiter', 'bill') then raise exception 'Unknown request'; end if;
  select cafe_id, bench_id, table_hint, order_type into o from public.orders where id = p_order;
  if not found or o.order_type <> 'dine_in' then raise exception 'This order is not at a table'; end if;
  select id into existing from public.service_requests
   where cafe_id = o.cafe_id and kind = p_kind and status = 'open' and created_at > now() - interval '15 minutes'
     and ((o.bench_id is not null and bench_id = o.bench_id) or (o.bench_id is null and lower(table_hint) = lower(o.table_hint))) limit 1;
  if existing is not null then return jsonb_build_object('id', existing, 'duplicate', true); end if;
  select count(*) into recent from public.service_requests where cafe_id = o.cafe_id and created_at > now() - interval '10 minutes';
  if recent >= 40 then raise exception 'Please wait, the staff has been notified'; end if;
  insert into public.service_requests (cafe_id, bench_id, table_hint, kind) values (o.cafe_id, o.bench_id, o.table_hint, p_kind) returning id into sid;
  return jsonb_build_object('id', sid, 'duplicate', false);
end $$;

revoke execute on function public.call_waiter(text), public.request_service_for_order(uuid, text) from public;
grant execute on function public.call_waiter(text), public.request_service_for_order(uuid, text) to anon, authenticated;

-- ---- Staff actions ------------------------------------------------------------------------------------------------------------
-- Confirm a new order: the kitchen starts it. For delivery, p_paid = true records the offline payment in the same step.
create function public.confirm_order(p_id uuid, p_paid boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found'; end if;
  if (select public.staff_role(o.cafe_id)) is null then raise exception 'Not allowed'; end if;
  if o.status <> 'received' then raise exception 'This order is already confirmed or closed'; end if;
  update public.orders
     set status = 'preparing', confirmed_at = now(),
         payment_status = case when p_paid and payment_status = 'unpaid' and payment_method = 'counter' then 'paid' else payment_status end
   where id = p_id;
end $$;

-- Served (or delivered): from confirmed straight to done.
create function public.serve_order(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found'; end if;
  if (select public.staff_role(o.cafe_id)) is null then raise exception 'Not allowed'; end if;
  if o.status not in ('preparing', 'ready') then raise exception 'Confirm the order first'; end if;
  update public.orders set status = 'served' where id = p_id;
end $$;

-- The screen with the printer claims a ticket before printing it, so two screens never print the same order twice.
create function public.claim_kot_print(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c uuid; got uuid;
begin
  select cafe_id into c from public.orders where id = p_id;
  if c is null or (select public.staff_role(c)) is null then raise exception 'Not allowed'; end if;
  update public.orders set kot_printed_at = now()
   where id = p_id and kot_printed_at is null and status in ('preparing', 'ready', 'served') returning id into got;
  return got is not null;
end $$;

revoke execute on function public.confirm_order(uuid, boolean), public.serve_order(uuid), public.claim_kot_print(uuid) from public, anon;
grant execute on function public.confirm_order(uuid, boolean), public.serve_order(uuid), public.claim_kot_print(uuid) to authenticated;

-- An order typed in by signed-in staff for a guest (waiter's phone) is confirmed at once, except delivery,
-- which always waits for the verification call and the payment.
create function public.auto_confirm_staff_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.order_type <> 'delivery' and (select public.staff_role(new.cafe_id)) is not null then
    new.status := 'preparing';
    new.confirmed_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.auto_confirm_staff_order() from public, anon, authenticated;
create trigger auto_confirm_staff_order before insert on public.orders
  for each row execute function public.auto_confirm_staff_order();
