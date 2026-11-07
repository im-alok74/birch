-- 1. Tax invoice numbers: one unbroken series per financial year (BR/26-27/000001), given to an order when its payment is recorded.
alter table public.orders add column invoice_no text;
create unique index orders_invoice_no_idx on public.orders (cafe_id, invoice_no) where invoice_no is not null;

create table public.invoice_counters (
  cafe_id uuid not null references public.cafes on delete cascade,
  fy text not null,
  last int not null default 0,
  primary key (cafe_id, fy)
);
alter table public.invoice_counters enable row level security; -- no policies: only the trigger below touches it

create function public.assign_invoice_no() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ist date := (now() at time zone 'Asia/Kolkata')::date;
  y int := extract(year from ist)::int; m int := extract(month from ist)::int; fin_year text; n int;
begin
  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid' and new.invoice_no is null then
    -- India's financial year runs April to March.
    fin_year := case when m >= 4 then lpad((y % 100)::text, 2, '0') || '-' || lpad(((y + 1) % 100)::text, 2, '0')
               else lpad(((y - 1) % 100)::text, 2, '0') || '-' || lpad((y % 100)::text, 2, '0') end;
    insert into public.invoice_counters (cafe_id, fy, last) values (new.cafe_id, fin_year, 1)
      on conflict (cafe_id, fy) do update set last = public.invoice_counters.last + 1 returning last into n;
    new.invoice_no := 'BR/' || fin_year || '/' || lpad(n::text, 6, '0');
  end if;
  return new;
end $$;
revoke execute on function public.assign_invoice_no() from public, anon, authenticated;
create trigger assign_invoice before update of payment_status on public.orders for each row execute function public.assign_invoice_no();

-- 2. Guest-facing wording: the restaurant, not "the cafe".
do $$
declare def text;
begin
  for def in select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'place_order' loop
    if position('The cafe is closed' in def) > 0 then execute replace(def, 'The cafe is closed', 'The restaurant is closed'); end if;
  end loop;
end $$;

-- 3. Daily sales totals, kept forever (tiny), so old orders can be trimmed without losing the numbers.
create table public.sales_daily (
  cafe_id uuid not null references public.cafes on delete cascade,
  day date not null,
  orders int not null,
  revenue numeric(12,2) not null,
  tax numeric(12,2) not null,
  primary key (cafe_id, day)
);
alter table public.sales_daily enable row level security;
create policy staff_read on public.sales_daily for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));

-- The nightly job (03:00 India time): refresh daily totals, then trim data that is no longer needed.
--   waiter calls 30 days, order history events 90 days, audit log 180 days, customer details on orders 12 months,
--   order lines 24 months, room bookings and banquet enquiries 2 years. Orders themselves (totals, invoice numbers) stay.
create function public.nightly_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sales_daily (cafe_id, day, orders, revenue, tax)
  select cafe_id, (placed_at at time zone 'Asia/Kolkata')::date, count(*), coalesce(sum(total), 0), coalesce(sum(tax), 0)
    from public.orders where status <> 'cancelled' and placed_at > now() - interval '3 days' group by 1, 2
  on conflict (cafe_id, day) do update set orders = excluded.orders, revenue = excluded.revenue, tax = excluded.tax;
  delete from public.service_requests where created_at < now() - interval '30 days';
  delete from public.order_events where created_at < now() - interval '90 days';
  delete from public.audit_log where created_at < now() - interval '180 days';
  update public.orders set guest_name = null, guest_phone = null, delivery_address = null, delivery_lat = null, delivery_lng = null, note = null
   where placed_at < now() - interval '12 months' and (guest_phone is not null or guest_name is not null or delivery_address is not null);
  delete from public.order_items where order_id in (select id from public.orders where placed_at < now() - interval '24 months');
  delete from public.room_bookings where created_at < now() - interval '2 years';
  delete from public.banquet_enquiries where created_at < now() - interval '2 years';
end $$;
revoke execute on function public.nightly_cleanup() from public, anon, authenticated;

-- Schedule it with pg_cron when the database has it (Supabase does; a plain Postgres may not).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('birch-nightly-cleanup', '30 21 * * *', 'select public.nightly_cleanup()');
  end if;
end $$;
