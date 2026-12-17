-- Front desk: back-dated stays and invoices, and changing the room rate after check-in.
--
--   Back-dated stays. The desk can now enter a stay for days that have passed:
--   * check-in time: a guest who arrived earlier (last night, or days ago) is checked in at that time, not "now";
--   * check-out time (out_at): a guest who has already left is checked out at that time. The tax invoice is dated on that
--     day and takes its number from that day's financial-year series (BH/<fy>/000001). Its nights count to that day.
--   A stay with out_at set is a past stay that is being billed: it does not hold the room, so the room can have a guest
--   in it now. Two stays of the same room may never overlap in time.
--   How far back an invoice may be dated is a setting (key 'rooms', back_days, 30 by default: GST wants a services
--   invoice within 30 days of the supply). A back-dated invoice gets the next number of its series, so its number can be
--   higher than an invoice with a later date. ACCOUNTANT: an invoice dated in a month whose GSTR-1 is already filed goes
--   in the next return.
--
--   Room rate. set_stay_rate changes the price per night of a guest who is still in; the GST slab follows the new price
--   (after any discount), as before. Every change to a stay is in the audit log with who made it.

alter table public.hotel_stays add column out_at timestamptz;
comment on column public.hotel_stays.out_at is 'When a guest who already left went out: the check-out (and invoice) time for a back-dated stay. Null for a guest still in the room.';

-- A room holds one guest who is in now; past stays being billed do not hold it.
drop index public.hotel_stays_one_per_room;
create unique index hotel_stays_one_per_room on public.hotel_stays (room_id) where status = 'in_house' and out_at is null;

update public.settings set value = value || '{"back_days":30}'::jsonb where key = 'rooms' and not (value ? 'back_days');

-- Checks the times of a stay: check-in not in the future and within a year, check-out (when given) after check-in, not in
-- the future and within the back-dating limit, and no other stay in the same room at the same time.
create function public.check_stay_times(p_cafe uuid, p_room uuid, p_stay uuid, p_in timestamptz, p_out timestamptz) returns void
language plpgsql stable security definer set search_path = '' as $$
declare back int; o record;
begin
  select coalesce((value ->> 'back_days')::int, 30) into back from public.settings where cafe_id = p_cafe and key = 'rooms';
  back := coalesce(back, 30);
  if p_in is null then raise exception 'Enter the check-in date and time'; end if;
  if p_in > now() + interval '10 minutes' then raise exception 'The check-in time is in the future. For a guest who is coming later, use a booking.'; end if;
  if p_in < now() - interval '365 days' then raise exception 'The check-in date is more than a year ago. Check the year.'; end if;
  if p_out is not null then
    if p_out <= p_in then raise exception 'The check-out time must be after the check-in time'; end if;
    if p_out > now() + interval '10 minutes' then raise exception 'The check-out time is in the future. Leave it empty for a guest who is still in the room.'; end if;
    if (p_out at time zone 'Asia/Kolkata')::date < (now() at time zone 'Asia/Kolkata')::date - back then
      raise exception 'The invoice can be dated at most % days back. The owner can change this limit in the room settings.', back;
    end if;
  end if;
  select s.guest_name, s.check_in_at, coalesce(s.checked_out_at, s.out_at) as out_at into o
    from public.hotel_stays s
   where s.room_id = p_room and s.status <> 'cancelled' and s.id is distinct from p_stay
     and tstzrange(s.check_in_at, coalesce(s.checked_out_at, s.out_at, 'infinity')) && tstzrange(p_in, coalesce(p_out, 'infinity'))
   order by s.check_in_at limit 1;
  if found then
    raise exception 'The room had another guest then: % from % to %', o.guest_name,
      to_char(o.check_in_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'),
      coalesce(to_char(o.out_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'), 'now');
  end if;
end $$;

-- Check a guest in. p: room_id, guest_name, guest_phone, guests, id_proof, guest_address, company_name, company_gstin,
-- company_address, expected_out (date), rate (optional, else the room's rate), booking_id (optional), note,
-- check_in_at (optional, else now), out_at (optional: the guest has already left; makes a past stay to bill).
create or replace function public.check_in_guest(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c uuid := public.desk_cafe(); r record; sid uuid; g text := nullif(upper(trim(p ->> 'company_gstin')), ''); bid uuid := nullif(p ->> 'booking_id', '')::uuid;
  t_in timestamptz := coalesce(nullif(p ->> 'check_in_at', '')::timestamptz, now()); t_out timestamptz := nullif(p ->> 'out_at', '')::timestamptz;
begin
  select * into r from public.hotel_rooms where id = (p ->> 'room_id')::uuid and cafe_id = c for update;
  if not found or not r.active then raise exception 'Choose a room that is in use'; end if;
  if t_out is null and exists (select 1 from public.hotel_stays where room_id = r.id and status = 'in_house' and out_at is null) then raise exception 'Room % already has a guest', r.number; end if;
  if length(trim(coalesce(p ->> 'guest_name', ''))) < 2 then raise exception 'Enter the guest''s name'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the company''s GST certificate.'; end if;
  if g is not null and nullif(trim(p ->> 'company_name'), '') is null then raise exception 'Enter the company name for the GST invoice'; end if;
  if bid is not null and not exists (select 1 from public.room_bookings where id = bid and cafe_id = c and status in ('requested', 'confirmed')) then raise exception 'That booking is not open'; end if;
  if coalesce(nullif(p ->> 'rate', '')::numeric, r.rate) < 0 then raise exception 'The price per night cannot be negative'; end if;
  perform public.check_stay_times(c, r.id, null, t_in, t_out);
  insert into public.hotel_stays (cafe_id, room_id, booking_id, guest_name, guest_phone, guests, id_proof, guest_address, company_name, company_gstin, company_address, expected_out, rate, note, check_in_at, out_at)
  values (c, r.id, bid, trim(p ->> 'guest_name'), nullif(trim(p ->> 'guest_phone'), ''), coalesce((p ->> 'guests')::int, 1), nullif(trim(p ->> 'id_proof'), ''),
          nullif(trim(p ->> 'guest_address'), ''), nullif(trim(p ->> 'company_name'), ''), g, nullif(trim(p ->> 'company_address'), ''),
          coalesce(nullif(p ->> 'expected_out', '')::date, (t_out at time zone 'Asia/Kolkata')::date), coalesce(nullif(p ->> 'rate', '')::numeric, r.rate), nullif(trim(p ->> 'note'), ''), t_in, t_out)
  returning id into sid;
  if bid is not null then update public.room_bookings set status = 'confirmed' where id = bid and status = 'requested'; end if;
  return sid;
end $$;

-- Change when a guest who is still on the books came in, and (for a guest who has already left) when they went out.
-- p_out null = the guest is in the room now (the nights count to today and the invoice is dated at check-out).
create function public.set_stay_times(p_stay uuid, p_in timestamptz, p_out timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  if p_out is null and s.out_at is not null and exists (select 1 from public.hotel_stays where room_id = s.room_id and status = 'in_house' and out_at is null and id <> p_stay) then
    raise exception 'Another guest is in this room now. Enter the time this guest left.';
  end if;
  perform public.check_stay_times(c, s.room_id, p_stay, p_in, p_out);
  update public.hotel_stays set check_in_at = p_in, out_at = p_out,
    expected_out = case when p_out is not null then (p_out at time zone 'Asia/Kolkata')::date else expected_out end
   where id = p_stay;
end $$;

-- Change the price per night (and the discount on the room nights) of a guest who is still on the books.
create function public.set_stay_rate(p_stay uuid, p_rate numeric, p_discount numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out. The invoice cannot change now.'; end if;
  if p_rate is null or p_rate < 0 or p_rate > 200000 then raise exception 'Enter the price per night'; end if;
  if p_discount is not null and p_discount < 0 then raise exception 'The discount cannot be negative'; end if;
  update public.hotel_stays set rate = round(p_rate, 2), discount = coalesce(round(p_discount, 2), discount) where id = p_stay;
end $$;

-- The bill for a stay, as it stands: room nights up to today while the guest is in, up to out_at for a guest who already
-- left, or the final figures after check-out.
create or replace function public.stay_bill(p_stay uuid) returns jsonb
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
    n := public.stay_nights(s.check_in_at, coalesce(s.out_at, now()));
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

-- Check out: add the room nights, require the bill to be fully settled, give the hotel invoice its number. A guest who
-- already left (out_at) is checked out at that time: the invoice is dated then, in that day's financial-year series.
create or replace function public.check_out_guest(p_stay uuid, p_payments jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record; b jsonb; pay jsonb; n int; v_fy text; k int; inv text; t_out timestamptz;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  t_out := coalesce(s.out_at, now());
  -- The back-dating limit is checked again on the day the invoice is actually made.
  if s.out_at is not null then perform public.check_stay_times(c, s.room_id, p_stay, s.check_in_at, s.out_at); end if;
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
  v_fy := public.fin_year(t_out);
  insert into public.invoice_counters (cafe_id, fy, last) values (c, 'H-' || v_fy, 1)
    on conflict (cafe_id, fy) do update set last = public.invoice_counters.last + 1 returning last into k;
  inv := 'BH/' || v_fy || '/' || lpad(k::text, 6, '0');
  update public.hotel_stays set status = 'checked_out', checked_out_at = t_out, nights = n, total = (b ->> 'total')::numeric, invoice_no = inv where id = p_stay;
  if s.booking_id is not null and not exists (select 1 from public.hotel_stays where booking_id = s.booking_id and status = 'in_house') then
    update public.room_bookings set status = 'completed' where id = s.booking_id and status = 'confirmed';
  end if;
  return b || jsonb_build_object('invoice_no', inv);
end $$;

-- Rooms with a guest right now, for "send this restaurant bill to a room". Past stays being billed are not listed.
create or replace function public.occupied_rooms() returns table (stay_id uuid, room text, guest text)
language sql stable security definer set search_path = '' as $$
  select s.id, r.number, s.guest_name from public.hotel_stays s join public.hotel_rooms r on r.id = s.room_id
   where s.status = 'in_house' and s.out_at is null and s.cafe_id = (select cafe_id from public.staff_roles where user_id = (select auth.uid()) limit 1)
   order by r.sort, r.number
$$;

-- check_stay_times is only called from the functions above (it names other guests in its message), never directly.
revoke execute on function public.check_stay_times(uuid, uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['public.set_stay_times(uuid, timestamptz, timestamptz)', 'public.set_stay_rate(uuid, numeric, numeric)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
