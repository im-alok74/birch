-- A size (variant) can be switched off on its own, for example "Small pizza: discontinued".
-- Guests see it greyed out, the kitchen and admin can switch it back, and the database refuses an order for it.
alter table public.item_variants add column available boolean not null default true;

-- Admin > Menu saves sizes as one set; keep each size's availability.
create or replace function public.save_item_options(p_item uuid, p_variants jsonb, p_addons uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
declare v_cafe uuid;
begin
  select cafe_id into v_cafe from items where id = p_item;
  if v_cafe is null then raise exception 'item not found' using errcode = 'P0002'; end if;

  delete from item_variants where item_id = p_item;
  insert into item_variants (cafe_id, item_id, name, price, sort, available)
    select v_cafe, p_item, x.v ->> 'name', (x.v ->> 'price')::numeric, (x.n - 1)::int, coalesce((x.v ->> 'available')::boolean, true)
    from jsonb_array_elements(coalesce(p_variants, '[]'::jsonb)) with ordinality as x(v, n);

  delete from item_addons where item_id = p_item;
  insert into item_addons (item_id, addon_id) select p_item, a from unnest(coalesce(p_addons, '{}'::uuid[])) as a;
end $$;

-- Kitchen and staff: switch one size on or off without editing anything else (same rule as set_item_sold_out).
create function public.set_variant_available(p_variant uuid, p_available boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  select cafe_id into c from public.item_variants where id = p_variant;
  if c is null or (select public.staff_role(c)) is null then raise exception 'Not allowed'; end if;
  update public.item_variants set available = p_available where id = p_variant;
end $$;
revoke execute on function public.set_variant_available(uuid, boolean) from public, anon;
grant execute on function public.set_variant_available(uuid, boolean) to authenticated;

-- Server-side guard: place_order stores the chosen size's name on each order line, so refuse a switched-off size here.
create function public.refuse_unavailable_variant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.variant_name is not null and exists (
    select 1 from public.item_variants v where v.item_id = new.item_id and v.name = new.variant_name and not v.available
  ) then
    raise exception '% (%) is currently not available', new.name, new.variant_name;
  end if;
  return new;
end $$;
revoke execute on function public.refuse_unavailable_variant() from public, anon, authenticated;
create trigger order_items_refuse_unavailable_variant before insert on public.order_items
  for each row execute function public.refuse_unavailable_variant();
