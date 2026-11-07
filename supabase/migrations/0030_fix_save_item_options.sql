-- Admin > Menu saves a dish's sizes and add-ons through ONE function. There were two (a staff-checked one from 0022 and a leftover from 0023/0024);
-- the staff-checked one lost each size's "discontinued" switch on every save. Keep the staff-checked one, make it keep the switch, drop the other.
drop function if exists public.save_item_options(uuid, jsonb, uuid[]);

create or replace function public.save_item_options(p_item uuid, p_variants jsonb, p_addons jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  select cafe_id into c from public.items where id = p_item;
  if c is null or coalesce(public.staff_role(c), '') not in ('owner', 'manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_variants, '[]')) <> 'array' or jsonb_typeof(coalesce(p_addons, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_variants, '[]')) > 10 or jsonb_array_length(coalesce(p_addons, '[]')) > 30 then
    raise exception 'invalid_options';
  end if;
  delete from public.item_variants where item_id = p_item;
  insert into public.item_variants (cafe_id, item_id, name, price, sort, available)
  select c, p_item, left(btrim(v ->> 'name'), 60), (v ->> 'price')::numeric, (n - 1)::int, coalesce((v ->> 'available')::boolean, true)
  from jsonb_array_elements(coalesce(p_variants, '[]')) with ordinality as t(v, n);
  delete from public.item_addons where item_id = p_item;
  insert into public.item_addons (item_id, addon_id)
  select p_item, a.id from public.addons a
   where a.cafe_id = c and a.id in (select x::uuid from jsonb_array_elements_text(coalesce(p_addons, '[]')) x);
end $$;
revoke execute on function public.save_item_options(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_item_options(uuid, jsonb, jsonb) to authenticated;
