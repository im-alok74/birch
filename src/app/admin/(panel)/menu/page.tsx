import { Pager } from "@/components/pager";
import { requireStaff } from "@/lib/admin/auth";
import { uploadsReady } from "@/lib/cloudinary";
import { pageCount, pageOf } from "@/lib/paginate";
import { createClient } from "@/lib/supabase/server";
import { MenuManager, type AdminItem } from "./menu-manager";

// Reads the signed-in session on every request, so this route is not an instant (prerendered) navigation.
export const instant = false;
export const metadata = { title: "Menu" };

/** The whole menu is about 250 dishes. The list shows 20 at a time, and a single category (at most ~25 dishes) all at once so it can be re-ordered. */
const SIZE = 20;
const SIZE_IN_CATEGORY = 50;
const SORTS = { sold_out: "sold_out", hidden: "hidden" } as const;

type Row = Omit<AdminItem, "image" | "price" | "discontinued"> & { price: number | string; image: { url: string; blur_data_url: string | null } | null };

export default async function AdminMenu({ searchParams }: { searchParams: Promise<{ filter?: string; cat?: string; q?: string; photo?: string; disc?: string; page?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const db = await createClient();
  const cats = await db.from("categories").select("id,name").order("sort");
  if (cats.error) throw new Error("Could not load the menu.");

  const cat = cats.data.some((c) => c.id === sp.cat) ? (sp.cat as string) : "all";
  const filter = sp.filter && sp.filter in SORTS ? (sp.filter as keyof typeof SORTS) : undefined;
  const noPhoto = sp.photo === "none";
  const onlyDisc = sp.disc === "1";
  // Commas, brackets and wildcards are PostgREST filter syntax; a dish name search never needs them.
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[,()*%\\"]/g, "");
  const size = cat === "all" ? SIZE : SIZE_IN_CATEGORY;
  const { page, from, to } = pageOf(sp.page, size);

  // Dishes that have a size switched off (for example Small pizza). Normally a handful of rows.
  const off = await db.from("item_variants").select("item_id,name").eq("available", false);
  const discontinuedBy = new Map<string, string[]>();
  for (const v of off.data ?? []) discontinuedBy.set(v.item_id as string, [...(discontinuedBy.get(v.item_id as string) ?? []), v.name as string]);

  let query = db
    .from("items")
    .select("id,category_id,name,price,is_veg,sold_out,hidden,is_special,image:media_assets!items_image_id_fkey(url,blur_data_url)", { count: "exact" })
    .order("sort")
    .range(from, to);
  if (cat !== "all") query = query.eq("category_id", cat);
  if (q) query = query.ilike("name", `%${q}%`);
  if (filter) query = query.eq(SORTS[filter], true);
  if (noPhoto) query = query.is("image_id", null);
  if (onlyDisc) query = query.in("id", discontinuedBy.size ? [...discontinuedBy.keys()] : ["00000000-0000-0000-0000-000000000000"]);

  // The count on the "No photo" chip: a count only, no rows.
  const [{ data, error, count }, photoless] = await Promise.all([query, db.from("items").select("id", { count: "exact", head: true }).is("image_id", null)]);
  if (error) throw new Error("Could not load the menu.");
  const total = count ?? 0;
  const rows: AdminItem[] = ((data ?? []) as unknown as Row[]).map((i) => ({
    ...i,
    discontinued: discontinuedBy.get(i.id) ?? [],
    price: Number(i.price),
    image: i.image ? { url: i.image.url, blur: i.image.blur_data_url } : null,
  }));
  const params = { cat: cat === "all" ? undefined : cat, q, filter, photo: noPhoto ? "none" : undefined, disc: onlyDisc ? "1" : undefined };

  return (
    <>
      <h1 className="mb-3 display text-4xl">Menu</h1>
      <MenuManager
        key={JSON.stringify([params, page])}
        categories={cats.data}
        initial={rows}
        filters={{ cat, q, filter, noPhoto, onlyDisc }}
        counts={{ noPhoto: photoless.count ?? 0, discontinued: discontinuedBy.size, shown: total }}
        uploadsReady={uploadsReady()}
      />
      <p className="mt-3 text-center text-sm text-muted" role="status">
        {total === 0 ? "" : total > size ? `Showing ${from + 1}–${Math.min(total, from + size)} of ${total} dishes` : `${total} ${total === 1 ? "dish" : "dishes"}`}
      </p>
      <Pager page={page} pages={pageCount(total, size)} path="/admin/menu" params={params} labels={["← Previous", "Next →"]} />
    </>
  );
}
