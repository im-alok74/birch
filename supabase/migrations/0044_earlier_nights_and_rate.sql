-- Front desk: earlier nights on a guest's current bill, and changing the room rate after check-in.
--
--   Earlier nights. A guest is often entered after they arrived (came last night, or two days ago). The desk can now give
--   the real check-in time, at check-in or later from the guest's bill, and the nights before it are added to the
--   current bill: nights are counted from the check-in date, as before. The invoice is still made at check-out, with
--   today's date and number. The check-in cannot be in the future or more than a year back, and the room cannot have had
--   another guest in those days.
--
--   Room rate. set_stay_rate changes the price per night (and the discount) of a guest who is still in; the GST slab
--   follows the new price after discount, as before.
--
--   Every change to a stay is in the audit log with who made it (hotel_stays has the audit trigger).

-- Checks a check-in time for a guest in the room now: not in the future, at most a year back, and no other stay of the
-- same room between then and now.
create function public.check_stay_in(p_room uuid, p_stay uuid, p_in timestamptz) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o record;
begin
  if p_in is null then raise exception 'Enter the check-in date and time'; end if;
  if p_in > now() + interval '10 minutes' then raise exception 'The check-in time is in the future. For a guest who is coming later, use a booking.'; end if;
  if p_in < now() - interval '365 days' then raise exception 'The check-in date is more than a year ago. Check the year.'; end if;
  select s.guest_name, s.check_in_at, s.checked_out_at into o
    from public.hotel_stays s
   where s.room_id = p_room and s.status <> 'cancelled' and s.id is distinct from p_stay
     and tstzrange(s.check_in_at, coalesce(s.checked_out_at, 'infinity')) && tstzrange(p_in, 'infinity')
   order by s.check_in_at limit 1;
  if found then
    raise exception 'The room had another guest then: % from % to %', o.guest_name,
      to_char(o.check_in_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'),
      coalesce(to_char(o.checked_out_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'), 'now');
  end if;
end $$;

-- Check a guest in. p: room_id, guest_name, guest_phone, guests, id_proof, guest_address, company_name, company_gstin,
-- company_address, expected_out (date), rate (optional, else the room's rate), booking_id (optional), note,
-- check_in_at (optional: when the guest really came, else now).
create or replace function public.check_in_guest(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c uuid := public.desk_cafe(); r record; sid uuid; g text := nullif(upper(trim(p ->> 'company_gstin')), ''); bid uuid := nullif(p ->> 'booking_id', '')::uuid;
  t_in timestamptz := coalesce(nullif(p ->> 'check_in_at', '')::timestamptz, now());
begin
  select * into r from public.hotel_rooms where id = (p ->> 'room_id')::uuid and cafe_id = c for update;
  if not found or not r.active then raise exception 'Choose a room that is in use'; end if;
  if exists (select 1 from public.hotel_stays where room_id = r.id and status = 'in_house') then raise exception 'Room % already has a guest', r.number; end if;
  if length(trim(coalesce(p ->> 'guest_name', ''))) < 2 then raise exception 'Enter the guest''s name'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the company''s GST certificate.'; end if;
  if g is not null and nullif(trim(p ->> 'company_name'), '') is null then raise exception 'Enter the company name for the GST invoice'; end if;
  if bid is not null and not exists (select 1 from public.room_bookings where id = bid and cafe_id = c and status in ('requested', 'confirmed')) then raise exception 'That booking is not open'; end if;
  if coalesce(nullif(p ->> 'rate', '')::numeric, r.rate) < 0 then raise exception 'The price per night cannot be negative'; end if;
  perform public.check_stay_in(r.id, null, t_in);
  insert into public.hotel_stays (cafe_id, room_id, booking_id, guest_name, guest_phone, guests, id_proof, guest_address, company_name, company_gstin, company_address, expected_out, rate, note, check_in_at)
  values (c, r.id, bid, trim(p ->> 'guest_name'), nullif(trim(p ->> 'guest_phone'), ''), coalesce((p ->> 'guests')::int, 1), nullif(trim(p ->> 'id_proof'), ''),
          nullif(trim(p ->> 'guest_address'), ''), nullif(trim(p ->> 'company_name'), ''), g, nullif(trim(p ->> 'company_address'), ''),
          nullif(p ->> 'expected_out', '')::date, coalesce(nullif(p ->> 'rate', '')::numeric, r.rate), nullif(trim(p ->> 'note'), ''), t_in)
  returning id into sid;
  if bid is not null then update public.room_bookings set status = 'confirmed' where id = bid and status = 'requested'; end if;
  return sid;
end $$;

-- Move a guest's check-in earlier (or back again): the nights from that day are on the current bill.
create function public.set_stay_check_in(p_stay uuid, p_in timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid := public.desk_cafe(); s record;
begin
  select * into s from public.hotel_stays where id = p_stay and cafe_id = c for update;
  if not found then raise exception 'Stay not found'; end if;
  if s.status <> 'in_house' then raise exception 'This guest has already checked out'; end if;
  perform public.check_stay_in(s.room_id, p_stay, p_in);
  update public.hotel_stays set check_in_at = p_in where id = p_stay;
end $$;

-- Change the price per night (and the discount on the room nights) of a guest who is still in.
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

-- check_stay_in is only called from the functions above (it names other guests in its message), never directly.
revoke execute on function public.check_stay_in(uuid, uuid, timestamptz) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['public.set_stay_check_in(uuid, timestamptz)', 'public.set_stay_rate(uuid, numeric, numeric)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
