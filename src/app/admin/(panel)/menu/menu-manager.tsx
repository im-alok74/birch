"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ImageUploader } from "@/components/admin/image-uploader";
import { Sortable } from "@/components/admin/sortable";
import { btn, card, input } from "@/components/admin/ui";
import { bulkSet, removeItemImage, reorderItems, setItemImage, setPrice, toggleItem } from "./actions";

export type AdminItem = { id: string; category_id: string; name: string; price: number; is_veg: boolean; sold_out: boolean; hidden: boolean; is_special: boolean; discontinued: string[]; image: { url: string; blur: string | null } | null };
export type MenuFilters = { cat: string; q: string; filter?: "sold_out" | "hidden"; noPhoto: boolean; onlyDisc: boolean };
type Flag = "sold_out" | "hidden" | "is_special";

const flagLabel: Record<Flag, string> = { sold_out: "Sold out", hidden: "Hidden", is_special: "Today's special" };

const chip = (on: boolean, tone: "espresso" | "brand") =>
  `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm ${on ? (tone === "brand" ? "border-brand bg-brand text-brand-foreground" : "border-espresso bg-espresso text-[#fbf6ef]") : "border-border bg-surface"}`;

/**
 * One page of the menu list. Searching, the category chips and the filters are links and a form, so the server filters and
 * pages the list (20 dishes at a time). Only the dishes on this page are loaded; everything on this screen edits them in place.
 */
export function MenuManager({ categories, initial, filters, counts, uploadsReady }: { categories: { id: string; name: string }[]; initial: AdminItem[]; filters: MenuFilters; counts: { noPhoto: number; discontinued: number; shown: number }; uploadsReady: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const { cat, q, filter, noPhoto, onlyDisc } = filters;

  /** The address for this list with some filters changed; changing a filter always goes back to page 1. */
  const href = (over: Partial<{ cat: string; photo: string; disc: string; q: string }>) => {
    const p = new URLSearchParams();
    const next = { cat: cat === "all" ? "" : cat, photo: noPhoto ? "none" : "", disc: onlyDisc ? "1" : "", q, ...over };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    if (filter) p.set("filter", filter);
    const qs = p.toString();
    return qs ? `/admin/menu?${qs}` : "/admin/menu";
  };
  const canReorder = cat !== "all" && !q && !filter && !noPhoto && !onlyDisc;

  /** Optimistic update: change the screen now, undo and explain if the server refuses. */
  function run(patch: (list: AdminItem[]) => AdminItem[], action: () => Promise<unknown>) {
    const before = items;
    setItems(patch);
    setError("");
    start(async () => {
      try {
        await action();
      } catch (e) {
        setItems(before);
        setError(e instanceof Error ? e.message : "That did not save. Try again.");
      }
    });
  }

  const flip = (id: string, f: Flag, v: boolean) => run((l) => l.map((i) => (i.id === id ? { ...i, [f]: v } : i)), () => toggleItem(id, f, v));
  const bulk = (f: Flag, v: boolean) => {
    const ids = [...picked];
    run((l) => l.map((i) => (picked.has(i.id) ? { ...i, [f]: v } : i)), () => bulkSet(ids, f, v));
    setPicked(new Set());
  };
  const reorder = (next: AdminItem[]) => {
    const ids = new Set(next.map((i) => i.id));
    run((l) => [...next, ...l.filter((i) => !ids.has(i.id))], () => reorderItems(next.map((i) => i.id)));
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3 sm:flex-nowrap">
        <form action="/admin/menu" className="flex min-w-0 flex-1 gap-2">
          {cat !== "all" && <input type="hidden" name="cat" value={cat} />}
          {noPhoto && <input type="hidden" name="photo" value="none" />}
          {onlyDisc && <input type="hidden" name="disc" value="1" />}
          {filter && <input type="hidden" name="filter" value={filter} />}
          <input name="q" defaultValue={q} placeholder="Search items" aria-label="Search items" className={input} />
          <button className={`${btn.ghost} shrink-0`}>Search</button>
          {q && <Link href={href({ q: "" })} prefetch={false} className="inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-brand">Clear</Link>}
        </form>
        <Link href="/admin/menu/new" className={`${btn.primary} shrink-0`}>Add item</Link>
      </div>
      {!uploadsReady && (
        <p role="alert" className="mt-3 rounded-2xl bg-gold/20 p-3 text-sm">
          Photo uploads are not switched on yet. The owner needs to add the Cloudinary <strong>API key</strong> and <strong>API secret</strong> to the site settings (<code>.env.local</code>: <code>CLOUDINARY_API_KEY</code> and <code>CLOUDINARY_API_SECRET</code>) and restart the site. Until then the Photo buttons will show an error.
        </p>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none]">
        <Link href={href({ photo: noPhoto ? "" : "none" })} prefetch={false} aria-current={noPhoto ? "true" : undefined} className={chip(noPhoto, "espresso")}>
          No photo <span className="text-xs opacity-75">{counts.noPhoto}</span>
        </Link>
        <Link href={href({ disc: onlyDisc ? "" : "1" })} prefetch={false} aria-current={onlyDisc ? "true" : undefined} className={chip(onlyDisc, "espresso")}>
          Discontinued sizes <span className="text-xs opacity-75">{counts.discontinued}</span>
        </Link>
        {[{ id: "all", name: "All" }, ...categories].map((c) => (
          <Link key={c.id} href={href({ cat: c.id === "all" ? "" : c.id })} prefetch={false} aria-current={cat === c.id ? "true" : undefined} className={chip(cat === c.id, "brand")}>
            {c.name}
          </Link>
        ))}
      </div>

      {filter && <p className="mb-2 text-sm text-muted">Showing {filter === "sold_out" ? "sold out" : "hidden"} items. <Link className="text-brand" prefetch={false} href="/admin/menu">Show all</Link></p>}
      {canReorder && <p className="mb-2 text-sm text-muted">Drag the handle to reorder this category.</p>}
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-nonveg">{error}</p>

      {picked.size > 0 && (
        <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 shadow-card">
          <span className="text-sm font-medium">{picked.size} selected</span>
          <button className={btn.ghost} onClick={() => bulk("hidden", true)}>Hide</button>
          <button className={btn.ghost} onClick={() => bulk("hidden", false)}>Show</button>
          <button className={btn.ghost} onClick={() => bulk("sold_out", true)}>Sold out</button>
          <button className={btn.ghost} onClick={() => bulk("sold_out", false)}>Back in stock</button>
          <button className="ml-auto text-sm text-muted underline" onClick={() => setPicked(new Set())}>Clear</button>
        </div>
      )}

      {items.length === 0 ? (
        <p className="py-12 text-center text-muted">
          No items here.{(q || noPhoto || onlyDisc || cat !== "all" || filter) && <> <Link className="text-brand" prefetch={false} href="/admin/menu">Clear filters</Link></>}
        </p>
      ) : (
        <Sortable items={items} onReorder={canReorder ? reorder : () => {}} className="space-y-2">
          {(item, handle) => (
            <div className={`${card} ${item.hidden ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-1 gap-y-2 sm:flex-nowrap">
                {canReorder && handle}
                <input type="checkbox" aria-label={`Select ${item.name}`} checked={picked.has(item.id)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(item.id); else n.delete(item.id); return n; })} className="mr-2 h-5 w-5 shrink-0 accent-[var(--brand)]" />
                <button type="button" onClick={() => setEditing(editing === item.id ? null : item.id)} aria-expanded={editing === item.id} aria-label={item.image ? `Edit photo of ${item.name}` : `Add photo for ${item.name}`} className="relative mr-2 h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-border text-[10px] font-medium text-muted">
                  {item.image ? <Image src={item.image.url} alt="" fill sizes="48px" className="object-cover" /> : <span className="flex h-full items-center justify-center text-center leading-tight">Add<br />photo</span>}
                </button>
                <span aria-label={item.is_veg ? "Vegetarian" : "Non-vegetarian"} className={`h-3 w-3 shrink-0 rounded-full ${item.is_veg ? "bg-veg" : "bg-nonveg"}`} />
                <Link href={`/admin/menu/${item.id}`} className="ml-2 min-w-0 flex-1 basis-32 truncate font-medium">{item.name}{item.discontinued.length > 0 && <span className="ml-2 rounded-full bg-gold/25 px-2 py-0.5 text-xs font-semibold text-gold-text">{item.discontinued.join(", ")} discontinued</span>}</Link>
                <label className="ml-auto flex items-center gap-1 text-sm text-muted">
                  ₹
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    defaultValue={item.price}
                    aria-label={`Price of ${item.name}`}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v !== item.price) run((l) => l.map((i) => (i.id === item.id ? { ...i, price: v } : i)), () => setPrice(item.id, v));
                    }}
                    className="min-h-11 w-20 rounded-xl border border-border bg-background px-2 text-right text-base text-foreground tabular-nums"
                  />
                </label>
              </div>
              {editing === item.id && (
                <div className="mt-3 rounded-2xl border border-border bg-background p-3">
                  <ImageUploader
                    kind="menu"
                    aspect={4 / 3}
                    current={item.image}
                    onUploaded={async (u) => {
                      const res = await setItemImage(item.id, u);
                      if (res.ok && res.image) {
                        const image = res.image;
                        setItems((l) => l.map((i) => (i.id === item.id ? { ...i, image } : i)));
                        router.refresh();
                      }
                      return res;
                    }}
                    onRemove={async () => {
                      await removeItemImage(item.id);
                      setItems((l) => l.map((i) => (i.id === item.id ? { ...i, image: null } : i)));
                      router.refresh();
                    }}
                  />
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {(Object.keys(flagLabel) as Flag[]).map((f) => (
                  <button key={f} role="switch" aria-checked={item[f]} onClick={() => flip(item.id, f, !item[f])} className={`min-h-11 rounded-full border px-3 text-sm transition active:scale-95 ${item[f] ? "border-brand bg-brand/10 font-medium text-brand" : "border-border text-muted"}`}>
                    {flagLabel[f]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Sortable>
      )}
      {pending && <p className="sr-only">Saving</p>}
    </div>
  );
}
