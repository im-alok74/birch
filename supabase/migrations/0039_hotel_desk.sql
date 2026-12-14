-- Hotel front desk: rooms, check-in, the guest's bill (folio) and check-out with a GST tax invoice.
--
--   A stay is one room for one guest party. While the guest is in, staff add charges to the room (laundry, extra bed, a
--   restaurant bill sent to the room) and take advances. At check-out the room nights are added, the bill must be fully
--   paid (cash, UPI, card, bank transfer, or billed to the guest's company), and the hotel tax invoice gets its number
--   from its own series: BH/<financial year>/000001.
--
--   GST (from 22 September 2025): hotel rooms up to Rs 7,500 per room per night are 5% without input tax credit; above
--   that, 18%. The limit and both rates are settings (key 'rooms': gst_percent, gst_percent_high, gst_slab_limit), so a
--   change in the law is a settings change, not a code change. The rate is chosen by the price actually charged per room
--   per night, after any discount. Place of supply for a room is the hotel itself (Bihar), so it is always CGST + SGST.
--   Restaurant bills sent to a room already have their own restaurant tax invoice: the folio carries them at their
--   final amount and does not tax them again.
--   ACCOUNTANT: confirm the SAC codes (996311 rooms) and the rates for the service charges you add.

-- GSTIN: 2-digit state code, PAN, entity digit, Z, and a check character (mod 36). Shared by invoices and quotations.
create function public.gstin_ok(g text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare cs text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; s int := 0; p int; i int;
begin
  if g is null or g !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then return false; end if;
  for i in 1..14 loop
    p := (strpos(cs, substr(g, i, 1)) - 1) * (case when i % 2 = 1 then 1 else 2 end);
    s := s + p / 36 + p % 36;
  end loop;
  return substr(cs, ((36 - s % 36) % 36) + 1, 1) = substr(g, 15, 1);
end $$;

-- "26-27" for any day from 1 April 2026 to 31 March 2027, in India time.
create function public.fin_year(t timestamptz) returns text
language sql immutable set search_path = '' as $$
  select case when extract(month from t at time zone 'Asia/Kolkata') >= 4
    then lpad((extract(year from t at time zone 'Asia/Kolkata')::int % 100)::text, 2, '0') || '-' || lpad(((extract(year from t at time zone 'Asia/Kolkata')::int + 1) % 100)::text, 2, '0')
    else lpad(((extract(year from t at time zone 'Asia/Kolkata')::int - 1) % 100)::text, 2, '0') || '-' || lpad((extract(year from t at time zone 'Asia/Kolkata')::int % 100)::text, 2, '0') end
$$;

-- The rooms themselves. Seeded as 101, 102 ... from the room count; the owner renames, re-prices or switches them off.
create table public.hotel_rooms (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  number text not null check (length(number) between 1 and 12),
  kind text not null default 'Standard' check (length(kind) between 1 and 40),
  rate numeric(10,2) not null check (rate >= 0 and rate <= 200000),
  active boolean not null default true,
  sort int not null default 0,
  unique (cafe_id, number)
);

create table public.hotel_stays (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  room_id uuid not null references public.hotel_rooms on delete restrict,
  booking_id uuid references public.room_bookings on delete set null,
  guest_name text not null check (length(guest_name) between 2 and 80),
  guest_phone text check (length(guest_phone) <= 16),
  guests int not null default 1 check (guests between 1 and 12),
  id_proof text check (length(id_proof) <= 60), -- what was shown at check-in, e.g. "Aadhaar ending 1234"
  guest_address text check (length(guest_address) <= 200),
  company_name text check (length(company_name) <= 100),
  company_gstin text check (company_gstin is null or public.gstin_ok(company_gstin)),
  company_address text check (length(company_address) <= 200),
  check_in_at timestamptz not null default now(),
  expected_out date,
  checked_out_at timestamptz,
  rate numeric(10,2) not null check (rate >= 0 and rate <= 200000), -- agreed price per night for this room
  discount numeric(10,2) not null default 0 check (discount >= 0), -- off the room nights, before GST
  status text not null default 'in_house' check (status in ('in_house', 'checked_out', 'cancelled')),
  invoice_no text,
  nights int,
  total numeric(10,2), -- the whole bill at check-out
  note text check (length(note) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- A room holds one stay at a time.
create unique index hotel_stays_one_per_room on public.hotel_stays (room_id) where status = 'in_house';
create unique index hotel_stays_invoice_idx on public.hotel_stays (cafe_id, invoice_no) where invoice_no is not null;
create index on public.hotel_stays (cafe_id, status, check_in_at desc);
create index on public.hotel_stays (booking_id);
create trigger touch before update on public.hotel_stays for each row execute function public.touch_updated_at();

-- What the guest is charged. amount is before GST; tax is the GST on it. A restaurant bill (kind 'food') is carried at its
-- final amount with tax 0 here, because its own invoice already charged the GST.
create table public.folio_charges (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  stay_id uuid not null references public.hotel_stays on delete cascade,
  kind text not null check (kind in ('room', 'service', 'food')),
  description text not null check (length(description) between 1 and 120),
  sac text check (sac ~ '^[0-9]{4,8}$'),
  qty numeric(10,2) not null default 1 check (qty > 0 and qty <= 1000),
  rate numeric(10,2) not null check (rate >= 0 and rate <= 1000000),
  gst_percent numeric(5,2) not null default 0 check (gst_percent in (0, 5, 18, 40)),
  amount numeric(10,2) not null,
  tax numeric(10,2) not null default 0,
  order_id uuid references public.orders on delete set null,
  voided_reason text check (length(voided_reason) <= 120),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.folio_charges (stay_id);
create index on public.folio_charges (order_id);

-- Money received for a stay: advances and the final payment. 'company' = billed to the guest's company, to be paid later.
-- A refund is a negative amount.
create table public.folio_payments (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  stay_id uuid not null references public.hotel_stays on delete cascade,
  mode text not null check (mode in ('cash', 'upi', 'card', 'bank', 'company')),
  amount numeric(10,2) not null check (amount <> 0 and abs(amount) <= 10000000),
  note text check (length(note) <= 120),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.folio_payments (stay_id);
create index on public.folio_payments (cafe_id, created_at);

alter table public.hotel_rooms enable row level security;
alter table public.hotel_stays enable row level security;
alter table public.folio_charges enable row level security;
alter table public.folio_payments enable row level security;
-- Owner and manager run the front desk. Reads go straight to the tables; every change goes through the functions below.
create policy staff_read on public.hotel_rooms for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));
create policy staff_read on public.hotel_stays for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));
create policy staff_read on public.folio_charges for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));
create policy staff_read on public.folio_payments for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));
create policy owner_edit on public.hotel_rooms for all to authenticated
  using ((select public.staff_role(cafe_id)) in ('owner', 'manager')) with check ((select public.staff_role(cafe_id)) in ('owner', 'manager'));

do $$
declare t text;
begin
  foreach t in array array['hotel_rooms', 'hotel_stays', 'folio_charges', 'folio_payments'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t);
  end loop;
end $$;

-- The GST slab settings, next to the room count and price that are already there.
update public.settings set value = value || '{"gst_percent_high":18,"gst_slab_limit":7500}'::jsonb
 where key = 'rooms' and not (value ? 'gst_slab_limit');

insert into public.hotel_rooms (cafe_id, number, rate, sort)
select s.cafe_id, (100 + g)::text, coalesce((s.value ->> 'price')::numeric, 0), g
  from public.settings s cross join lateral generate_series(1, coalesce((s.value ->> 'count')::int, 0)) g
 where s.key = 'rooms'
on conflict (cafe_id, number) do nothing;

-- GST percent for a room at this price per night.
create function public.room_gst_percent(p_cafe uuid, p_per_night numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_per_night <= coalesce((value ->> 'gst_slab_limit')::numeric, 7500)
              then coalesce((value ->> 'gst_percent')::numeric, 5)
              else coalesce((value ->> 'gst_percent_high')::numeric, 18) end
    from public.settings where cafe_id = p_cafe and key = 'rooms'
$$;

-- Nights for a stay: India dates, at least one.
create function public.stay_nights(p_in timestamptz, p_out timestamptz) returns int
language sql immutable set search_path = '' as $$
  select greatest(1, ((p_out at time zone 'Asia/Kolkata')::date - (p_in at time zone 'Asia/Kolkata')::date))
$$;

-- The caller's cafe, when they are owner or manager.
create function public.desk_cafe() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare c uuid;
begin
  select cafe_id into c from public.staff_roles where user_id = (select auth.uid()) and role in ('owner', 'manager') limit 1;
  if c is null then raise exception 'Only the owner or a manager can use the front desk'; end if;
  return c;
end $$;

-- Check a guest in. p: room_id, guest_name, guest_phone, guests, id_proof, guest_address, company_name, company_gstin,
-- company_address, expected_out (date), rate (optional, else the room's rate), booking_id (optional), note.
create function public.check_in_guest(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); r record; sid uuid; g text := nullif(upper(trim(p ->> 'company_gstin')), ''); bid uuid := nullif(p ->> 'booking_id', '')::uuid;
begin
  select * into r from public.hotel_rooms where id = (p ->> 'room_id')::uuid and cafe_id = c for update;
  if not found or not r.active then raise exception 'Choose a room that is in use'; end if;
  if exists (select 1 from public.hotel_stays where room_id = r.id and status = 'in_house') then raise exception 'Room % already has a guest', r.number; end if;
  if length(trim(coalesce(p ->> 'guest_name', ''))) < 2 then raise exception 'Enter the guest''s name'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the company''s GST certificate.'; end if;
  if g is not null and nullif(trim(p ->> 'company_name'), '') is null then raise exception 'Enter the company name for the GST invoice'; end if;
  if bid is not null and not exists (select 1 from public.room_bookings where id = bid and cafe_id = c and status in ('requested', 'confirmed')) then raise exception 'That booking is not open'; end if;
  insert into public.hotel_stays (cafe_id, room_id, booking_id, guest_name, guest_phone, guests, id_proof, guest_address, company_name, company_gstin, company_address, expected_out, rate, note)
  values (c, r.id, bid, trim(p ->> 'guest_name'), nullif(trim(p ->> 'guest_phone'), ''), coalesce((p ->> 'guests')::int, 1), nullif(trim(p ->> 'id_proof'), ''),
          nullif(trim(p ->> 'guest_address'), ''), nullif(trim(p ->> 'company_name'), ''), g, nullif(trim(p ->> 'company_address'), ''),
          nullif(p ->> 'expected_out', '')::date, coalesce(nullif(p ->> 'rate', '')::numeric, r.rate), nullif(trim(p ->> 'note'), ''))
  returning id into sid;
  if bid is not null then update public.room_bookings set status = 'confirmed' where id = bid and status = 'requested'; end if;
  return sid;
end $$;

-- Change the name, company or price on a stay that is still in the house (a guest asks for a company invoice at check-out).
create function public.update_stay(p_stay uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record; g text := nullif(upper(trim(p ->> 'company_gstin')), '');
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the company''s GST certificate.'; end if;
  if g is not null and nullif(trim(p ->> 'company_name'), '') is null then raise exception 'Enter the company name for the GST invoice'; end if;
  if coalesce(nullif(p ->> 'discount', '')::numeric, 0) < 0 then raise exception 'The discount cannot be negative'; end if;
  update public.hotel_stays set
    guest_name = coalesce(nullif(trim(p ->> 'guest_name'), ''), guest_name),
    guest_phone = nullif(trim(p ->> 'guest_phone'), ''),
    guests = coalesce((p ->> 'guests')::int, guests),
    id_proof = nullif(trim(p ->> 'id_proof'), ''),
    guest_address = nullif(trim(p ->> 'guest_address'), ''),
    company_name = nullif(trim(p ->> 'company_name'), ''),
    company_gstin = g,
    company_address = nullif(trim(p ->> 'company_address'), ''),
    expected_out = nullif(p ->> 'expected_out', '')::date,
    rate = coalesce(nullif(p ->> 'rate', '')::numeric, rate),
    discount = coalesce(nullif(p ->> 'discount', '')::numeric, 0),
    note = nullif(trim(p ->> 'note'), '')
  where id = p_stay;
end $$;

-- Add a service charge to a room (laundry, extra bed, late check-out...). GST is worked out here.
create function public.add_folio_charge(p_stay uuid, p_description text, p_qty numeric, p_rate numeric, p_gst numeric, p_sac text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record; amt numeric; cid uuid;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  if length(trim(coalesce(p_description, ''))) < 1 then raise exception 'Describe the charge'; end if;
  if p_qty is null or p_qty <= 0 or p_rate is null or p_rate < 0 then raise exception 'Enter the quantity and the price'; end if;
  if p_gst not in (0, 5, 18, 40) then raise exception 'GST must be 0, 5, 18 or 40 percent'; end if;
  amt := round(p_qty * p_rate, 2);
  insert into public.folio_charges (cafe_id, stay_id, kind, description, sac, qty, rate, gst_percent, amount, tax)
  values (c, p_stay, 'service', trim(p_description), nullif(trim(p_sac), ''), p_qty, p_rate, p_gst, amt, round(amt * p_gst / 100, 2))
  returning id into cid;
  return cid;
end $$;

-- Take a charge off (it stays on record with the reason). A restaurant bill sent to the room cannot be removed here.
create function public.void_folio_charge(p_charge uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); f record;
begin
  select f2.*, s.status as stay_status into f from public.folio_charges f2 join public.hotel_stays s on s.id = f2.stay_id where f2.id = p_charge and f2.cafe_id = c for update of f2;
  if not found then raise exception 'Charge not found'; end if;
  if f.stay_status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  if f.kind <> 'service' then raise exception 'Only service charges can be removed here'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  update public.folio_charges set voided_reason = left(trim(p_reason), 120) where id = p_charge;
end $$;

-- Record money received for a stay (an advance, part payment, or the final payment). Negative = a refund to the guest.
create function public.add_folio_payment(p_stay uuid, p_mode text, p_amount numeric, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record; pid uuid;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  if p_mode not in ('cash', 'upi', 'card', 'bank', 'company') then raise exception 'Choose how it was paid'; end if;
  if p_amount is null or p_amount = 0 then raise exception 'Enter the amount'; end if;
  if p_mode = 'company' and s.company_name is null then raise exception 'Add the company name before billing it to the company'; end if;
  insert into public.folio_payments (cafe_id, stay_id, mode, amount, note) values (c, p_stay, p_mode, round(p_amount, 2), nullif(trim(p_note), ''))
  returning id into pid;
  return pid;
end $$;

-- The bill for a stay, as it stands (with room nights up to today while the guest is in, or the final figures after check-out).
create function public.stay_bill(p_stay uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s record; c uuid; n int; room_amt numeric; room_taxable numeric; pct numeric; room_tax numeric;
  svc_amt numeric; svc_tax numeric; food numeric; paid numeric; total numeric;
begin
  select st.*, r.number as room_number, r.kind as room_kind into s from public.hotel_stays st join public.hotel_rooms r on r.id = st.room_id where st.id = p_stay;
  if not found then raise exception 'Stay not found'; end if;
  if coalesce((select public.staff_role(s.cafe_id)), '') not in ('owner', 'manager') then raise exception 'Not allowed'; end if;
  c := s.cafe_id;
  if s.status = 'in_house' then
    n := public.stay_nights(s.check_in_at, now());
    room_amt := round(s.rate * n, 2);
    room_taxable := greatest(room_amt - s.discount, 0);
    pct := public.room_gst_percent(c, room_taxable / n);
    room_tax := round(room_taxable * pct / 100, 2);
  else
    select coalesce(sum(qty), 0)::int, coalesce(sum(amount), 0), coalesce(sum(tax), 0), max(gst_percent)
      into n, room_taxable, room_tax, pct from public.folio_charges where stay_id = p_stay and kind = 'room' and voided_reason is null;
    room_amt := room_taxable + s.discount;
  end if;
  select coalesce(sum(amount), 0), coalesce(sum(tax), 0) into svc_amt, svc_tax from public.folio_charges where stay_id = p_stay and kind = 'service' and voided_reason is null;
  select coalesce(sum(amount), 0) into food from public.folio_charges where stay_id = p_stay and kind = 'food' and voided_reason is null;
  select coalesce(sum(amount), 0) into paid from public.folio_payments where stay_id = p_stay;
  total := room_taxable + room_tax + svc_amt + svc_tax + food;
  return jsonb_build_object(
    'nights', n, 'rate', s.rate, 'room_amount', room_amt, 'discount', s.discount, 'room_taxable', room_taxable, 'room_gst_percent', pct, 'room_tax', room_tax,
    'service_amount', svc_amt, 'service_tax', svc_tax, 'food', food, 'taxable', room_taxable + svc_amt, 'tax', room_tax + svc_tax,
    'total', total, 'paid', paid, 'balance', total - paid);
end $$;

-- Check out: add the room nights, require the bill to be fully settled, give the hotel invoice its number.
-- p_payments: optional list of {mode, amount} taken at the desk right now, recorded in the same step.
create function public.check_out_guest(p_stay uuid, p_payments jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record; b jsonb; pay jsonb; n int; v_fy text; k int; inv text;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]')) loop
    if coalesce((pay ->> 'amount')::numeric, 0) <> 0 then perform public.add_folio_payment(p_stay, pay ->> 'mode', (pay ->> 'amount')::numeric, 'At check-out'); end if;
  end loop;
  b := public.stay_bill(p_stay);
  if abs((b ->> 'balance')::numeric) > 0.01 then
    raise exception 'The bill is not settled: % %. Take the payment (or refund the extra) first.',
      case when (b ->> 'balance')::numeric > 0 then 'balance due Rs' else 'paid too much by Rs' end, abs((b ->> 'balance')::numeric);
  end if;
  n := (b ->> 'nights')::int;
  insert into public.folio_charges (cafe_id, stay_id, kind, description, sac, qty, rate, gst_percent, amount, tax)
  values (c, p_stay, 'room', 'Room ' || (select number from public.hotel_rooms where id = s.room_id) || ' rent', '996311', n, s.rate,
          (b ->> 'room_gst_percent')::numeric, (b ->> 'room_taxable')::numeric, (b ->> 'room_tax')::numeric);
  v_fy := public.fin_year(now());
  insert into public.invoice_counters (cafe_id, fy, last) values (c, 'H-' || v_fy, 1)
    on conflict (cafe_id, fy) do update set last = public.invoice_counters.last + 1 returning last into k;
  inv := 'BH/' || v_fy || '/' || lpad(k::text, 6, '0');
  update public.hotel_stays set status = 'checked_out', checked_out_at = now(), nights = n, total = (b ->> 'total')::numeric, invoice_no = inv where id = p_stay;
  if s.booking_id is not null and not exists (select 1 from public.hotel_stays where booking_id = s.booking_id and status = 'in_house') then
    update public.room_bookings set status = 'completed' where id = s.booking_id and status = 'confirmed';
  end if;
  return b || jsonb_build_object('invoice_no', inv);
end $$;

-- A guest who never stayed (checked in to the wrong room): only before any charge or payment.
create function public.cancel_stay(p_stay uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  if exists (select 1 from public.folio_charges where stay_id = p_stay and voided_reason is null) or exists (select 1 from public.folio_payments where stay_id = p_stay) then
    raise exception 'This stay has charges or payments. Check the guest out instead.';
  end if;
  update public.hotel_stays set status = 'cancelled' where id = p_stay;
end $$;

-- Rooms with a guest right now, for "send this restaurant bill to a room". Any staff (the kitchen settles bills too).
create function public.occupied_rooms() returns table (stay_id uuid, room text, guest text)
language sql stable security definer set search_path = '' as $$
  select s.id, r.number, s.guest_name from public.hotel_stays s join public.hotel_rooms r on r.id = s.room_id
   where s.status = 'in_house' and s.cafe_id = (select cafe_id from public.staff_roles where user_id = (select auth.uid()) limit 1)
   order by r.sort, r.number
$$;

do $$
declare f text;
begin
  foreach f in array array['public.gstin_ok(text)', 'public.fin_year(timestamptz)', 'public.room_gst_percent(uuid, numeric)', 'public.stay_nights(timestamptz, timestamptz)',
    'public.desk_cafe()', 'public.check_in_guest(jsonb)', 'public.update_stay(uuid, jsonb)', 'public.add_folio_charge(uuid, text, numeric, numeric, numeric, text)',
    'public.void_folio_charge(uuid, text)', 'public.add_folio_payment(uuid, text, numeric, text)', 'public.stay_bill(uuid)', 'public.check_out_guest(uuid, jsonb)',
    'public.cancel_stay(uuid)', 'public.occupied_rooms()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- gstin_ok is also used by check constraints and is harmless, so guests' forms may call it too.
grant execute on function public.gstin_ok(text) to anon;

-- Keep front-desk records as long as other bills (they are tax records): the nightly job does not trim them.
