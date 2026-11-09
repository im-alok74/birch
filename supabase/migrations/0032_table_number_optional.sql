-- A dine-in order from the website no longer needs a table number: drop that one check from place_order.
do $$
declare
  fn oid;
  def text;
begin
  for fn in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'place_order' loop
    def := pg_get_functiondef(fn);
    def := regexp_replace(def, E'\n[^\n]*raise exception ''Tell us your table number''[^\n]*', '', 'g');
    execute def;
  end loop;
end $$;
