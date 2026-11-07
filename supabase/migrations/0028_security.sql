-- Anti-prank and account security.
--  * Optional "Google sign-in required" per action (dine in, takeaway, delivery, room, banquet), enforced by the database so the
--    browser cannot skip it. Controlled by the `security` setting. Everything is OFF until the owner turns it on, after Google
--    sign-in is configured in Supabase.
--  * Customers who sign in with Google get a profile, so their orders are linked to them.
--  * Once Google sign-in is on, new email+password accounts are refused (the email would be unverified, which allows pre-account
--    takeover when the real owner of that email later signs in with Google). Mobile-number accounts are unaffected.
--  * Room requests: an online request is limited to 5 rooms, and unconfirmed requests can hold at most half the rooms on a night, so a
--    prankster cannot block the whole hotel. Staff see and cancel fakes in Admin > Hotel.

insert into public.settings (cafe_id, key, value)
select id, 'security', '{"google_login":false,"require_google":{"dine_in":false,"takeaway":false,"delivery":false,"room":false,"banquet":false}}'::jsonb from public.cafes
on conflict (cafe_id, key) do nothing;

-- True when the person making this request is signed in with a Google identity whose email Google has verified.
create function public.is_google_verified() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.identities i join auth.users u on u.id = i.user_id
     where i.user_id = (select auth.uid()) and i.provider = 'google' and u.email_confirmed_at is not null
       and coalesce((i.identity_data ->> 'email_verified')::boolean, false))
$$;

-- Does the owner require Google sign-in for this kind of action? (kind: dine_in, takeaway, delivery, room, banquet)
create function public.needs_google(p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select coalesce((value ->> 'google_login')::boolean, false) and coalesce((value -> 'require_google' ->> p_kind)::boolean, false)
                     from public.settings where key = 'security' limit 1), false)
$$;
revoke execute on function public.is_google_verified(), public.needs_google(text) from public;
grant execute on function public.is_google_verified(), public.needs_google(text) to anon, authenticated;

-- Runs before every order, room request and banquet enquiry is stored. Staff typing in a guest's order are exempt.
create function public.enforce_google_requirement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  -- A record field is only read for the table that has it (reading new.order_type on another table is an error).
  if tg_table_name = 'orders' then kind := new.order_type;
  elsif tg_table_name = 'room_bookings' then kind := 'room';
  else kind := 'banquet'; end if;
  if (select public.staff_role(new.cafe_id)) is not null then return new; end if;
  if public.needs_google(kind) and not public.is_google_verified() then
    raise exception 'google_required';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_google_requirement() from public, anon, authenticated;
create trigger zz_google_required before insert on public.orders for each row execute function public.enforce_google_requirement();
create trigger zz_google_required before insert on public.room_bookings for each row execute function public.enforce_google_requirement();
create trigger zz_google_required before insert on public.banquet_enquiries for each row execute function public.enforce_google_requirement();

-- A signed-in customer cannot stack up unconfirmed orders (rotating phone numbers does not help them).
create function public.limit_open_orders_per_customer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_id is not null and (select public.staff_role(new.cafe_id)) is null
     and (select count(*) from public.orders where customer_id = new.customer_id and status = 'received' and placed_at > now() - interval '1 hour') >= 3 then
    raise exception 'You already have orders waiting for confirmation. Please wait for a waiter to confirm them.';
  end if;
  return new;
end $$;
revoke execute on function public.limit_open_orders_per_customer() from public, anon, authenticated;
create trigger zz_limit_open_orders before insert on public.orders for each row execute function public.limit_open_orders_per_customer();

-- Google customers get a profile (phone customers already do), named from their Google profile.
create or replace function public.create_customer_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.phone is not null and new.phone <> '') or new.raw_app_meta_data ->> 'provider' = 'google' then
    insert into public.profiles (id, cafe_id, phone, name, email)
    select new.id, c.id, nullif(new.phone, ''), nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 60), ''),
           case when new.raw_app_meta_data ->> 'provider' = 'google' then new.email end
      from public.cafes c order by c.created_at limit 1
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

-- Email+password sign-up is closed once Google sign-in is on (see the note at the top).
create or replace function public.register_customer(p_identifier text, p_password text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ident text := lower(btrim(coalesce(p_identifier, '')));
  nm text := nullif(left(btrim(coalesce(p_name, '')), 60), '');
  em text; ph text; digits text; uid uuid; cafe uuid;
begin
  if length(coalesce(p_password, '')) < 8 or octet_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if position('@' in ident) > 0 then
    if coalesce((select (value ->> 'google_login')::boolean from public.settings where key = 'security' limit 1), false) then raise exception 'use_google'; end if;
    if ident !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(ident) > 120 then raise exception 'invalid_identifier'; end if;
    em := ident;
  else
    digits := right(regexp_replace(ident, '\D', '', 'g'), 10);
    if digits !~ '^[6-9][0-9]{9}$' then raise exception 'invalid_identifier'; end if;
    em := '91' || digits || '@phone.birch.invalid';
    ph := '91' || digits;
  end if;
  if exists (select 1 from auth.users where email = em) then raise exception 'already_registered'; end if;
  if (select count(*) from public.profiles where created_at > now() - interval '10 minutes') > 200 then raise exception 'busy'; end if;
  select id into cafe from public.cafes order by created_at limit 1;
  uid := public._make_user(em, p_password, jsonb_build_object('name', nm));
  insert into public.profiles (id, cafe_id, phone, name, email) values (uid, cafe, ph, nm, case when ph is null then em end);
end $$;

-- Room quote and request: at most 5 rooms in one online request, and unconfirmed requests can hold at most half the rooms on any night.
create or replace function public.room_quote(p_check_in date, p_check_out date, p_rooms int, p_phone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c uuid; cfg jsonb; total_rooms int; rate numeric; gst_pct numeric; disc_pct numeric;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  n int; maxtaken int; maxheld int; avail int; sub numeric; disc numeric := 0; first boolean := null; taxable numeric; tax numeric; local_phone text := public.norm_phone(p_phone);
  max_online int := 5; hold_cap int;
begin
  select id into c from public.cafes order by created_at limit 1;
  select value into cfg from public.settings where cafe_id = c and key = 'rooms';
  if cfg is null then return jsonb_build_object('ok', false, 'error', 'Room booking is not set up yet. Please call us.'); end if;
  total_rooms := (cfg ->> 'count')::int; rate := (cfg ->> 'price')::numeric; gst_pct := (cfg ->> 'gst_percent')::numeric; disc_pct := (cfg ->> 'first_stay_discount_percent')::numeric;
  hold_cap := total_rooms / 2;

  if p_check_in is null or p_check_out is null then return jsonb_build_object('ok', false, 'error', 'Choose your check-in and check-out dates.'); end if;
  if p_check_in < today then return jsonb_build_object('ok', false, 'error', 'Check-in cannot be in the past.'); end if;
  if p_check_out <= p_check_in then return jsonb_build_object('ok', false, 'error', 'Check-out must be after check-in.'); end if;
  n := p_check_out - p_check_in;
  if p_check_in > today + 365 then return jsonb_build_object('ok', false, 'error', 'We take bookings up to a year ahead. Please call us for later dates.'); end if;
  if n > 30 then return jsonb_build_object('ok', false, 'error', 'For stays longer than 30 nights, please call us.'); end if;
  if p_rooms is null or p_rooms < 1 then return jsonb_build_object('ok', false, 'error', 'Choose how many rooms.'); end if;
  if p_rooms > total_rooms then return jsonb_build_object('ok', false, 'error', format('We have %s rooms in total.', total_rooms)); end if;
  if p_rooms > max_online then return jsonb_build_object('ok', false, 'error', format('For more than %s rooms, please call us and we will arrange it.', max_online)); end if;

  select coalesce(max(t.taken), 0), coalesce(max(t.held), 0) into maxtaken, maxheld from (
    select d, coalesce(sum(b.rooms), 0) as taken, coalesce(sum(b.rooms) filter (where b.status = 'requested'), 0) as held
      from generate_series(p_check_in, p_check_out - 1, interval '1 day') as d
      left join public.room_bookings b
        on b.cafe_id = c and b.check_in <= d::date and b.check_out > d::date
       and (b.status = 'confirmed' or (b.status = 'requested' and b.created_at > now() - interval '12 hours'))
     group by d) t;
  avail := total_rooms - maxtaken;
  if avail < p_rooms then
    return jsonb_build_object('ok', false, 'error', case when avail <= 0 then 'No rooms are free for those dates. Please try other dates or call us.' else format('Only %s room(s) are free for those dates.', avail) end, 'available', greatest(avail, 0));
  end if;
  if maxheld + p_rooms > hold_cap then
    return jsonb_build_object('ok', false, 'error', 'Online requests for those dates are full. Please call us to book.', 'available', avail);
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

-- A request: at most 2 open requests per phone, and at most 20 requests cafe-wide in ten minutes.
create or replace function public.request_room_booking(p_name text, p_phone text, p_check_in date, p_check_out date, p_rooms int, p_guests int, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c uuid; q jsonb; phone text := public.norm_phone(p_phone); open_n int; recent int; bid uuid;
begin
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 60 or length(coalesce(p_note, '')) > 300 then raise exception 'Please check your name and note'; end if;
  if p_phone !~ '^\+?[0-9]{10,13}$' or phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid mobile number'; end if;
  if p_guests is null or p_guests < 1 or p_guests > 200 then raise exception 'Enter the number of guests'; end if;
  if p_guests > p_rooms * 4 then raise exception 'For more than 4 guests per room, please book more rooms or call us'; end if;
  perform pg_advisory_xact_lock(hashtext('room_bookings'));
  select id into c from public.cafes order by created_at limit 1;
  q := public.room_quote(p_check_in, p_check_out, p_rooms, p_phone);
  if not (q ->> 'ok')::boolean then raise exception '%', q ->> 'error'; end if;
  select count(*) into open_n from public.room_bookings where cafe_id = c and public.norm_phone(guest_phone) = phone and status = 'requested';
  if open_n >= 2 then raise exception 'You already have booking requests with us. Please call to change them.'; end if;
  select count(*) into recent from public.room_bookings where cafe_id = c and created_at > now() - interval '10 minutes';
  if recent >= 20 then raise exception 'Please wait a moment and try again'; end if;
  insert into public.room_bookings (cafe_id, guest_name, guest_phone, check_in, check_out, rooms, guests, note, nights, rate, subtotal, discount, gst, total, first_stay)
  values (c, trim(p_name), '+91' || phone, p_check_in, p_check_out, p_rooms, p_guests, nullif(trim(coalesce(p_note, '')), ''), (q ->> 'nights')::int, (q ->> 'rate')::numeric,
          (q ->> 'subtotal')::numeric, (q ->> 'discount')::numeric, (q ->> 'gst')::numeric, (q ->> 'total')::numeric, coalesce((q ->> 'first_stay')::boolean, false))
  returning id into bid;
  return q || jsonb_build_object('id', bid);
end $$;

-- Confirming re-checks the rooms under the same lock, so staff can never confirm an overlap (a request older than 12 hours stops holding rooms).
create or replace function public.set_booking_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare b record; total_rooms int; worst int;
begin
  select * into b from public.room_bookings where id = p_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if coalesce((select public.staff_role(b.cafe_id)), '') not in ('owner', 'manager') then raise exception 'Not allowed'; end if;
  if not ((b.status = 'requested' and p_status in ('confirmed', 'cancelled')) or (b.status = 'confirmed' and p_status in ('completed', 'cancelled'))) then raise exception 'That is not a valid next step'; end if;
  if p_status = 'confirmed' then
    perform pg_advisory_xact_lock(hashtext('room_bookings'));
    select (value ->> 'count')::int into total_rooms from public.settings where cafe_id = b.cafe_id and key = 'rooms';
    select coalesce(max(t.taken), 0) into worst from (
      select d, coalesce(sum(o.rooms), 0) as taken
        from generate_series(b.check_in, b.check_out - 1, interval '1 day') as d
        left join public.room_bookings o on o.cafe_id = b.cafe_id and o.status = 'confirmed' and o.id <> b.id and o.check_in <= d::date and o.check_out > d::date
       group by d) t;
    if worst + b.rooms > coalesce(total_rooms, 15) then raise exception 'Not enough free rooms: another booking already holds them for these dates'; end if;
  end if;
  update public.room_bookings set status = p_status where id = p_id;
end $$;

-- Tighter public caps (a real restaurant never reaches these in ten minutes).
update public.settings set value = jsonb_set(value, '{max_orders_cafe_10min}', '60') where key = 'ops';

-- Defence in depth: the public roles never need to truncate, add triggers, or write to tables directly (all public writes go through the
-- functions above); only row level security was guarding this before.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke insert, update, delete on all tables in schema public from anon;
alter function public.ist_day_start(int) set search_path = '';

-- Indexes for the lookups the room, banquet and customer pages make by phone and by date.
create index if not exists room_bookings_overlap_idx on public.room_bookings (cafe_id, check_in, check_out) where status in ('requested', 'confirmed');
create index if not exists room_bookings_phone_idx on public.room_bookings (public.norm_phone(guest_phone));
create index if not exists banquet_enquiries_phone_idx on public.banquet_enquiries (public.norm_phone(guest_phone), created_at);
create index if not exists orders_open_idx on public.orders (placed_at) where status in ('received', 'preparing', 'ready');
create index if not exists order_events_created_idx on public.order_events (created_at);
create index if not exists service_requests_created_idx on public.service_requests (created_at);
