-- Settlement after billing, and company (B2B) GST details on restaurant invoices.
--
--   Every paid restaurant bill now records how it was paid: cash, UPI, card, or sent to a hotel room (paid_room). A bill can
--   be split across them. The day-close report adds these up per day, with the hotel's payments, so the cash in the drawer
--   can be counted against what the system expects.
--   A guest who wants a GST invoice for their company gives its name and GSTIN (and address); they print on the bill.

alter table public.orders
  add column paid_cash numeric(10,2) not null default 0 check (paid_cash >= 0),
  add column paid_upi numeric(10,2) not null default 0 check (paid_upi >= 0),
  add column paid_card numeric(10,2) not null default 0 check (paid_card >= 0),
  add column paid_room numeric(10,2) not null default 0 check (paid_room >= 0),
  add column settled_at timestamptz,
  add column settled_by uuid,
  add column stay_id uuid references public.hotel_stays on delete set null,
  add column buyer_name text check (length(buyer_name) <= 100),
  add column buyer_gstin text check (buyer_gstin is null or public.gstin_ok(buyer_gstin)),
  add column buyer_address text check (length(buyer_address) <= 200);
create index orders_settled_idx on public.orders (cafe_id, settled_at) where settled_at is not null;
create index on public.orders (stay_id) where stay_id is not null;

-- When a bill becomes paid, stamp the time. Older screens (and online delivery, paid by UPI before it goes to the kitchen)
-- mark it paid without saying how: delivery is UPI by the restaurant's rule; anything else shows as "not recorded".
create function public.stamp_settlement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid' then
    new.settled_at := coalesce(new.settled_at, now());
    new.settled_by := coalesce(new.settled_by, (select auth.uid()));
    if new.paid_cash + new.paid_upi + new.paid_card + new.paid_room = 0 and new.order_type = 'delivery' then new.paid_upi := new.total; end if;
  end if;
  return new;
end $$;
revoke execute on function public.stamp_settlement() from public, anon, authenticated;
create trigger stamp_settlement before update on public.orders for each row execute function public.stamp_settlement();

-- Settle a bill: how it was paid, and the company details if the guest wants a GST invoice.
--   p_cash + p_upi + p_card must equal the total, or p_stay sends the whole bill to that hotel room (paid at check-out).
create function public.settle_order(p_id uuid, p_cash numeric default 0, p_upi numeric default 0, p_card numeric default 0, p_stay uuid default null,
                                    p_buyer_name text default null, p_buyer_gstin text default null, p_buyer_address text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o record; s record; g text := nullif(upper(trim(coalesce(p_buyer_gstin, ''))), ''); inv text; room text;
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found'; end if;
  if (select public.staff_role(o.cafe_id)) is null then raise exception 'Not allowed'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled'; end if;
  if o.payment_status = 'paid' then return jsonb_build_object('invoice_no', o.invoice_no, 'duplicate', true); end if; -- a second press, or an offline retry
  if o.payment_method <> 'counter' or o.payment_status <> 'unpaid' then raise exception 'This order cannot be settled here'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the company''s GST certificate.'; end if;
  if g is not null and length(trim(coalesce(p_buyer_name, ''))) < 2 then raise exception 'Enter the company name for the GST invoice'; end if;
  p_cash := round(coalesce(p_cash, 0), 2); p_upi := round(coalesce(p_upi, 0), 2); p_card := round(coalesce(p_card, 0), 2);
  if p_stay is not null then
    select st.*, r.number as room_number into s from public.hotel_stays st join public.hotel_rooms r on r.id = st.room_id
     where st.id = p_stay and st.cafe_id = o.cafe_id and st.status = 'in_house' for update of st;
    if not found then raise exception 'That room has no guest now'; end if;
    room := s.room_number;
    p_cash := 0; p_upi := 0; p_card := 0;
  elsif p_cash < 0 or p_upi < 0 or p_card < 0 or abs(p_cash + p_upi + p_card - o.total) > 0.01 then
    raise exception 'Cash, UPI and card must add up to the bill total (Rs %)', o.total;
  end if;
  update public.orders
     set payment_status = 'paid', paid_cash = p_cash, paid_upi = p_upi, paid_card = p_card,
         paid_room = case when p_stay is not null then o.total else 0 end, stay_id = p_stay,
         settled_at = now(), settled_by = (select auth.uid()),
         buyer_name = coalesce(nullif(trim(p_buyer_name), ''), buyer_name), buyer_gstin = coalesce(g, buyer_gstin),
         buyer_address = coalesce(nullif(trim(p_buyer_address), ''), buyer_address)
   where id = p_id returning invoice_no into inv;
  if p_stay is not null then
    insert into public.folio_charges (cafe_id, stay_id, kind, description, sac, qty, rate, gst_percent, amount, tax, order_id)
    values (o.cafe_id, p_stay, 'food', 'Restaurant bill ' || coalesce(inv, '#' || o.order_no), '996331', 1, o.total, 0, o.total, 0, p_id);
  end if;
  return jsonb_build_object('invoice_no', inv, 'room', room);
end $$;

-- Add or correct the company details on a bill that is already paid (owner or manager), for example when the guest
-- asks for a GST invoice after paying. The amounts and the invoice number do not change.
create function public.set_order_buyer(p_id uuid, p_name text, p_gstin text, p_address text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o record; g text := nullif(upper(trim(coalesce(p_gstin, ''))), '');
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found'; end if;
  if coalesce((select public.staff_role(o.cafe_id)), '') not in ('owner', 'manager') then raise exception 'Only the owner or a manager can change the invoice details'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the company''s GST certificate.'; end if;
  if g is not null and length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Enter the company name for the GST invoice'; end if;
  update public.orders set buyer_name = nullif(trim(p_name), ''), buyer_gstin = g, buyer_address = nullif(trim(p_address), '') where id = p_id;
end $$;

-- Counter bills (POS, also made offline) record their payment the same way. The existing function is kept as the core
-- and this wrapper fills in the cash / UPI amounts and the company details.
alter function public.pos_sync_bill(jsonb) rename to pos_sync_bill_core;
revoke execute on function public.pos_sync_bill_core(jsonb) from public, anon, authenticated;

create function public.pos_sync_bill(p_bill jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb := public.pos_sync_bill_core(p_bill); v_pay text := p_bill ->> 'pay'; g text := nullif(upper(trim(coalesce(p_bill ->> 'buyer_gstin', ''))), ''); t numeric;
begin
  if coalesce((r ->> 'duplicate')::boolean, false) then return r; end if;
  -- A printed bill is never refused for a typo in the GSTIN: the bad GSTIN is left off and the owner can add it later.
  if g is not null and not public.gstin_ok(g) then g := null; end if;
  select total into t from public.orders where id = (r ->> 'id')::uuid;
  update public.orders set
    paid_cash = case v_pay when 'cash' then t when 'split' then coalesce((p_bill ->> 'cash_amount')::numeric, 0) else 0 end,
    paid_upi = case v_pay when 'upi' then t when 'split' then coalesce((p_bill ->> 'upi_amount')::numeric, 0) else 0 end,
    settled_at = case when v_pay = 'later' then null else coalesce(settled_at, (p_bill ->> 'placed_at')::timestamptz, now()) end,
    buyer_name = nullif(trim(coalesce(p_bill ->> 'buyer_name', '')), ''),
    buyer_gstin = case when nullif(trim(coalesce(p_bill ->> 'buyer_name', '')), '') is null then null else g end,
    buyer_address = nullif(trim(coalesce(p_bill ->> 'buyer_address', '')), '')
  where id = (r ->> 'id')::uuid;
  return r;
end $$;
revoke execute on function public.pos_sync_bill(jsonb) from public, anon;
grant execute on function public.pos_sync_bill(jsonb) to authenticated;

-- Day close: what came in on one India day, by how it was paid, for the restaurant and the hotel together.
create table public.day_closings (
  cafe_id uuid not null references public.cafes on delete cascade,
  day date not null,
  expected_cash numeric(12,2) not null,
  counted_cash numeric(12,2) not null,
  upi numeric(12,2) not null,
  card numeric(12,2) not null,
  report jsonb not null,
  note text check (length(note) <= 300),
  closed_by uuid default auth.uid(),
  closed_at timestamptz not null default now(),
  primary key (cafe_id, day)
);
alter table public.day_closings enable row level security;
create policy staff_read on public.day_closings for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));
create trigger audit after insert or update or delete on public.day_closings for each row execute function public.audit_trigger();

create function public.day_report(p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c uuid; a timestamptz := (p_day::timestamp at time zone 'Asia/Kolkata'); z timestamptz := ((p_day + 1)::timestamp at time zone 'Asia/Kolkata');
  sales jsonb; coll jsonb; hotel jsonb; hsales jsonb; dues jsonb;
begin
  select cafe_id into c from public.staff_roles where user_id = (select auth.uid()) and role in ('owner', 'manager') limit 1;
  if c is null then raise exception 'Only the owner or a manager can see the day close'; end if;
  -- Restaurant sales billed this day (by invoice time), whatever day they were paid.
  select jsonb_build_object('bills', count(*), 'subtotal', coalesce(sum(subtotal), 0), 'discount', coalesce(sum(discount), 0), 'tax', coalesce(sum(tax), 0),
           'delivery', coalesce(sum(delivery_charge), 0), 'total', coalesce(sum(total), 0),
           'b2b_bills', count(*) filter (where buyer_gstin is not null), 'b2b_total', coalesce(sum(total) filter (where buyer_gstin is not null), 0))
    into sales from public.orders where cafe_id = c and placed_at >= a and placed_at < z and status <> 'cancelled' and payment_status = 'paid';
  -- Restaurant money settled this day.
  select jsonb_build_object('cash', coalesce(sum(paid_cash), 0), 'upi', coalesce(sum(paid_upi), 0), 'card', coalesce(sum(paid_card), 0), 'room', coalesce(sum(paid_room), 0),
           'not_recorded', coalesce(sum(total) filter (where paid_cash + paid_upi + paid_card + paid_room = 0), 0), 'bills', count(*))
    into coll from public.orders where cafe_id = c and settled_at >= a and settled_at < z and status <> 'cancelled' and payment_status = 'paid';
  -- Bills served but still unpaid (pay later), and cancellations, for the day's orders.
  select jsonb_build_object('unpaid_bills', count(*) filter (where payment_status = 'unpaid' and status <> 'cancelled'),
           'unpaid_total', coalesce(sum(total) filter (where payment_status = 'unpaid' and status <> 'cancelled'), 0),
           'cancelled_bills', count(*) filter (where status = 'cancelled'), 'cancelled_total', coalesce(sum(total) filter (where status = 'cancelled'), 0))
    into dues from public.orders where cafe_id = c and placed_at >= a and placed_at < z;
  -- Hotel money received this day (advances, check-out payments, refunds as minus).
  select jsonb_build_object('cash', coalesce(sum(amount) filter (where mode = 'cash'), 0), 'upi', coalesce(sum(amount) filter (where mode = 'upi'), 0),
           'card', coalesce(sum(amount) filter (where mode = 'card'), 0), 'bank', coalesce(sum(amount) filter (where mode = 'bank'), 0),
           'company', coalesce(sum(amount) filter (where mode = 'company'), 0))
    into hotel from public.folio_payments where cafe_id = c and created_at >= a and created_at < z;
  -- Hotel invoices issued this day (check-outs).
  select jsonb_build_object('invoices', count(*), 'total', coalesce(sum(s.total), 0),
           'room_taxable', coalesce(sum(ch.room_taxable), 0), 'room_tax', coalesce(sum(ch.room_tax), 0), 'service_taxable', coalesce(sum(ch.svc_taxable), 0), 'service_tax', coalesce(sum(ch.svc_tax), 0))
    into hsales
    from public.hotel_stays s
    cross join lateral (select coalesce(sum(amount) filter (where kind = 'room'), 0) room_taxable, coalesce(sum(tax) filter (where kind = 'room'), 0) room_tax,
                               coalesce(sum(amount) filter (where kind = 'service'), 0) svc_taxable, coalesce(sum(tax) filter (where kind = 'service'), 0) svc_tax
                          from public.folio_charges where stay_id = s.id and voided_reason is null) ch
   where s.cafe_id = c and s.status = 'checked_out' and s.checked_out_at >= a and s.checked_out_at < z;
  return jsonb_build_object('day', p_day, 'restaurant_sales', sales, 'restaurant_collected', coll, 'restaurant_dues', dues, 'hotel_collected', hotel, 'hotel_sales', hsales,
    'expected_cash', (coll ->> 'cash')::numeric + (hotel ->> 'cash')::numeric,
    'upi', (coll ->> 'upi')::numeric + (hotel ->> 'upi')::numeric,
    'card', (coll ->> 'card')::numeric + (hotel ->> 'card')::numeric,
    'closing', (select to_jsonb(d) - 'report' - 'cafe_id' from public.day_closings d where d.cafe_id = c and d.day = p_day));
end $$;

-- Record the counted cash for a day. A day can be closed again (for example after a late bill); the latest count is kept.
create function public.close_day(p_day date, p_counted numeric, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb := public.day_report(p_day); c uuid;
begin
  select cafe_id into c from public.staff_roles where user_id = (select auth.uid()) and role in ('owner', 'manager') limit 1;
  if p_day > (now() at time zone 'Asia/Kolkata')::date then raise exception 'That day has not happened yet'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Enter the cash you counted'; end if;
  insert into public.day_closings (cafe_id, day, expected_cash, counted_cash, upi, card, report, note)
  values (c, p_day, (r ->> 'expected_cash')::numeric, round(p_counted, 2), (r ->> 'upi')::numeric, (r ->> 'card')::numeric, r - 'closing', nullif(trim(p_note), ''))
  on conflict (cafe_id, day) do update set expected_cash = excluded.expected_cash, counted_cash = excluded.counted_cash, upi = excluded.upi, card = excluded.card,
    report = excluded.report, note = excluded.note, closed_by = (select auth.uid()), closed_at = now();
  return public.day_report(p_day);
end $$;

revoke execute on function public.settle_order(uuid, numeric, numeric, numeric, uuid, text, text, text), public.set_order_buyer(uuid, text, text, text),
  public.day_report(date), public.close_day(date, numeric, text) from public, anon;
grant execute on function public.settle_order(uuid, numeric, numeric, numeric, uuid, text, text, text), public.set_order_buyer(uuid, text, text, text),
  public.day_report(date), public.close_day(date, numeric, text) to authenticated;
