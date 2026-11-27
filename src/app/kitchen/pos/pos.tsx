"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gstSplit } from "@/lib/bill";
import { billNo, lineTotal, priceBill, validCounter, type PosBill, type PosLine, type PosTax } from "@/lib/pos";
import type { PosMenu } from "@/lib/pos-menu";
import * as store from "@/lib/pos-store";
import { Kot, type KotOrder } from "../kot";
import { PrinterSettings } from "../printer-settings";
import { PaperApply } from "@/lib/printer";
import { syncBills } from "./actions";

type Shop = { name: string; address: string; phone: string; gstin: string; fssai: string };
type Item = PosMenu["categories"][number]["items"][number];
type Printing = { bill: PosBill; stage: "bill" | "kot"; copy: boolean; at: number };

const inr = (v: number) => v.toFixed(2);
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const btn = "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition active:scale-95";

/** The printed customer bill (64 mm). Same look as the bill page, built from the bill kept on the device. */
function PosBillSlip({ b, shop, tax, copy }: { b: PosBill; shop: Shop; tax: PosTax; copy: boolean }) {
  const { cgst, sgst } = gstSplit(b.tax);
  return (
    <article className="bill">
      <header className="bill-head">
        <p className="bill-brand">BIRCH</p>
        <p className="bill-sub">Rooms · Restaurant · Banquet</p>
        {shop.address && <p className="bill-small">{shop.address}</p>}
        {shop.phone && <p className="bill-small">Ph: {shop.phone}</p>}
        {shop.gstin && <p className="bill-small">GSTIN: {shop.gstin}</p>}
        {shop.fssai && <p className="bill-small">FSSAI: {shop.fssai}</p>}
      </header>
      <p className="bill-title">TAX INVOICE{copy ? " (COPY)" : ""}</p>
      <div className="bill-meta">
        <span>Bill {b.billNo}</span>
        <span>{when.format(new Date(b.placedAt))}</span>
        <span>{b.orderType === "dine_in" ? (b.table ? `Table ${b.table}` : "Dine in") : "Takeaway"}</span>
        {b.name && <span>{b.name}</span>}
      </div>
      <table className="bill-items">
        <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>
          {b.lines.map((l) => (
            <tr key={l.key}>
              <td>
                {l.name}{l.variantName ? ` (${l.variantName})` : ""}
                {l.addons.map((a) => <span key={a.id} className="bill-addon">+ {a.name}</span>)}
              </td>
              <td>{l.qty}</td>
              <td>{inr(l.unitPrice + l.addons.reduce((s, a) => s + a.price, 0))}</td>
              <td>{inr(lineTotal(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="bill-sums">
        <div><dt>Subtotal</dt><dd>{inr(b.subtotal)}</dd></div>
        {b.tax > 0 && <div><dt>CGST</dt><dd>{inr(cgst)}</dd></div>}
        {b.tax > 0 && <div><dt>SGST</dt><dd>{inr(sgst)}</dd></div>}
        <div className="bill-total"><dt>TOTAL</dt><dd>Rs {inr(b.total)}</dd></div>
      </dl>
      <p className="bill-pay">PAID · {b.pay === "cash" ? "CASH" : "UPI"}</p>
      <p className="bill-foot">{tax.inclusive ? "Prices include GST. " : ""}Thank you for choosing Birch.<br />Visit again!</p>
    </article>
  );
}

function kotOf(b: PosBill): KotOrder {
  return {
    order_no: Number(b.billNo.split("-")[1]) || 0, order_type: b.orderType, placed_at: b.placedAt, guest_name: b.name || null, guest_phone: null, note: null,
    table_hint: b.table || null, bench: null, delivery_address: null, delivery_km: null, payment_status: "paid", payment_method: "counter",
    subtotal: b.subtotal, tax: b.tax, delivery_charge: 0, total: b.total, discount: 0,
    items: b.lines.map((l) => ({ id: l.key, name: l.name, variant_name: l.variantName, qty: l.qty, unit_price: l.unitPrice, addons: l.addons, note: null })),
  } as KotOrder;
}

export function Pos({ shop }: { shop: Shop }) {
  const [ready, setReady] = useState(false);
  const [counter, setCounter] = useState("");
  const [menu, setMenu] = useState<PosMenu | null>(null);
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<store.Queued[]>([]);
  const [recent, setRecent] = useState<PosBill[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [lines, setLines] = useState<PosLine[]>([]);
  const [picking, setPicking] = useState<{ item: Item; variantId: string; addonIds: string[] } | null>(null);
  const [type, setType] = useState<"dine_in" | "takeaway">("dine_in");
  const [table, setTable] = useState("");
  const [name, setName] = useState("");
  const [pay, setPay] = useState<"cash" | "upi">("cash");
  const [printing, setPrinting] = useState<Printing | null>(null);
  const [msg, setMsg] = useState("");
  const syncing = useRef(false);

  const refreshLocal = useCallback(() => {
    setQueue(store.getQueue());
    setRecent(store.getRecent());
  }, []);

  // Start: read what is on the device first (works offline), then ask the server whether the menu changed.
  useEffect(() => {
    const t = setTimeout(() => {
      setCounter(store.getCounter());
      setMenu(store.getMenu());
      setOnline(navigator.onLine);
      refreshLocal();
      setReady(true);
      void store.refreshMenu().then((r) => {
        if (r.menu) setMenu(r.menu);
        if (r.offline) setOnline(false);
      });
    }, 0);
    // Keep this page working with no internet: a small service worker caches the page and its scripts.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/pos-sw.js").then(() => navigator.serviceWorker.ready).then((reg) => {
        const urls = performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => p.startsWith("/_next/static/"));
        reg.active?.postMessage({ type: "warm", urls: [...new Set(urls)], page: "/kitchen/pos" });
      }).catch(() => {});
    }
    return () => clearTimeout(t);
  }, [refreshLocal]);

  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    const batch = store.getQueue().filter((b) => !b.error).slice(0, 20);
    if (!batch.length) return;
    syncing.current = true;
    try {
      const results = await syncBills(batch.map((b) => ({ ...b, error: undefined })));
      const sent = results.filter((r) => r.ok).map((r) => r.key);
      if (sent.length) store.markSent(sent);
      for (const r of results) if (!r.ok && r.key) store.markFailed(r.key, r.error ?? "Could not save");
      setOnline(true);
    } catch {
      setOnline(false); // no connection or the server is unreachable: the bills stay safely on the device
    } finally {
      syncing.current = false;
      refreshLocal();
    }
  }, [refreshLocal]);

  useEffect(() => {
    const up = () => { setOnline(true); void sync(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    const t = setInterval(() => void sync(), 30000);
    const first = setTimeout(() => void sync(), 1500);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); clearInterval(t); clearTimeout(first); };
  }, [sync]);

  // Print the bill, then the kitchen ticket. One at a time: the next starts when the browser says the previous one finished.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting((p) => (p && p.stage === "bill" && !p.copy ? { ...p, stage: "kot" } : null));
    window.addEventListener("afterprint", done, { once: true });
    window.print();
  }, [printing]);

  const tax = useMemo<PosTax>(() => menu?.tax ?? { gst_percent: 0 }, [menu]);
  const totals = useMemo(() => priceBill(lines, tax), [lines, tax]);
  const items = useMemo(() => {
    if (!menu) return [];
    const needle = q.trim().toLowerCase();
    return menu.categories
      .filter((c) => cat === "all" || c.id === cat)
      .flatMap((c) => c.items.filter((i) => !needle || i.name.toLowerCase().includes(needle)).map((i) => ({ i, cat: c.name })));
  }, [menu, q, cat]);

  function add(item: Item, variantId: string | null, addonIds: string[]) {
    const v = item.variants.find((x) => x.id === variantId) ?? null;
    const addons = item.addons.filter((a) => addonIds.includes(a.id));
    const key = [item.id, v?.id ?? "", ...addons.map((a) => a.id).sort()].join("|");
    setLines((ls) =>
      ls.some((l) => l.key === key)
        ? ls.map((l) => (l.key === key ? { ...l, qty: Math.min(99, l.qty + 1) } : l))
        : [...ls, { key, itemId: item.id, name: item.name, variantId: v?.id ?? null, variantName: v?.name ?? null, unitPrice: v?.price ?? item.price, addons, qty: 1 }],
    );
    setPicking(null);
  }
  const tap = (item: Item) => (item.variants.length || item.addons.length ? setPicking({ item, variantId: item.variants[0]?.id ?? "", addonIds: [] }) : add(item, null, []));
  const bump = (key: string, d: number) => setLines((ls) => ls.flatMap((l) => (l.key !== key ? [l] : l.qty + d < 1 ? [] : [{ ...l, qty: Math.min(99, l.qty + d) }])));

  function makeBill() {
    if (!lines.length || !counter) return;
    const n = store.nextSeq(counter);
    const bill: PosBill = {
      key: crypto.randomUUID(), billNo: billNo(counter, n), placedAt: new Date().toISOString(), orderType: type, table: type === "dine_in" ? table.trim() : "",
      name: name.trim(), pay, lines, ...totals,
    };
    // The bill is saved on the device first. If that fails (storage full), nothing is printed, so no bill exists only on paper.
    if (!store.enqueue(bill)) { setMsg("This device is out of storage, so the bill was not made. Free some space and try again."); return; }
    store.remember(bill);
    setMsg("");
    setLines([]); setTable(""); setName("");
    refreshLocal();
    setPrinting({ bill, stage: "bill", copy: false, at: Date.now() });
    void sync();
  }

  if (!ready) return <p className="p-6">Loading…</p>;

  if (!validCounter(counter))
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="font-display text-3xl">Name this counter</h1>
        <p className="mt-2 text-muted">Pick one letter for this device. Its bills are numbered A-000001, A-000002 and so on. Every counter or device needs its own letter, or two bills could share a number.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {"ABCDEFGH".split("").map((c) => (
            <button key={c} className={`${btn} border border-border bg-surface`} onClick={() => { store.setCounter(c); setCounter(c); }}>{c}</button>
          ))}
        </div>
      </div>
    );

  const failed = queue.filter((b) => b.error);
  const waiting = queue.length - failed.length;

  return (
    <>
      <PaperApply />
      <div className="print:hidden">
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2">
          <div className="flex items-center gap-2">
            <Link href="/kitchen" className="text-sm font-medium underline-offset-4 hover:underline">← Kitchen</Link>
            <b>Counter {counter}</b>
            <PrinterSettings className="rounded-full border border-border px-3 py-1 text-xs font-semibold" />
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className={`rounded-full px-3 py-1 ${online ? "bg-[#1f7a4d]/15 text-[#1f7a4d]" : "bg-[#b3202a]/15 text-[#b3202a]"}`}>{online ? "Online" : "Offline: bills are saved here"}</span>
            {waiting > 0 && <button onClick={() => void sync()} className="rounded-full border border-border px-3 py-1">{waiting} waiting to send · Send now</button>}
          </div>
        </div>
        {failed.length > 0 && (
          <div className="border-b border-[#b3202a]/30 bg-[#b3202a]/10 px-4 py-2 text-sm">
            <b>{failed.length} bill{failed.length > 1 ? "s" : ""} could not be saved on the server.</b> They are safe on this device. Tell the owner.
            {failed.map((b) => <p key={b.key}>{b.billNo}: {b.error}</p>)}
            <button className="mt-1 underline" onClick={() => { failed.forEach((b) => store.clearError(b.key)); refreshLocal(); void sync(); }}>Try again</button>
          </div>
        )}

        {!menu ? (
          <p className="p-6">{online ? "Loading the menu…" : "No menu on this device yet. Connect to the internet once to load it."}</p>
        ) : (
          <div className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[1.4fr_1fr]">
            <section>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a dish" className="min-h-11 w-full rounded-xl border border-border bg-surface px-3" aria-label="Search a dish" />
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {[{ id: "all", name: "All" }, ...menu.categories].map((c) => (
                  <button key={c.id} onClick={() => setCat(c.id)} className={`${btn} shrink-0 border ${cat === c.id ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface"}`}>{c.name}</button>
                ))}
              </div>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border bg-surface">
                {items.map(({ i }) => (
                  <li key={i.id}>
                    <button disabled={i.out} onClick={() => tap(i)} className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left disabled:opacity-40">
                      <span><span className={`mr-2 inline-block h-2.5 w-2.5 rounded-sm border ${i.veg ? "border-[#1a7f37] bg-[#1a7f37]" : "border-[#b3202a] bg-[#b3202a]"}`} aria-hidden />{i.name}{i.out ? " (sold out)" : ""}</span>
                      <span className="shrink-0 font-semibold">{i.variants.length ? "from " : ""}{inr(i.price)}</span>
                    </button>
                  </li>
                ))}
                {!items.length && <li className="p-4 text-center text-muted">No dish matches.</li>}
              </ul>
            </section>

            <aside className="lg:sticky lg:top-16 lg:self-start">
              <div className="rounded-xl border border-border bg-surface p-3">
                <h2 className="font-semibold">Bill</h2>
                {!lines.length && <p className="py-4 text-sm text-muted">Tap a dish to add it.</p>}
                <ul className="divide-y divide-border">
                  {lines.map((l) => (
                    <li key={l.key} className="flex items-center gap-2 py-2 text-sm">
                      <span className="min-w-0 flex-1">{l.name}{l.variantName ? ` (${l.variantName})` : ""}{l.addons.map((a) => <span key={a.id} className="block text-xs text-muted">+ {a.name}</span>)}</span>
                      <button className={`${btn} border border-border`} onClick={() => bump(l.key, -1)} aria-label={`Fewer ${l.name}`}>−</button>
                      <b className="w-6 text-center">{l.qty}</b>
                      <button className={`${btn} border border-border`} onClick={() => bump(l.key, 1)} aria-label={`More ${l.name}`}>+</button>
                      <span className="w-16 text-right font-semibold">{inr(lineTotal(l))}</span>
                    </li>
                  ))}
                </ul>
                {lines.length > 0 && (
                  <dl className="mt-2 space-y-0.5 border-t border-border pt-2 text-sm">
                    <div className="flex justify-between"><dt>Subtotal</dt><dd>{inr(totals.subtotal)}</dd></div>
                    {totals.tax > 0 && <div className="flex justify-between"><dt>GST {tax.gst_percent}%{tax.inclusive ? " (included)" : ""}</dt><dd>{inr(totals.tax)}</dd></div>}
                    <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>Rs {inr(totals.total)}</dd></div>
                  </dl>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["dine_in", "takeaway"] as const).map((t) => (
                    <button key={t} onClick={() => setType(t)} className={`${btn} border ${type === t ? "border-brand bg-brand text-brand-foreground" : "border-border"}`}>{t === "dine_in" ? "Dine in" : "Takeaway"}</button>
                  ))}
                  {type === "dine_in" && <input value={table} onChange={(e) => setTable(e.target.value)} placeholder="Table no." maxLength={20} className="min-h-11 rounded-xl border border-border px-3" aria-label="Table number" />}
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" maxLength={60} className="min-h-11 rounded-xl border border-border px-3" aria-label="Guest name" />
                  {(["cash", "upi"] as const).map((p) => (
                    <button key={p} onClick={() => setPay(p)} className={`${btn} border ${pay === p ? "border-brand bg-brand text-brand-foreground" : "border-border"}`}>{p === "cash" ? "Cash" : "UPI"}</button>
                  ))}
                </div>
                {msg && <p className="mt-2 text-sm font-semibold text-[#b3202a]">{msg}</p>}
                <button disabled={!lines.length} onClick={makeBill} className={`${btn} mt-3 w-full bg-brand text-brand-foreground disabled:opacity-40`}>Paid · Print bill · Rs {inr(totals.total)}</button>
                <button disabled={!lines.length} onClick={() => setLines([])} className="mt-2 w-full text-sm text-muted underline disabled:opacity-40">Clear</button>
              </div>

              {recent.length > 0 && (
                <details className="mt-3 rounded-xl border border-border bg-surface p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">Recent bills ({recent.length})</summary>
                  <ul className="mt-2 divide-y divide-border">
                    {recent.slice(0, 10).map((b) => (
                      <li key={b.key} className="flex items-center justify-between gap-2 py-2">
                        <span>{b.billNo} · Rs {inr(b.total)}{queue.some((x) => x.key === b.key) ? " · not sent yet" : ""}</span>
                        <button className="underline" onClick={() => setPrinting({ bill: b, stage: "bill", copy: true, at: Date.now() })}>Reprint</button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </aside>
          </div>
        )}

        {picking && (
          <div role="dialog" aria-modal="true" aria-label={`Choose options for ${picking.item.name}`} className="fixed inset-0 z-20 grid place-items-end bg-black/40 sm:place-items-center">
            <div className="w-full max-w-md rounded-t-2xl bg-surface p-4 sm:rounded-2xl">
              <h3 className="text-lg font-semibold">{picking.item.name}</h3>
              {picking.item.variants.length > 0 && (
                <div className="mt-2 grid gap-2">
                  {picking.item.variants.map((v) => (
                    <button key={v.id} onClick={() => setPicking({ ...picking, variantId: v.id })} className={`${btn} justify-between border ${picking.variantId === v.id ? "border-brand bg-brand/10" : "border-border"}`}><span>{v.name}</span><span>{inr(v.price)}</span></button>
                  ))}
                </div>
              )}
              {picking.item.addons.length > 0 && (
                <div className="mt-3 grid gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Extras</p>
                  {picking.item.addons.map((a) => (
                    <label key={a.id} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border px-3">
                      <span className="flex items-center gap-2"><input type="checkbox" checked={picking.addonIds.includes(a.id)} onChange={(e) => setPicking({ ...picking, addonIds: e.target.checked ? [...picking.addonIds, a.id] : picking.addonIds.filter((x) => x !== a.id) })} />{a.name}</span>
                      <span>+{inr(a.price)}</span>
                    </label>
                  ))}
                </div>
              )}
              <div className="mt-4 flex gap-2">
                <button className={`${btn} flex-1 border border-border`} onClick={() => setPicking(null)}>Cancel</button>
                <button className={`${btn} flex-1 bg-brand text-brand-foreground`} onClick={() => add(picking.item, picking.variantId || null, picking.addonIds)}>Add</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {printing && (
        <div className="hidden print:block">
          {printing.stage === "bill" ? <PosBillSlip b={printing.bill} shop={shop} tax={tax} copy={printing.copy} /> : <Kot o={kotOf(printing.bill)} printedAt={printing.at} />}
        </div>
      )}
    </>
  );
}
