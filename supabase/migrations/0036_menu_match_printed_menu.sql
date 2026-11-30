-- Make the menu match the printed menu (D:\ig reels\Copy of birch hotal menu.pptx). Backup first, in a schema that the API does not expose.
-- Already applied to the live database on 2026-12-01 (migration "menu_match_printed_menu").
create schema if not exists backup;
create table backup.items_20261201 as table public.items;
create table backup.item_variants_20261201 as table public.item_variants;

do $m$
declare n int;
begin
  -- 1. Names and prices that differ from the printed menu (37 items).
  create temp table fx(old_name text, new_name text, new_price numeric) on commit drop;
  insert into fx values
    ('Tomato Soup','Tomato Soup',117),('Manchow Soup Veg','Manchow Soup',127),('Hot & Sour Soup Veg','Hot & Sour Soup',127),('Lemon Coriander Soup Veg','Lemon Coriander Soup',127),
    ('Cream of Mushroom Soup','Cream of Mushroom Soup',137),('Cream of Broccoli Soup','Cream of Broccoli Soup',137),
    ('Manchow Soup Chicken','Manchow Chicken Soup',147),('Hot & Sour Soup Chicken','Hot & Sour Chicken Soup',147),('Lemon Coriander Soup Chicken','Lemon Coriander Chicken Soup',147),
    ('Cream of Chicken Soup','Cream of Chicken Soup',157),('Paya Soup','Paya Soup',207),
    ('Greek Salad','Greek Salad',187),('Russian Salad','Russian Salad',167),
    ('Chicken Afgani Kabab','Murgh Afghani',377),('Murgh Kali Mirch Kabab','Murgh Kali Mirch Tikka',377),('Murgh Tangari Kabab','Stuffed Tangri Kabab',387),
    ('Chicken Cheese Sheek Kabab','Chicken Cheese Seekh Kabab',387),('Mutton Sheek Kabab','Mutton Seekh Kabab',467),
    ('Paneer Tikka','Paneer Tikka',257),('Paneer Malai Tikka Kabab','Paneer Malai Tikka',277),
    ('Classic French Fries','French Fries',137),('Paneer Chilly','Chilli Paneer',297),('Paneer 65','Paneer 65',287),('Veg Manchurian','Veg Manchurian',237),('Mushroom Chilly','Mushroom Chilli',277),
    ('Veg Fried Rice','Veg Fried Rice',187),('Veg Hakka Noodles','Hakka Noodles',207),('Veg Schezwan Noodles','Schezwan Noodles',217),
    ('Chicken Chilly','Chilli Chicken',277),('Chicken 65','Chicken 65',277),('Chicken Lollipop','Chicken Lollipop',347),('Chicken Drumstick','Chicken Drumstick',347),
    ('Crispy Chicken','Crispy Chicken',377),('Hot Garlic Chicken','Chicken Hot Garlic Sauce',297),('Butter Garlic Chicken','Butter Garlic Chicken',297),('Schezwan Lollipop','Schezwan Lollipop',367),('Chicken Manchurian','Chicken Manchurian',267);
  update public.items i set name = f.new_name, price = f.new_price from fx f where i.name = f.old_name;
  get diagnostics n = row_count;
  if n <> 37 then raise exception 'expected 37 item updates, got %', n; end if;

  -- 2. Sizes: Murgh Afghani Half is 377 (Full stays 587); Chilli Chicken is sold Bone 277 / Boneless 297; pizzas have only Medium and Large.
  update public.item_variants v set price = 377 from public.items i where v.item_id = i.id and i.name = 'Murgh Afghani' and v.name = 'Half';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 Murgh Afghani size, got %', n; end if;
  insert into public.item_variants (cafe_id, item_id, name, price, sort) select i.cafe_id, i.id, v.n, v.p, v.s from public.items i, (values ('Bone',277,0),('Boneless',297,1)) v(n,p,s) where i.name = 'Chilli Chicken';
  delete from public.item_variants v using public.items i, public.categories c where v.item_id = i.id and c.id = i.category_id and c.slug in ('pizza-veg','pizza-nonveg') and v.name like 'Small%';
  get diagnostics n = row_count;
  if n <> 18 then raise exception 'expected 18 Small pizza sizes, got %', n; end if;
  update public.items i set price = (select v.price from public.item_variants v where v.item_id = i.id and v.name like 'Medium%') from public.categories c where c.id = i.category_id and c.slug in ('pizza-veg','pizza-nonveg');
  get diagnostics n = row_count;
  if n <> 18 then raise exception 'expected 18 pizza base prices, got %', n; end if;

  -- 3. Items on the printed menu that were not in the database (37).
  create temp table nw(ord int, slug text, name text, price numeric, veg boolean, special boolean) on commit drop;
  insert into nw values
    (1,'soups','Sweet Corn Soup',127,true,false),(2,'soups','Sweet Corn Chicken Soup',147,false,false),
    (1,'salads','Pasta Salad',167,true,false),(2,'salads','Fruit Salad',167,true,false),
    (1,'kebabs','Murgh Tikka',357,false,false),(2,'kebabs','Murgh Lahsuni Tikka',377,false,false),(3,'kebabs','Murgh Malai Tikka',377,false,false),(4,'kebabs','Tandoori Chicken',299,false,false),(5,'kebabs','Leg Kabab',209,false,false),
    (6,'kebabs','Chicken Pahadi Kabab',377,false,false),(7,'kebabs','Chicken Angara Kabab',357,false,false),(8,'kebabs','Fish Fingers',297,false,false),(9,'kebabs','Fish Malai Tikka',347,false,false),(10,'kebabs','Fish & Chips',297,false,false),
    (1,'starters-veg','Dahi Kabab',267,true,false),(2,'starters-veg','Hara Bhara Kabab',257,true,false),(3,'starters-veg','Tandoori Soya Chaap',297,true,false),(4,'starters-veg','Tandoori Malai Soya Chaap',297,true,false),
    (5,'starters-veg','Paneer Haryali',287,true,false),(6,'starters-veg','Multani Mushroom Tikka',287,true,false),(7,'starters-veg','Mushroom Kurkure',307,true,false),(8,'starters-veg','Corn Matar Tikki',277,true,true),
    (9,'starters-veg','Spring Rolls',237,true,false),(10,'starters-veg','Cheesy Balls',237,true,false),(11,'starters-veg','Baby Corn Chilli',257,true,false),(12,'starters-veg','Crispy Baby Corn',257,true,false),
    (13,'starters-veg','Corn Salt & Pepper',247,true,false),(14,'starters-veg','Honey Chilli Potato',197,true,false),(15,'starters-veg','Gobi Manchurian',197,true,false),
    (1,'starters-nonveg','Paper Chicken',377,false,false),(2,'starters-nonveg','Fish Chilli',287,false,false),
    (1,'chinese','Schezwan Fried Rice',197,true,false),(2,'chinese','Egg Fried Rice',187,false,false),(3,'chinese','Chicken Fried Rice',207,false,false),(4,'chinese','Chicken Schezwan Fried Rice',217,false,false),
    (5,'chinese','Chicken Hakka Noodles',217,false,false),(6,'chinese','Chicken Schezwan Noodles',227,false,false);
  insert into public.items (cafe_id, category_id, name, price, is_veg, is_special, sort)
  select c.cafe_id, c.id, w.name, w.price, w.veg, w.special,
         coalesce((select max(x.sort) from public.items x where x.category_id = c.id), 0) + row_number() over (partition by w.slug order by w.ord)
  from nw w join public.categories c on c.slug = w.slug;
  get diagnostics n = row_count;
  if n <> 37 then raise exception 'expected 37 new items, got %', n; end if;
  insert into public.item_variants (cafe_id, item_id, name, price, sort)
  select i.cafe_id, i.id, v.n, v.p, v.s from public.items i join (values ('Tandoori Chicken','Half',299,0),('Tandoori Chicken','Full',499,1),('Leg Kabab','Half',209,0),('Leg Kabab','Full',399,1)) v(item,n,p,s) on i.name = v.item;
  get diagnostics n = row_count;
  if n <> 4 then raise exception 'expected 4 new sizes, got %', n; end if;
end $m$;
