-- Table orders: kitchen order tickets (KOT) sent from the counter's floor view to the kitchen screen.
--
-- A table's order lives on the counter laptop until it is settled (so the floor works with no internet). Each time new dishes
-- are added, the counter prints a small KOT and keeps a copy to send here. When the connection is up, the kitchen screen on any
-- device reads the tickets from this table and marks them ready. Offline, the printed slip (and a kitchen window on the same
-- laptop) still carries the order, and the copies are sent when the connection comes back.
--
-- Sending the same ticket twice is harmless: the device's key makes it idempotent.

create table public.kitchen_tickets (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  key text not null,                -- made on the device; the same ticket sent twice is stored once
  kot_no int not null,              -- the running KOT number printed on the slip (starts at 1 each day, per counter)
  counter text not null,            -- the counter letter that made it
  table_no text,                    -- table number or name, as on the floor
  guest text,
  note text,
  round int not null default 1,     -- 1 = first order of the table, 2 = first add-on, and so on
  lines jsonb not null,             -- [{name, variant, qty, addons: [name], note}]
  placed_at timestamptz not null,   -- when the counter made it (device clock, kept believable)
  ready_at timestamptz,             -- when the kitchen marked it ready
  created_at timestamptz not null default now(),
  unique (cafe_id, key)
);
create index kitchen_tickets_open on public.kitchen_tickets (cafe_id, placed_at desc);

alter table public.kitchen_tickets enable row level security;
-- Every staff role reads the tickets (the kitchen login is the main reader). Writes only go through the functions below.
create policy staff_read on public.kitchen_tickets for select to authenticated
  using ((select public.staff_role(cafe_id)) in ('owner', 'manager', 'kitchen'));
revoke insert, update, delete on public.kitchen_tickets from anon, authenticated;

-- Stores a batch of tickets from a counter. Returns the keys it stored (or already had), so the device can clear its queue.
create function public.push_kitchen_tickets(p_tickets jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cafe uuid;
  t jsonb; l jsonb;
  v_key text; v_at timestamptz; v_lines jsonb;
  done jsonb := '[]';
begin
  select cafe_id into v_cafe from public.staff_roles where user_id = (select auth.uid()) limit 1;
  if v_cafe is null then raise exception 'Only signed-in staff can send kitchen tickets'; end if;
  if p_tickets is null or jsonb_typeof(p_tickets) <> 'array' or jsonb_array_length(p_tickets) > 50 then raise exception 'Bad ticket batch'; end if;

  for t in select * from jsonb_array_elements(p_tickets) loop
    v_key := t ->> 'key';
    if v_key is null or length(v_key) not between 8 and 80 then raise exception 'Missing ticket key'; end if;
    if coalesce(t ->> 'counter', '') !~ '^[A-Z]$' then raise exception 'Bad counter'; end if;
    if (t ->> 'kot_no')::int not between 1 and 9999 then raise exception 'Bad KOT number'; end if;
    if length(coalesce(t ->> 'table_no', '')) > 20 or length(coalesce(t ->> 'guest', '')) > 60 or length(coalesce(t ->> 'note', '')) > 200 then
      raise exception 'Something on the ticket is too long';
    end if;
    v_lines := t -> 'lines';
    if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) not between 1 and 60 then raise exception 'The ticket has no dishes'; end if;
    for l in select * from jsonb_array_elements(v_lines) loop
      if coalesce(l ->> 'name', '') = '' or length(l ->> 'name') > 120 then raise exception 'Bad dish name'; end if;
      if (l ->> 'qty')::int not between 1 and 99 then raise exception 'Bad quantity'; end if;
    end loop;
    v_at := (t ->> 'placed_at')::timestamptz;
    -- A device clock can be wrong: keep the time within a believable window, else use the server's time.
    if v_at is null or v_at > now() + interval '10 minutes' or v_at < now() - interval '7 days' then v_at := now(); end if;

    insert into public.kitchen_tickets (cafe_id, key, kot_no, counter, table_no, guest, note, round, lines, placed_at)
    values (v_cafe, v_key, (t ->> 'kot_no')::int, t ->> 'counter', nullif(trim(t ->> 'table_no'), ''), nullif(trim(t ->> 'guest'), ''),
            nullif(trim(t ->> 'note'), ''), greatest(1, least(coalesce((t ->> 'round')::int, 1), 99)), v_lines, v_at)
    on conflict (cafe_id, key) do nothing;
    done := done || to_jsonb(v_key);
  end loop;
  return done;
end $$;
revoke execute on function public.push_kitchen_tickets(jsonb) from public, anon;
grant execute on function public.push_kitchen_tickets(jsonb) to authenticated;

-- The kitchen marks a ticket ready (or back to cooking, if pressed by mistake).
create function public.set_kitchen_ticket_ready(p_key text, p_ready boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cafe uuid;
begin
  select cafe_id into v_cafe from public.staff_roles where user_id = (select auth.uid()) limit 1;
  if v_cafe is null then raise exception 'Only signed-in staff can update kitchen tickets'; end if;
  update public.kitchen_tickets set ready_at = case when p_ready then coalesce(ready_at, now()) else null end
   where cafe_id = v_cafe and key = p_key;
end $$;
revoke execute on function public.set_kitchen_ticket_ready(text, boolean) from public, anon;
grant execute on function public.set_kitchen_ticket_ready(text, boolean) to authenticated;

-- Tickets are working notes, not records (the bill is the record): keep 30 days.
create function public.purge_kitchen_tickets() returns int
language sql security definer set search_path = '' as $$
  with gone as (delete from public.kitchen_tickets where placed_at < now() - interval '30 days' returning 1) select count(*)::int from gone;
$$;
revoke execute on function public.purge_kitchen_tickets() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('birch-kitchen-tickets-cleanup', '40 21 * * *', 'select public.purge_kitchen_tickets()');
  end if;
end $$;
