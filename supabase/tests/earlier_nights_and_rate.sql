-- Front desk: earlier nights on a guest's current bill, and changing the room rate. Runs after billing.sql on the same
-- database (room 101's guest checked out there just now, room 102 still has a guest who came in "now").
\set ON_ERROR_STOP 1
create function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; end $$;
create function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'FAIL expected "%", got "%"', msg, sqlerrm; end if; return; end;
  raise exception 'FAIL expected an error "%": %', msg, q;
end $$;
-- A moment some India days ago, at an India time of day.
create function pg_temp.at(days int, hhmm text) returns timestamptz language sql as $$
  select (((now() at time zone 'Asia/Kolkata')::date - days)::text || ' ' || hhmm || '+05:30')::timestamptz $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

-- Entered today at the room's 2,500: one night so far.
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '103'), 'guest_name', 'Mohan Lal')) as stay \gset
select pg_temp.eq((public.stay_bill(:'stay') ->> 'total')::numeric, 2625.00, 'one night at 2,500 + 5%');

-- He really came two days ago: those nights go on the current bill.
select public.set_stay_check_in(:'stay', pg_temp.at(2, '14:00'));
select pg_temp.eq((public.stay_bill(:'stay') ->> 'nights')::int, 2, 'earlier nights added');
select pg_temp.eq((public.stay_bill(:'stay') ->> 'total')::numeric, 5250.00, '2 x 2,500 + 5%');

-- The rate changes after the room and price were chosen; the GST slab follows the new price.
select public.set_stay_rate(:'stay', 8000);
select pg_temp.eq((public.stay_bill(:'stay') ->> 'room_gst_percent')::numeric, 18::numeric, '18% at 8,000 a night');
select public.set_stay_rate(:'stay', 3000);
select pg_temp.eq((public.stay_bill(:'stay') ->> 'total')::numeric, 6300.00, '2 x 3,000 + 5%');
select pg_temp.fails(format('select public.set_stay_rate(%L, -5)', :'stay'), 'Enter the price per night');

-- The earlier check-in can be given at check-in too.
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '104'), 'guest_name', 'Late Entry',
  'check_in_at', pg_temp.at(3, '20:00'))) as stay4 \gset
select pg_temp.eq((public.stay_bill(:'stay4') ->> 'nights')::int, 3, 'three nights from the real check-in');
-- A wrong date is put right again.
select public.set_stay_check_in(:'stay4', pg_temp.at(1, '20:00'));
select pg_temp.eq((public.stay_bill(:'stay4') ->> 'nights')::int, 1, 'check-in moved back to last night');

-- Dates that cannot be right, and days when the room had another guest.
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '101'), 'guest_name', 'Clash',
  'check_in_at', pg_temp.at(1, '12:00'))), 'had another guest then: Ravi Kumar');
select pg_temp.fails(format('select public.set_stay_check_in(%L, %L)', :'stay', now() + interval '1 day'), 'check-in time is in the future');
select pg_temp.fails(format('select public.set_stay_check_in(%L, %L)', :'stay', now() - interval '400 days'), 'more than a year ago');

-- Check-out: the invoice is made today, with the earlier nights on it.
select public.check_out_guest(:'stay', jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 6300)));
select pg_temp.eq((select qty::int || ' x ' || rate::text || ' tax ' || tax::text from public.folio_charges where stay_id = :'stay' and kind = 'room'), '2 x 3000.00 tax 300.00', 'room line on the invoice');
select pg_temp.eq((select (checked_out_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date from public.hotel_stays where id = :'stay'), true, 'invoice dated today');
select pg_temp.eq((select count(distinct invoice_no) = count(invoice_no) from public.hotel_stays), true, 'no duplicate invoice numbers');
select pg_temp.fails(format('select public.set_stay_rate(%L, 2000)', :'stay'), 'already checked out');
select pg_temp.fails(format('select public.set_stay_check_in(%L, %L)', :'stay', pg_temp.at(3, '12:00')), 'already checked out');

-- Only the owner or a manager; the room check itself is never called directly.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.fails(format('select public.set_stay_rate(%L, 2000)', :'stay4'), 'Only the owner or a manager');
select pg_temp.fails(format('select public.check_stay_in(%L, null, now())', (select id from public.hotel_rooms limit 1)), 'permission denied');
reset role;
\echo EARLIER NIGHTS AND RATE TESTS PASSED
