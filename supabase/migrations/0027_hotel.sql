-- Hotel rooms and the banquet hall.
--   Guests send a booking request (dates, rooms, guests). The database checks the 15 rooms are free on every night, prices it
--   (rate x nights x rooms, 10% off for a first-time guest, then GST) and stores it. Staff call to confirm; payment is offline.
--   Banquet: an enquiry form (event, date, guests); staff call back.

create table public.room_bookings (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  guest_name text not null,
  guest_phone text not null,
  check_in date not null,
  check_out date not null,
  rooms int not null check (rooms between 1 and 50),
  guests int not null check (guests between 1 and 200),
  note text,
  nights int not null,
  rate numeric(10,2) not null,
  subtotal numeric(10,2) not null,
  discount numeric(10,2) not null default 0,
  gst numeric(10,2) not null,
  total numeric(10,2) not null,
  first_stay boolean not null default false,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (check_out > check_in)
);
create index on public.room_bookings (cafe_id, check_in);
create index on public.room_bookings (cafe_id, status, created_at desc);
create index on public.room_bookings (guest_phone);

create table public.banquet_enquiries (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  guest_name text not null,
  guest_phone text not null,
  event_type text not null,
  event_date date,
  guests int check (guests is null or guests between 1 and 5000),
  note text,
  status text not null default 'new' check (status in ('new', 'contacted', 'booked', 'closed')),
  created_at timestamptz not null default now()
);
create index on public.banquet_enquiries (cafe_id, status, created_at desc);

create trigger touch before update on public.room_bookings for each row execute function public.touch_updated_at();

alter table public.room_bookings enable row level security;
alter table public.banquet_enquiries enable row level security;
create policy staff_all on public.room_bookings for all to authenticated
  using ((select public.staff_role(cafe_id)) in ('owner', 'manager'))
  with check ((select public.staff_role(cafe_id)) in ('owner', 'manager'));
create policy staff_all on public.banquet_enquiries for all to authenticated
  using ((select public.staff_role(cafe_id)) in ('owner', 'manager'))
  with check ((select public.staff_role(cafe_id)) in ('owner', 'manager'));

-- The numbers the owner can change in the database settings.
insert into public.settings (cafe_id, key, value)
select id, 'rooms', '{"count":15,"price":2500,"gst_percent":5,"first_stay_discount_percent":10}'::jsonb from public.cafes
on conflict (cafe_id, key) do nothing;

-- Price and availability for a stay. Public: guests see this live while they pick dates. Never raises; returns { ok:false, error }.
-- first_stay is true when the phone has never had a booking (requested, confirmed or completed), null while no phone is given.
create function public.room_quote(p_check_in date, p_check_out date, p_rooms int, p_phone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c uuid; cfg jsonb; total_rooms int; rate numeric; gst_pct numeric; disc_pct numeric;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  n int; maxtaken int; avail int; sub numeric; disc numeric := 0; first boolean := null; taxable numeric; tax numeric; local_phone text := public.norm_phone(p_phone);
begin
  select id into c from public.cafes order by created_at limit 1;
  select value into cfg from public.settings where cafe_id = c and key = 'rooms';
  if cfg is null then return jsonb_build_object('ok', false, 'error', 'Room booking is not set up yet. Please call us.'); end if;
  total_rooms := (cfg ->> 'count')::int; rate := (cfg ->> 'price')::numeric; gst_pct := (cfg ->> 'gst_percent')::numeric; disc_pct := (cfg ->> 'first_stay_discount_percent')::numeric;

  if p_check_in is null or p_check_out is null then return jsonb_build_object('ok', false, 'error', 'Choose your check-in and check-out dates.'); end if;
  if p_check_in < today then return jsonb_build_object('ok', false, 'error', 'Check-in cannot be in the past.'); end if;
  if p_check_out <= p_check_in then return jsonb_build_object('ok', false, 'error', 'Check-out must be after check-in.'); end if;
  n := p_check_out - p_check_in;
  if n > 30 then return jsonb_build_object('ok', false, 'error', 'For stays longer than 30 nights, please call us.'); end if;
  if p_rooms is null or p_rooms < 1 then return jsonb_build_object('ok', false, 'error', 'Choose how many rooms.'); end if;
  if p_rooms > total_rooms then return jsonb_build_object('ok', false, 'error', format('We have %s rooms in total.', total_rooms)); end if;

  -- Rooms already held on the busiest night of the stay. A request that nobody confirmed holds its rooms for 24 hours.
  select coalesce(max(t.taken), 0) into maxtaken from (
    select d, coalesce(sum(b.rooms), 0) as taken
      from generate_series(p_check_in, p_check_out - 1, interval '1 day') as d
      left join public.room_bookings b
        on b.cafe_id = c and b.check_in <= d::date and b.check_out > d::date
       and (b.status = 'confirmed' or (b.status = 'requested' and b.created_at > now() - interval '24 hours'))
     group by d) t;
  avail := total_rooms - maxtaken;
  if avail < p_rooms then
    return jsonb_build_object('ok', false, 'error', case when avail <= 0 then 'No rooms are free for those dates. Please try other dates or call us.' else format('Only %s room(s) are free for those dates.', avail) end, 'available', greatest(avail, 0));
  end if;

  sub := rate * n * p_rooms;
  if local_phone ~ '^[6-9][0-9]{9}$' then
    first := not exists (select 1 from public.room_bookings where cafe_id = c and public.norm_phone(guest_phone) = local_phone and status in ('requested', 'confirmed', 'completed'));
    if first then disc := round(sub * disc_pct / 100, 2); end if;
  end if;
  taxable := sub - disc;
  tax := round(taxable * gst_pct / 100, 2);
  return jsonb_build_object('ok', true, 'nights', n, 'rooms', p_rooms, 'rate', rate, 'subtotal', sub, 'discount', disc, 'gst_percent', gst_pct, 'gst', tax, 'total', taxable + tax,
    'first_stay', first, 'first_stay_discount_percent', disc_pct, 'available', avail);
end $$;

-- A guest's booking request. Locks so two guests cannot take the last room at the same moment.
create function public.request_room_booking(p_name text, p_phone text, p_check_in date, p_check_out date, p_rooms int, p_guests int, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c uuid; q jsonb; phone text := public.norm_phone(p_phone); open_n int; recent int; bid uuid;
begin
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 60 or length(coalesce(p_note, '')) > 300 then raise exception 'Please check your name and note'; end if;
  if p_phone !~ '^\+?[0-9]{10,13}$' or phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid mobile number'; end if;
  if p_guests is null or p_guests < 1 or p_guests > 200 then raise exception 'Enter the number of guests'; end if;
  perform pg_advisory_xact_lock(hashtext('room_bookings'));
  select id into c from public.cafes order by created_at limit 1;
  q := public.room_quote(p_check_in, p_check_out, p_rooms, p_phone);
  if not (q ->> 'ok')::boolean then raise exception '%', q ->> 'error'; end if;
  select count(*) into open_n from public.room_bookings where cafe_id = c and public.norm_phone(guest_phone) = phone and status = 'requested';
  if open_n >= 3 then raise exception 'You already have booking requests with us. Please call to change them.'; end if;
  select count(*) into recent from public.room_bookings where cafe_id = c and created_at > now() - interval '10 minutes';
  if recent >= 60 then raise exception 'Please wait a moment and try again'; end if;
  insert into public.room_bookings (cafe_id, guest_name, guest_phone, check_in, check_out, rooms, guests, note, nights, rate, subtotal, discount, gst, total, first_stay)
  values (c, trim(p_name), '+91' || phone, p_check_in, p_check_out, p_rooms, p_guests, nullif(trim(coalesce(p_note, '')), ''), (q ->> 'nights')::int, (q ->> 'rate')::numeric,
          (q ->> 'subtotal')::numeric, (q ->> 'discount')::numeric, (q ->> 'gst')::numeric, (q ->> 'total')::numeric, coalesce((q ->> 'first_stay')::boolean, false))
  returning id into bid;
  return q || jsonb_build_object('id', bid);
end $$;

-- A banquet enquiry. Staff call the person back.
create function public.request_banquet(p_name text, p_phone text, p_event text, p_date date, p_guests int, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c uuid; phone text := public.norm_phone(p_phone); today_n int; recent int; eid uuid;
begin
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 60 or length(trim(coalesce(p_event, ''))) < 2 or length(p_event) > 60 or length(coalesce(p_note, '')) > 400 then raise exception 'Please check what you typed'; end if;
  if p_phone !~ '^\+?[0-9]{10,13}$' or phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid mobile number'; end if;
  if p_date is not null and p_date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'The event date cannot be in the past'; end if;
  if p_guests is not null and (p_guests < 1 or p_guests > 5000) then raise exception 'Enter the number of guests'; end if;
  select id into c from public.cafes order by created_at limit 1;
  select count(*) into today_n from public.banquet_enquiries where cafe_id = c and public.norm_phone(guest_phone) = phone and created_at > now() - interval '1 day';
  if today_n >= 3 then raise exception 'We have your enquiry. We will call you soon.'; end if;
  select count(*) into recent from public.banquet_enquiries where cafe_id = c and created_at > now() - interval '10 minutes';
  if recent >= 60 then raise exception 'Please wait a moment and try again'; end if;
  insert into public.banquet_enquiries (cafe_id, guest_name, guest_phone, event_type, event_date, guests, note)
  values (c, trim(p_name), '+91' || phone, trim(p_event), p_date, p_guests, nullif(trim(coalesce(p_note, '')), '')) returning id into eid;
  return jsonb_build_object('id', eid);
end $$;

-- Staff (owner, manager): move a booking or an enquiry along.
create function public.set_booking_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare b record;
begin
  select * into b from public.room_bookings where id = p_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if coalesce((select public.staff_role(b.cafe_id)), '') not in ('owner', 'manager') then raise exception 'Not allowed'; end if;
  if not ((b.status = 'requested' and p_status in ('confirmed', 'cancelled')) or (b.status = 'confirmed' and p_status in ('completed', 'cancelled'))) then raise exception 'That is not a valid next step'; end if;
  update public.room_bookings set status = p_status where id = p_id;
end $$;

create function public.set_enquiry_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare e record;
begin
  select * into e from public.banquet_enquiries where id = p_id for update;
  if not found then raise exception 'Enquiry not found'; end if;
  if coalesce((select public.staff_role(e.cafe_id)), '') not in ('owner', 'manager') then raise exception 'Not allowed'; end if;
  if p_status not in ('new', 'contacted', 'booked', 'closed') then raise exception 'Unknown status'; end if;
  update public.banquet_enquiries set status = p_status where id = p_id;
end $$;

revoke execute on function public.room_quote(date, date, int, text), public.request_room_booking(text, text, date, date, int, int, text), public.request_banquet(text, text, text, date, int, text),
  public.set_booking_status(uuid, text), public.set_enquiry_status(uuid, text) from public;
grant execute on function public.room_quote(date, date, int, text), public.request_room_booking(text, text, date, date, int, int, text), public.request_banquet(text, text, text, date, int, text) to anon, authenticated;
-- Supabase grants new functions to the anonymous role by default; the staff-only ones must not be callable by it.
revoke execute on function public.set_booking_status(uuid, text), public.set_enquiry_status(uuid, text) from anon;
grant execute on function public.set_booking_status(uuid, text), public.set_enquiry_status(uuid, text) to authenticated;
