"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gstSplit } from "@/lib/bill";
import { gstinError } from "@/lib/gst";
import { billNo, discountAmount, lineTotal, priceBill, round2, validCounter, type PosBill, type PosLine, type PosTax } from "@/lib/pos";
import { DEFAULT_COUNTER } from "@/lib/pos-config";
import { waHref } from "@/lib/format";
import type { PosMenu } from "@/lib/pos-menu";
import * as store from "@/lib/pos-store";
import { floorTables, getTabs, linesSig, markAllSent, saveTabs, tableState, unsentLines, type Tab, type TabBill, type TableState } from "@/lib/pos-tabs";
import { addTicket, clearSent, getKotOutbox, kotLines, takeKotNo, type KotTicket } from "@/lib/kot-feed";
import { PaperApply } from "@/lib/printer";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { Kot, type KotOrder } from "../kot";
import { SmallKot } from "../small-kot";
import { pushTickets } from "../kots/actions";
import { PrinterSettings } from "../printer-settings";
import { syncBills, voidBill } from "./actions";
import { verifyManagerPin } from "../../admin/(panel)/counter/actions";

type Shop = { name: string; address: string; phone: string; gstin: string; fssai: string };
type Item = PosMenu["categories"][number]["items"][number];
type Printing = { bill?: PosBill; kotBill?: PosBill; guest: boolean; kot: boolean; copy: boolean; at: number; small?: KotTicket[]; due?: boolean };
type PrintChoice = "both" | "guest" | "kot" | "whatsapp" | "none";
const PAY_LABEL = { cash: "CASH", upi: "UPI", card: "CARD", split: "CASH + UPI", later: "PAY LATER" } as const;
// The words on the payment buttons are Petpooja's, which the manager already uses: Part is a split payment, Due is pay later.
const PAY_BUTTON = { cash: "Cash", upi: "UPI", card: "Card", split: "Part", later: "Due" } as const;
type PayMode = keyof typeof PAY_BUTTON;
// Table colours as on Petpooja's floor: blank, running (blue), running KOT (yellow), printed (green).
const TABLE_LOOK: Record<TableState, { card: string; name: string; dot: string }> = {
  free: { card: "border-dashed border-border bg-surface", name: "Blank table", dot: "border border-dashed border-border bg-surface" },
  running: { card: "border-sky-600 bg-sky-100 text-sky-950", name: "Running table", dot: "bg-sky-500" },
  kot: { card: "border-amber-500 bg-amber-100 text-amber-950", name: "Running KOT table", dot: "bg-amber-400" },
  billed: { card: "border-green-600 bg-green-100 text-green-950", name: "Printed table", dot: "bg-green-500" },
};

const inr = (v: number) => v.toFixed(2);
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const btn = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold transition active:scale-95 disabled:opacity-40";
const seg = (on: boolean) => `${btn} border ${on ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface"}`;

/** A weak connection can leave a request hanging for minutes. Give up waiting after `ms`, so the screen never freezes. */
const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

/** The printed customer bill (64 mm). Same look as the bill page, built from the bill kept on the device. */
function PosBillSlip({ b, shop, tax, copy, due = false }: { b: PosBill; shop: Shop; tax: PosTax; copy: boolean; due?: boolean }) {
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
      <p className="bill-title">{due ? "TAX INVOICE" : b.pay === "later" ? "BILL · PAYMENT PENDING" : "TAX INVOICE"}{copy ? " (COPY)" : ""}</p>
      <div className="bill-meta">
        <span>Bill {b.billNo}</span>
        <span>{when.format(new Date(b.placedAt))}</span>
        <span>{b.orderType === "dine_in" ? (b.table ? `Table ${b.table}` : "Dine in") : "Takeaway"}</span>
        {b.name && <span>{b.name}</span>}
      </div>
      {b.buyer?.name && (
        <div className="bill-small bill-addr">
          <p><b>Billed to:</b> {b.buyer.name}</p>
          {b.buyer.gstin && <p>GSTIN: {b.buyer.gstin}</p>}
          {b.buyer.address && <p>{b.buyer.address}</p>}
        </div>
      )}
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
        {(b.discount ?? 0) > 0 && <div><dt>Discount</dt><dd>-{inr(b.discount ?? 0)}</dd></div>}
        {b.tax > 0 && <div><dt>CGST</dt><dd>{inr(cgst)}</dd></div>}
        {b.tax > 0 && <div><dt>SGST</dt><dd>{inr(sgst)}</dd></div>}
        {(b.roundOff ?? 0) !== 0 && <div><dt>Round off</dt><dd>{(b.roundOff ?? 0) > 0 ? "+" : ""}{inr(b.roundOff ?? 0)}</dd></div>}
        <div className="bill-total"><dt>TOTAL</dt><dd>Rs {inr(b.total)}</dd></div>
      </dl>
      <p className="bill-pay">{due ? "AMOUNT DUE · PLEASE PAY AT THE COUNTER" : b.pay === "later" ? "PAY LATER" : `PAID · ${PAY_LABEL[b.pay]}`}</p>
      {b.pay === "split" && <p className="bill-small">Cash {inr(b.cashAmount ?? 0)} · UPI {inr(b.upiAmount ?? 0)}</p>}
      {b.cashier && <p className="bill-small">Billed by {b.cashier}</p>}
      <p className="bill-foot">{tax.inclusive ? "Prices include GST. " : ""}Thank you for choosing Birch.<br />Visit again!</p>
    </article>
  );
}

function kotOf(b: PosBill): KotOrder {
  return {
    order_no: Number(b.billNo.split("-")[1]) || 0, order_type: b.orderType, placed_at: b.placedAt, guest_name: b.name || null, guest_phone: null, note: b.note?.trim() || null,
    table_hint: b.table || null, bench: null, delivery_address: null, delivery_km: null, payment_status: b.pay === "later" ? "unpaid" : "paid", payment_method: "counter",
    subtotal: b.subtotal, tax: b.tax, delivery_charge: 0, total: b.total, discount: b.discount ?? 0,
    items: b.lines.filter((l) => !l.charge).map((l) => ({ id: l.key, name: l.name, variant_name: l.variantName, qty: l.qty, unit_price: l.unitPrice, addons: l.addons, note: null })),
  } as KotOrder;
}

/** The time a print job was asked for (only ever called from a button press, never while drawing the screen). */
const stamp = () => Date.now();

/** "Table 7" for a numbered table, the name as it is for anything else (12-B, a guest's name). */
const tableName = (t: string) => (/^\d+$/.test(t) ? `Table ${t}` : t);

/** The bill as a short WhatsApp message: lines, the money, and how it was paid. */
function whatsappText(b: PosBill) {
  const L = [`*Birch Restaurant*`, `Bill ${b.billNo} · ${when.format(new Date(b.placedAt))}`, ""];
  for (const l of b.lines) L.push(`${l.qty} x ${l.name}${l.variantName ? ` (${l.variantName})` : ""}  Rs ${inr(lineTotal(l))}`);
  L.push("", `Subtotal Rs ${inr(b.subtotal)}`);
  if ((b.discount ?? 0) > 0) L.push(`Discount -Rs ${inr(b.discount ?? 0)}`);
  if (b.tax > 0) L.push(`GST Rs ${inr(b.tax)}`);
  if (b.roundOff) L.push(`Round off ${b.roundOff > 0 ? "+" : ""}${inr(b.roundOff)}`);
  L.push(`*Total Rs ${inr(b.total)}*`, b.pay === "later" ? "Payment pending" : `Paid (${PAY_LABEL[b.pay].toLowerCase()})`, "", "Thank you for choosing Birch!");
  return L.join("\n");
}

export function Pos({ shop }: { shop: Shop }) {
  const [ready, setReady] = useState(false);
  const [counter, setCounter] = useState("");
  const [menu, setMenu] = useState<PosMenu | null>(null);
  const [menuAt, setMenuAt] = useState(0);
  const [stale, setStale] = useState(false); // the device menu is over a day old
  const [online, setOnline] = useState(true);
  const [authLost, setAuthLost] = useState(false);
  const [queue, setQueue] = useState<store.Queued[]>([]);
  const [recent, setRecent] = useState<PosBill[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [lines, setLines] = useState<PosLine[]>([]);
  const [picking, setPicking] = useState<{ item: Item; variantId: string; addonIds: string[]; mrp: string } | null>(null);
  const [type, setType] = useState<"dine_in" | "takeaway">("dine_in");
  const [table, setTable] = useState("");
  const [name, setName] = useState("");
  const [pay, setPay] = useState<PayMode>("cash");
  const [splitCash, setSplitCash] = useState("");
  const [svcOn, setSvcOn] = useState(false);
  const [packOn, setPackOn] = useState(false);
  const [cashier, setCashier] = useState("");
  const [buyer, setBuyer] = useState<{ open: boolean; name: string; gstin: string; address: string }>({ open: false, name: "", gstin: "", address: "" });
  const [phone, setPhone] = useState("");
  const [pinAsk, setPinAsk] = useState<{ pin: string; error: string; busy: boolean } | null>(null);
  const [cashCounted, setCashCounted] = useState("");
  const [floatCash, setFloatCash] = useState("");
  const [pinOk, setPinOk] = useState(false); // the manager PIN was entered for the discount on this bill
  const [discKind, setDiscKind] = useState<"flat" | "pct">("flat");
  const [discVal, setDiscVal] = useState("");
  const [kitchenNote, setKitchenNote] = useState("");
  const [printing, setPrinting] = useState<Printing | null>(null);
  const [msg, setMsg] = useState("");
  const [toast, setToast] = useState("");
  const [sheet, setSheet] = useState(false); // phones: the bill opens as a full screen over the menu
  const [billsOpen, setBillsOpen] = useState(false);
  const [tabs, setTabs] = useState<Tab[]>([]); // tables left open: dishes ordered so far, kept on this device
  const [tabId, setTabId] = useState<string | null>(null); // the open table now on the bill, if any
  const [view, setView] = useState<"floor" | "order">("floor"); // the floor of tables, or the menu and bill
  const [floorTable, setFloorTable] = useState<string | null>(null); // the table opened from the floor (null: a quick counter bill)
  const [kotWaiting, setKotWaiting] = useState(0); // kitchen tickets not yet sent to the server
  const [settleAsk, setSettleAsk] = useState<{ tab: Tab; pay: PayMode; cash: string; given: string; receipt: boolean; error: string } | null>(null);
  const settleBox = useRef<HTMLDivElement>(null);
  useFocusTrap(settleBox, Boolean(settleAsk), () => setSettleAsk(null));
  const [clockNow, setClockNow] = useState(0); // for "25 min" on the floor; ticks every half minute
  const [voidAsk, setVoidAsk] = useState<{ bill: PosBill; reason: string; pin: string; error: string; busy: boolean } | null>(null);
  const voidBox = useRef<HTMLDivElement>(null);
  useFocusTrap(voidBox, Boolean(voidAsk), () => setVoidAsk(null));
  const [showTotals, setShowTotals] = useState(false); // the up arrow under the bill: subtotal, discount, tax, charges
  const [showCustomer, setShowCustomer] = useState(false); // Customer details: name, mobile, order note, company GST
  const syncing = useRef(false);
  const pickBox = useRef<HTMLDivElement>(null);
  const billsBox = useRef<HTMLDivElement>(null);
  const pinBox = useRef<HTMLDivElement>(null);
  useFocusTrap(pickBox, Boolean(picking), () => setPicking(null));
  useFocusTrap(billsBox, billsOpen, () => setBillsOpen(false));
  const router = useRouter();
  const [exitAsk, setExitAsk] = useState(false); // "Exit POS?": the only way out of the counter to the website
  const exitBox = useRef<HTMLDivElement>(null);
  useFocusTrap(exitBox, exitAsk, () => setExitAsk(false));
  // The browser's (or the phone's) Back button stays inside the POS: the website behind it needs the internet, the POS does not.
  // Back closes an open window, then goes from a table's bill to Table View, and on Table View asks "Exit POS?".
  const onBack = useRef<() => void>(() => {});
  useEffect(() => {
    // Chrome lets Back skip a history step that was added without a tap or key press, so a step is added again at the
    // first tap after loading and after every Back. Extra steps do no harm: Back never leaves the POS.
    let armed = false;
    const arm = () => {
      if (armed) return;
      armed = true;
      history.pushState({ birchPos: true }, "");
    };
    history.pushState({ birchPos: true }, "");
    const pop = () => {
      armed = false;
      history.pushState({ birchPos: true }, ""); // put the step back, so the next Back is caught too
      onBack.current();
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("pointerdown", arm, true);
    window.addEventListener("keydown", arm, true);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("pointerdown", arm, true);
      window.removeEventListener("keydown", arm, true);
    };
  }, []);
  useFocusTrap(pinBox, Boolean(pinAsk), () => setPinAsk(null));

  const refreshLocal = useCallback(() => {
    setQueue(store.getQueue());
    setRecent(store.getRecent());
  }, []);

  const loadMenu = useCallback(async () => {
    const r = await store.refreshMenu();
    if (r.menu) setMenu(r.menu);
    const at = store.getMenuAt();
    setMenuAt(at);
    setStale(at > 0 && Date.now() - at > 24 * 3600_000);
    if (r.offline) setOnline(false);
    if (r.authLost) setAuthLost(true);
  }, []);

  // Start: read what is on the device first (works offline), then ask the server whether the menu changed.
  useEffect(() => {
    const t = setTimeout(() => {
      setCounter(store.getCounter());
      setMenu(store.getMenu());
      try { setCashier(localStorage.getItem("birch.pos.cashier") ?? ""); } catch { /* storage blocked */ }
      const at = store.getMenuAt();
      setMenuAt(at);
      setStale(at > 0 && Date.now() - at > 24 * 3600_000);
      setOnline(navigator.onLine);
      refreshLocal();
      setTabs(getTabs());
      setReady(true);
      void loadMenu();
    }, 0);
    // Keep this page working with no internet: a small service worker caches the page and its scripts.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/pos-sw.js").then(() => navigator.serviceWorker.ready).then((reg) => {
        const urls = performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => p.startsWith("/_next/static/"));
        reg.active?.postMessage({ type: "warm", urls: [...new Set(urls)], page: "/kitchen/pos" });
      }).catch(() => {});
    }
    return () => clearTimeout(t);
  }, [refreshLocal, loadMenu]);

  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    const batch = store.getQueue().filter((b) => !b.error).slice(0, 20);
    if (!batch.length) return;
    syncing.current = true;
    try {
      const results = await withTimeout(syncBills(batch.map((b) => ({ ...b, error: undefined }))), 20000);
      if (results.length === 1 && !results[0].key && results[0].error === "signin") {
        setAuthLost(true); // signed out: the bills stay on the device until someone signs in again
        return;
      }
      const sent = results.filter((r) => r.ok).map((r) => r.key);
      if (sent.length) store.markSent(sent);
      for (const r of results) if (!r.ok && r.key) store.markFailed(r.key, r.error ?? "Could not save");
      setAuthLost(false);
      setOnline(true);
    } catch {
      setOnline(false); // no connection, or too slow: the bills stay safely on the device and are tried again
    } finally {
      syncing.current = false;
      refreshLocal();
    }
  }, [refreshLocal]);

  // Kitchen tickets made here go to the server for a kitchen screen on another device. Until then they stay on this laptop
  // (a kitchen window on this laptop sees them anyway, and the printed slip is in the kitchen).
  const kotSyncing = useRef(false);
  const syncKots = useCallback(async () => {
    const box = getKotOutbox();
    setKotWaiting(box.length);
    if (kotSyncing.current || !navigator.onLine || !box.length) return;
    kotSyncing.current = true;
    try {
      const r = await withTimeout(pushTickets(box.slice(0, 50)), 15000);
      if (r.ok) clearSent(r.keys);
      else if (r.error === "signin") setAuthLost(true);
    } catch {
      /* no connection: tried again later */
    } finally {
      kotSyncing.current = false;
      setKotWaiting(getKotOutbox().length);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => setClockNow(Date.now()), 0);
    const t = setInterval(() => setClockNow(Date.now()), 30000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);

  useEffect(() => {
    const t = setInterval(() => void syncKots(), 20000);
    const first = setTimeout(() => void syncKots(), 2000);
    window.addEventListener("online", syncKots);
    return () => { clearInterval(t); clearTimeout(first); window.removeEventListener("online", syncKots); };
  }, [syncKots]);

  useEffect(() => {
    const up = () => { setOnline(true); void sync(); void loadMenu(); };
    const down = () => setOnline(false);
    const wake = () => { if (!document.hidden) void sync(); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    document.addEventListener("visibilitychange", wake);
    const t = setInterval(() => void sync(), 30000);
    const first = setTimeout(() => void sync(), 1500);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); document.removeEventListener("visibilitychange", wake); clearInterval(t); clearTimeout(first); };
  }, [sync, loadMenu]);

  // One print job per sale: the guest bill and/or the kitchen ticket, as chosen. They are different paper "pages", so the
  // printer cuts between them, and the cashier sees one print window instead of two.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done, { once: true });
    window.print();
  }, [printing]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // When the owner's options arrive, switch the service charge on for dine in and the packing charge on for takeaway (the cashier can untick them).
  const svcPct = menu?.counter?.service_pct ?? 0;
  const packAmt = menu?.counter?.packing ?? 0;
  useEffect(() => {
    const t = setTimeout(() => { setSvcOn(type === "dine_in" && svcPct > 0); setPackOn(type === "takeaway" && packAmt > 0); }, 0);
    return () => clearTimeout(t);
    // only when the options change: choosing dine in or takeaway sets them itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svcPct, packAmt]);

  const tax = useMemo<PosTax>(() => menu?.tax ?? { gst_percent: 0 }, [menu]);
  const cfg = menu?.counter ?? DEFAULT_COUNTER;
  const foodLines = useMemo(() => lines.filter((l) => !l.charge), [lines]);
  const subtotalNow = useMemo(() => priceBill(foodLines, tax).subtotal, [foodLines, tax]);
  const discount = useMemo(() => discountAmount(discKind, Number(discVal), subtotalNow), [discKind, discVal, subtotalNow]);
  // Service and packing charge are lines of their own (taxed like food, kept off the kitchen ticket). The discount applies to the food only.
  const chargeLines = useMemo<PosLine[]>(() => {
    const out: PosLine[] = [];
    const mk = (key: string, name: string, price: number): PosLine => ({ key, itemId: "", name, variantId: null, variantName: null, unitPrice: price, addons: [], qty: 1, custom: true, charge: true });
    const svc = svcOn && cfg.service_pct > 0 && foodLines.length ? round2(((subtotalNow - discount) * cfg.service_pct) / 100) : 0;
    if (svc > 0) out.push(mk("charge|service", `Service charge ${cfg.service_pct}%`, svc));
    if (packOn && cfg.packing > 0 && foodLines.length) out.push(mk("charge|packing", "Packing charge", cfg.packing));
    return out;
  }, [svcOn, packOn, cfg.service_pct, cfg.packing, foodLines.length, subtotalNow, discount]);
  const billLines = useMemo(() => [...foodLines, ...chargeLines], [foodLines, chargeLines]);
  // Card and round off appear once the database can take them (update 0043); round off can be switched off in Admin.
  const canCard = Boolean(menu?.features?.card);
  const rounding = Boolean(menu?.features?.round_off && cfg.round_off);
  // Petpooja's order of payment modes: Cash, then the others, Due (pays later) and Part (two modes).
  const payModes: PayMode[] = canCard ? ["cash", "upi", "card", "later", "split"] : ["cash", "upi", "later", "split"];
  const totals = useMemo(() => priceBill(billLines, tax, discount, rounding), [billLines, tax, discount, rounding]);
  const discPct = subtotalNow > 0 ? (discount / subtotalNow) * 100 : 0;
  const overLimit = discount > 0 && discPct > cfg.discount_limit_pct + 0.001;
  const needPin = overLimit && cfg.has_pin && !pinOk; // above the limit, and a manager PIN exists but has not been entered
  const count = foodLines.reduce((n, l) => n + l.qty, 0);
  const inBill = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) m.set(l.itemId, (m.get(l.itemId) ?? 0) + l.qty);
    return m;
  }, [lines]);
  const shown = useMemo(() => {
    if (!menu) return [];
    const needle = q.trim().toLowerCase();
    return menu.categories
      .filter((c) => cat === "all" || c.id === cat)
      .map((c) => ({ ...c, items: c.items.filter((i) => !needle || i.name.toLowerCase().includes(needle)) }))
      .filter((c) => c.items.length > 0);
  }, [menu, q, cat]);
  const today = useMemo(() => {
    const key = dayKey.format(new Date());
    const day = recent.filter((b) => dayKey.format(new Date(b.placedAt)) === key);
    const list = day.filter((b) => !b.voided);
    const paid = list.filter((b) => b.pay !== "later");
    const cash = paid.reduce((s, b) => s + (b.pay === "cash" ? b.total : b.pay === "split" ? b.cashAmount ?? 0 : 0), 0);
    const upi = paid.reduce((s, b) => s + (b.pay === "upi" ? b.total : b.pay === "split" ? b.upiAmount ?? 0 : 0), 0);
    const card = paid.reduce((s, b) => s + (b.pay === "card" ? b.total : 0), 0);
    const all = list.flatMap((b) => b.lines);
    return {
      voids: day.length - list.length, n: list.length, total: list.reduce((s, b) => s + b.total, 0), cash: round2(cash), upi: round2(upi), card: round2(card),
      later: round2(list.filter((b) => b.pay === "later").reduce((s, b) => s + b.total, 0)),
      discounts: round2(list.reduce((s, b) => s + (b.discount ?? 0), 0)),
      priceChanges: all.filter((l) => !l.charge && !l.custom && l.was !== undefined && l.was !== l.unitPrice).length,
      newItems: all.filter((l) => l.custom && !l.charge).length,
    };
  }, [recent]);

  function add(item: Item, variantId: string | null, addonIds: string[], mrp = 0) {
    const v = item.variants.find((x) => x.id === variantId) ?? null;
    const addons = item.addons.filter((a) => addonIds.includes(a.id));
    const key = [item.id, v?.id ?? "", mrp || "", ...addons.map((a) => a.id).sort()].join("|");
    setLines((ls) =>
      ls.some((l) => l.key === key)
        ? ls.map((l) => (l.key === key ? { ...l, qty: Math.min(99, l.qty + 1) } : l))
        : [...ls, { key, itemId: item.id, name: item.name, variantId: v?.id ?? null, variantName: v?.name ?? null, unitPrice: mrp > 0 ? mrp : v?.price ?? item.price, addons, qty: 1 }],
    );
    setPicking(null);
    setMsg("");
  }
  // An MRP dish (Diet Coke) has no menu price: the cashier must type the MRP before it can go on the bill.
  // price 0 also counts, so a menu saved on this device before the MRP flag existed cannot print a Rs 0 drink.
  const isMrp = (i: Item) => Boolean(i.mrp) || i.price === 0;
  const tap = (item: Item) => {
    if (item.out) return;
    if (item.variants.length || item.addons.length || isMrp(item)) setPicking({ item, variantId: item.variants[0]?.id ?? "", addonIds: [], mrp: "" });
    else add(item, null, []);
  };
  const bump = (key: string, d: number) => setLines((ls) => ls.flatMap((l) => (l.key !== key ? [l] : l.qty + d < 1 ? [] : [{ ...l, qty: Math.min(99, l.qty + d) }])));

  /** Part payment: the cash part, never below 0 or above the total; the rest is UPI. */
  const cashPart = pay === "split" ? Math.min(Math.max(Number(splitCash) || 0, 0), totals.total) : pay === "cash" ? totals.total : 0;
  const upiPart = pay === "split" ? round2(totals.total - cashPart) : pay === "upi" ? totals.total : 0;

  async function checkPin() {
    if (!pinAsk) return;
    if (!navigator.onLine) return setPinAsk({ ...pinAsk, error: "No internet. A discount above the limit needs the manager PIN, which is checked online." });
    setPinAsk({ ...pinAsk, busy: true, error: "" });
    try {
      const r = await withTimeout(verifyManagerPin(pinAsk.pin), 12000);
      if (r.ok) { setPinOk(true); setPinAsk(null); setMsg(""); } else setPinAsk({ ...pinAsk, busy: false, error: r.error ?? "Wrong PIN." });
    } catch {
      setPinAsk({ ...pinAsk, busy: false, error: "Could not reach the server. Try again." });
    }
  }

  /** Saves the sale, then prints what was chosen (guest bill, kitchen ticket, both) or sends the bill on WhatsApp. */
  /** The checks every bill needs before it is printed. Returns false (and says why) when something is missing. */
  function billReady(): boolean {
    if (!billLines.length || !counter) return false;
    if (billLines.some((l) => !(l.unitPrice > 0))) { setMsg("A drink on this bill has no price. Remove it and add it again with its MRP."); return false; }
    if (needPin) { setPinAsk({ pin: "", error: "", busy: false }); return false; }
    if (buyer.open && (buyer.gstin.trim() || buyer.name.trim())) {
      const gErr = gstinError(buyer.gstin);
      if (gErr) { setMsg(gErr); return false; }
      if (buyer.name.trim().length < 2) { setMsg("Enter the company name for the GST invoice."); return false; }
    }
    return true;
  }

  /** What the cashier changed from the menu, kept on the order so the owner can see it later. */
  function editsNote() {
    return billLines
      .flatMap((l) => (l.charge ? [] : l.custom ? [`new item ${l.name} Rs ${inr(l.unitPrice)} x${l.qty}`] : l.was !== undefined && l.was !== l.unitPrice ? [`${l.name}${l.variantName ? ` (${l.variantName})` : ""} Rs ${inr(l.was)} to Rs ${inr(l.unitPrice)}`] : []))
      .concat(discount > 0 ? [`discount Rs ${inr(discount)}${overLimit ? (cfg.has_pin ? " (above the limit, manager PIN entered)" : " (above the limit)") : ""}`] : [])
      .join("; ");
  }

  /** A kitchen ticket for the dishes not sent yet on this table: kept on the device, queued for the server, and printed. */
  function makeTicket(fresh: PosLine[], round: number): KotTicket {
    const t: KotTicket = { key: crypto.randomUUID(), kotNo: takeKotNo(counter), counter, table: table.trim(), guest: name.trim(), note: kitchenNote.trim(), round, at: new Date().toISOString(), lines: kotLines(fresh) };
    addTicket(t);
    setKotWaiting(getKotOutbox().length);
    return t;
  }

  /**
   * Saves the sale, then prints what was chosen (guest bill, kitchen ticket, both) or sends the bill on WhatsApp.
   * `reuse` settles a table whose bill was already printed: the bill keeps its number and time. `tableKot` sends the dishes not
   * yet in the kitchen as a small table ticket (instead of the full kitchen bill).
   */
  function makeBill(print: PrintChoice, opts: { reuse?: TabBill; tableKot?: boolean; quiet?: boolean } = {}) {
    if (!billReady()) return;
    if (pay === "later" && !name.trim() && !table.trim()) { setMsg("For pay later, add the guest's name or the table or room number, so the bill can be found when it is paid."); return; }
    if (pay === "split" && !(cashPart > 0 && upiPart > 0)) { setMsg("For Part, type the cash amount: more than 0 and less than the total. The rest is UPI."); return; }
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (print === "whatsapp" && digits.length !== 10) { setShowCustomer(true); setMsg("Type the guest's 10-digit mobile number in Customer details first."); return; }
    const edits = editsNote();
    const id = opts.reuse ?? { no: billNo(counter, store.nextSeq(counter)), key: crypto.randomUUID(), at: new Date().toISOString() };
    const bill: PosBill = {
      key: id.key, billNo: id.no, placedAt: id.at, orderType: type, table: type === "dine_in" ? table.trim() : "",
      name: name.trim(), pay, lines: billLines, ...totals, note: kitchenNote.trim(), edits,
      ...(pay === "split" ? { cashAmount: cashPart, upiAmount: upiPart } : {}), ...(cashier ? { cashier } : {}),
      ...(buyer.open && buyer.name.trim() ? { buyer: { name: buyer.name.trim(), gstin: buyer.gstin.trim().toUpperCase(), address: buyer.address.trim() } } : {}),
    };
    // The bill is saved on the device first. If that fails (storage full), nothing is printed, so no bill exists only on paper.
    if (!store.enqueue(bill)) { setMsg("This device is out of storage, so the bill was not made. Free some space and try again."); return; }
    store.remember(bill);
    const fresh = unsentLines(foodLines);
    const partial = foodLines.some((l) => (l.sent ?? 0) > 0); // some dishes already went to the kitchen from an open table
    const sendKot = !opts.tableKot && print !== "guest" && print !== "whatsapp" && print !== "none" && (!partial || fresh.length > 0);
    // A table settled with dishes never sent to the kitchen: they go now, on a table ticket, so nothing is billed but not cooked.
    const ticket = opts.tableKot && fresh.length ? makeTicket(fresh, (tabs.find((x) => x.id === tabId)?.kots ?? 0) + 1) : null;
    if (tabId) persistTabs(tabs.filter((x) => x.id !== tabId));
    setMsg("");
    const printsSomething = print !== "whatsapp" && (print !== "none" || (ticket && !opts.quiet));
    setToast(`${opts.reuse ? `Table ${bill.table || bill.name} settled · ` : ""}Bill ${bill.billNo} saved · Rs ${inr(bill.total)}${print === "whatsapp" ? " · opening WhatsApp…" : printsSomething ? " · printing…" : ""}`);
    clearOrder();
    setSvcOn(type === "dine_in" && cfg.service_pct > 0); setPackOn(type === "takeaway" && cfg.packing > 0);
    refreshLocal();
    if (print === "whatsapp") window.open(waHref(`91${digits}`, whatsappText(bill)), "_blank", "noopener");
    else if (printsSomething) setPrinting({ bill, kotBill: partial ? { ...bill, lines: fresh } : undefined, guest: print === "both" || print === "guest", kot: sendKot, copy: false, at: stamp(), small: ticket && !opts.quiet ? [ticket] : undefined });
    setFloorTable(null);
    setView("floor");
    void sync();
  }

  function persistTabs(next: Tab[]) {
    setTabs(next);
    saveTabs(next);
  }
  function clearOrder() {
    setLines([]); setTable(""); setName(""); setSheet(false); setDiscKind("flat"); setDiscVal(""); setKitchenNote(""); setSplitCash(""); setPhone(""); setPinOk(false); setPay("cash"); setBuyer({ open: false, name: "", gstin: "", address: "" });
    setTabId(null); setShowTotals(false); setShowCustomer(false);
  }
  /** Keeps the order open on its table. With print, the dishes not sent before go to the kitchen on their own ticket. */
  /** The table's order as kept on the device: dishes, note, discount, charges and company details, plus what it had before. */
  function tableSnapshot(extra: Partial<Tab> = {}): Tab {
    const had = tabs.find((x) => x.id === tabId);
    return {
      ...had, id: tabId ?? crypto.randomUUID(), table: type === "takeaway" ? "" : table.trim(), name: name.trim(), pickup: type === "takeaway" || undefined, note: kitchenNote.trim(), lines: foodLines, at: had?.at ?? new Date().toISOString(),
      disc: discVal ? { kind: discKind, value: discVal } : undefined, svc: svcOn,
      buyer: buyer.open && buyer.name.trim() ? { name: buyer.name.trim(), gstin: buyer.gstin.trim().toUpperCase(), address: buyer.address.trim() } : undefined,
      ...extra,
    };
  }

  /**
   * Keeps the order open on its table. With send, the dishes not sent before go to the kitchen as a ticket (kitchen screen),
   * and with slip (the default) the ticket is printed too: Petpooja's "KOT & Print" and "KOT".
   */
  function holdTable(print: boolean, slip = true) {
    if (!foodLines.length) {
      // An emptied table that had an order is free again. One whose bill was printed asks first, and keeps the bill in today's list.
      const had = tabs.find((x) => x.id === tabId);
      if (had && !print) {
        if (had.bill) dropTab(had);
        else persistTabs(tabs.filter((x) => x.id !== tabId));
      }
      clearOrder();
      if (floorTable) { setFloorTable(null); setView("floor"); }
      return;
    }
    if (type === "takeaway" ? !name.trim() : !table.trim() && !name.trim()) { setShowCustomer(true); setMsg(type === "takeaway" ? "For a Pick Up order kept open, type the guest's name in Customer details, so the order can be found on Table View." : "Add the table number (or the guest's name) so the order can be found again."); return; }
    const fresh = unsentLines(foodLines);
    if (print && !fresh.length) { setMsg("Nothing new to send: every dish was already sent to the kitchen."); return; }
    const had = tabs.find((x) => x.id === tabId);
    const round = (had?.kots ?? 0) + 1;
    const ticket = print ? makeTicket(fresh, round) : null;
    // The note went with this ticket; the next ticket starts without it.
    const saved = tableSnapshot(print ? { lines: markAllSent(foodLines), kots: round, note: "" } : {});
    persistTabs([saved, ...tabs.filter((x) => x.id !== saved.id)]);
    clearOrder();
    setMsg("");
    const label = saved.table ? (/^\d+$/.test(saved.table) ? `Table ${saved.table}` : saved.table) : `Pick Up ${saved.name}`;
    setToast(ticket ? `KOT ${ticket.kotNo} for ${label}${slip ? " · printing…" : " · sent to the kitchen screen"}` : `${label} on hold`);
    if (ticket && slip) setPrinting({ guest: false, kot: false, copy: false, at: stamp(), small: [ticket] });
    setFloorTable(null);
    setView("floor");
  }

  /**
   * Petpooja's Save, Save & Print and Save & eBill on a table: the bill is made (number fixed) and the table turns green until
   * it is settled. Dishes not yet in the kitchen go on a KOT first. Save prints nothing; Save & eBill sends the bill on WhatsApp.
   */
  function saveTable(how: "save" | "print" | "ebill") {
    if (!foodLines.length || !billReady()) return;
    if (!table.trim() && !name.trim()) { setMsg("Add the table number (or the guest's name) so the bill can be found when it is paid."); return; }
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (how === "ebill" && digits.length !== 10) { setShowCustomer(true); setMsg("Type the guest's 10-digit mobile number in Customer details first."); return; }
    const had = tabs.find((x) => x.id === tabId);
    const fresh = unsentLines(foodLines);
    const round = (had?.kots ?? 0) + 1;
    const ticket = fresh.length ? makeTicket(fresh, round) : null;
    const base = had?.bill ?? { no: billNo(counter, store.nextSeq(counter)), key: crypto.randomUUID(), at: new Date().toISOString(), prints: 0 };
    const bill: PosBill = {
      key: base.key, billNo: base.no, placedAt: base.at, orderType: "dine_in", table: table.trim(), name: name.trim(), pay: "later", lines: billLines, ...totals,
      note: "", edits: editsNote(), ...(cashier ? { cashier } : {}),
      ...(buyer.open && buyer.name.trim() ? { buyer: { name: buyer.name.trim(), gstin: buyer.gstin.trim().toUpperCase(), address: buyer.address.trim() } } : {}),
    };
    // The bill is kept with the table, so Settle & Save takes exactly what the guest was given.
    const id: TabBill = { no: base.no, key: base.key, at: base.at, total: totals.total, prints: base.prints + (how === "print" ? 1 : 0), sig: linesSig(foodLines), doc: bill };
    const saved = tableSnapshot({ lines: ticket ? markAllSent(foodLines) : foodLines, bill: id, ...(ticket ? { kots: round, note: "" } : {}) });
    persistTabs([saved, ...tabs.filter((x) => x.id !== saved.id)]);
    clearOrder();
    setMsg("");
    const where = saved.table ? `table ${saved.table}` : saved.name;
    setToast(`Bill ${id.no} for ${where} · Rs ${inr(id.total)}${how === "print" ? " · printing…" : how === "ebill" ? " · opening WhatsApp…" : " · saved"}`);
    if (how === "print") setPrinting({ bill, guest: true, kot: false, copy: Boolean(had?.bill && had.bill.sig === id.sig && had.bill.total === id.total), due: true, at: stamp(), small: ticket ? [ticket] : undefined });
    if (how === "ebill") window.open(waHref(`91${digits}`, whatsappText(bill)), "_blank", "noopener");
    setFloorTable(null);
    setView("floor");
  }

  /** Settle & Save on a table whose bill was made: opens Petpooja's settlement screen (mode, total, customer paid, change). */
  function openSettle() {
    const t = tabs.find((x) => x.id === tabId);
    if (!t?.bill?.doc) { setMsg("Make the bill first: Save & Print (or Save)."); return; }
    if (t.bill.sig !== linesSig(foodLines) || t.bill.total !== totals.total) { setMsg("Dishes changed after the bill was made. Press Save & Print again, then Settle & Save."); return; }
    setSettleAsk({ tab: t, pay, cash: "", given: "", receipt: false, error: "" });
  }

  /** Settle & Save: the bill exactly as it was made, paid by the chosen mode. The table is blank again. */
  function settleFromFloor() {
    if (!settleAsk?.tab.bill?.doc) return;
    const { tab: t, pay: mode, cash, receipt } = settleAsk;
    const doc = t.bill!.doc!;
    const cashAmt = mode === "split" ? Math.min(Math.max(Number(cash) || 0, 0), doc.total) : 0;
    if (mode === "split" && !(cashAmt > 0 && cashAmt < doc.total)) return setSettleAsk({ ...settleAsk, error: "For Part, type the cash amount: more than 0 and less than the total. The rest is UPI." });
    const bill: PosBill = { ...doc, pay: mode, ...(mode === "split" ? { cashAmount: cashAmt, upiAmount: round2(doc.total - cashAmt) } : {}) };
    if (!store.enqueue(bill)) return setSettleAsk({ ...settleAsk, error: "This device is out of storage, so the bill was not saved. Free some space and try again." });
    store.remember(bill);
    persistTabs(tabs.filter((x) => x.id !== t.id));
    refreshLocal();
    setSettleAsk(null);
    if (tabId === t.id) { clearOrder(); setFloorTable(null); setView("floor"); }
    setToast(`${tableName(t.table || t.name)} settled · Bill ${bill.billNo} · Rs ${inr(bill.total)} · ${PAY_BUTTON[mode]}`);
    if (receipt) setPrinting({ bill, guest: true, kot: false, copy: true, at: stamp() });
    void sync();
  }

  /** Opens a table (or a Pick Up order kept open) from Table View: the billing screen of that table, whatever its colour. */
  function openTable(label: string, t?: Tab) {
    if (lines.length && !floorTable) { setMsg("A Pick Up order is on the billing screen. Tap Pick Up to finish it (Save & Print, KOT or Hold) first."); return; }
    clearOrder();
    const pickup = Boolean(t?.pickup);
    if (t) {
      setLines(t.lines); setTable(t.table); setName(t.name); setKitchenNote(t.note); setTabId(t.id);
      setDiscKind(t.disc?.kind ?? "flat"); setDiscVal(t.disc?.value ?? "");
      setSvcOn(pickup ? false : t.svc ?? cfg.service_pct > 0); setPackOn(pickup && cfg.packing > 0);
      if (t.buyer) setBuyer({ open: true, ...t.buyer });
    } else {
      setTable(label);
      setSvcOn(cfg.service_pct > 0); setPackOn(false);
    }
    setType(pickup ? "takeaway" : "dine_in");
    setPay("cash");
    setMsg("");
    setFloorTable(t?.table || t?.name || label);
    setView("order");
  }

  /** Pick Up at the top of Table View: a new counter order on the same billing screen (or back to the one already started). */
  function startPickUp() {
    if (!floorTable && lines.length) { setView("order"); return; }
    if (floorTable) holdTable(false); // the table on screen keeps its order
    clearOrder();
    setType("takeaway");
    setSvcOn(false); setPackOn(cfg.packing > 0);
    setPay("cash");
    setMsg("");
    setFloorTable(null);
    setView("order");
  }

  /** Back to Table View. A table keeps its dishes (they go to the kitchen only when KOT is pressed). */
  function backToFloor() {
    if (floorTable) holdTable(false);
    else setView("floor");
  }
  function dropTab(t: Tab) {
    if (!window.confirm(`Throw away the open order for ${t.table ? `table ${t.table}` : t.name || "this guest"}? Dishes already sent to the kitchen will not be billed.${t.bill ? ` Bill ${t.bill.no} was printed: it is kept in today's list as cancelled.` : ""}`)) return;
    // A printed bill number is never lost: it stays in today's list, marked cancelled, so a gap in the numbers is explained.
    if (t.bill) store.remember({ key: t.bill.key, billNo: t.bill.no, placedAt: t.bill.at, orderType: "dine_in", table: t.table, name: t.name, pay: "later", lines: t.lines, ...priceBill(t.lines, tax), voided: "Table cleared after the bill was printed" });
    persistTabs(tabs.filter((x) => x.id !== t.id));
    refreshLocal();
  }
  /** Cancels a bill that was already made. Needs internet (the PIN is checked online), a reason, and the manager PIN when one is set. */
  async function doVoid() {
    if (!voidAsk) return;
    const a = voidAsk;
    if (a.reason.trim().length < 3) return setVoidAsk({ ...a, error: "Type the reason (at least 3 letters)." });
    if (!navigator.onLine) return setVoidAsk({ ...a, error: "No internet. Cancelling a bill is checked online." });
    setVoidAsk({ ...a, busy: true, error: "" });
    try {
      const r = await withTimeout(voidBill({ key: a.bill.key, reason: a.reason.trim(), pin: a.pin }), 12000);
      if (!r.ok) return setVoidAsk({ ...a, busy: false, error: r.error ?? "Could not cancel." });
      store.markVoided(a.bill.key, a.reason.trim());
      refreshLocal();
      setVoidAsk(null);
      setToast(`Bill ${a.bill.billNo} cancelled`);
    } catch {
      setVoidAsk({ ...a, busy: false, error: "Could not reach the server. Try again." });
    }
  }

  function pickCounter(c: string) {
    store.setCounter(c);
    setCounter(c);
  }

  const curTab = tabs.find((x) => x.id === tabId);
  const unsentCount = unsentLines(foodLines).reduce((n, l) => n + l.qty, 0);
  const floor = floorTables(Math.max(cfg.tables ?? 30, ...(cfg.sections ?? []).map((x) => x.to)), tabs);
  // Floor areas (AC, Garden...) set in Admin, as on Petpooja; tables in no area are listed last under "Other".
  // Pick Up orders kept open (KOT or Hold) show in their own row at the end, as on Petpooja's table view.
  const floorGroups = (() => {
    const secs = cfg.sections ?? [];
    const pick = floor.filter((f) => f.tab?.pickup);
    const dine = floor.filter((f) => !f.tab?.pickup);
    const inSec = (f: (typeof floor)[number], x: { from: number; to: number }) => /^\d+$/.test(f.label) && Number(f.label) >= x.from && Number(f.label) <= x.to;
    const groups = secs.length ? secs.map((x) => ({ name: x.name, tables: dine.filter((f) => inSec(f, x)) })) : [{ name: "", tables: dine }];
    const rest = secs.length ? dine.filter((f) => !secs.some((x) => inSec(f, x))) : [];
    return [...groups, ...(rest.length ? [{ name: "Other", tables: rest }] : []), ...(pick.length ? [{ name: "Pick Up", tables: pick }] : [])];
  })();

  /** Leaves the POS for the kitchen page of the website, on purpose. A table on screen keeps its order first. */
  function exitPos() {
    if (floorTable) holdTable(false);
    setExitAsk(false);
    router.push("/kitchen");
  }
  // Read by the Back button catcher above. Updated after every render, so it always sees what is on screen now.
  useEffect(() => {
    onBack.current = () => {
      if (!ready || !validCounter(counter)) return setExitAsk(true);
      if (printing) return;
      if (settleAsk) return setSettleAsk(null);
      if (voidAsk) return setVoidAsk(null);
      if (pinAsk) return setPinAsk(null);
      if (picking) return setPicking(null);
      if (billsOpen) return setBillsOpen(false);
      if (exitAsk) return setExitAsk(false);
      if (sheet) return setSheet(false);
      if (view === "order") return backToFloor();
      setExitAsk(true);
    };
  });

  const exitDialog = exitAsk && (
    <div ref={exitBox} role="dialog" aria-modal="true" aria-label="Exit POS" className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-sm rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
        <h3 className="display text-2xl">Exit POS?</h3>
        <p className="mt-1 text-sm text-muted">Tables and bills stay saved on this laptop. The website needs the internet{online ? "" : ", and you are offline now, so it will not open until the internet is back"}.</p>
        {!floorTable && lines.length > 0 && <p className="mt-2 rounded-xl bg-nonveg/10 px-3 py-2 text-sm font-semibold text-nonveg">The Pick Up order on screen is not saved. Save it or Hold it first, or it is lost.</p>}
        <div className="mt-4 flex gap-2">
          <button autoFocus className={`${btn} min-h-12 flex-1 bg-brand text-brand-foreground`} onClick={() => setExitAsk(false)}>Stay in POS</button>
          <button className={`${btn} min-h-12 flex-1 border border-nonveg text-nonveg`} onClick={exitPos}>Exit POS</button>
        </div>
      </div>
    </div>
  );

  if (!ready) return <p className="p-6 text-muted">Loading…</p>;

  if (!validCounter(counter))
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="display text-3xl">Name this counter</h1>
        <p className="mt-2 text-muted">Pick one letter for this device. Its bills are numbered A-000001, A-000002 and so on. Every counter or device needs its own letter, or two bills could share a number.</p>
        <div className="mt-5 grid grid-cols-4 gap-3">
          {"ABCDEFGH".split("").map((c) => (
            <button key={c} className={`${btn} min-h-16 border border-border bg-surface text-2xl`} onClick={() => pickCounter(c)}>{c}</button>
          ))}
        </div>
        <button onClick={() => setExitAsk(true)} className={`${btn} mt-6 border border-border`}>Exit POS</button>
        {exitDialog}
      </div>
    );

  const failed = queue.filter((b) => b.error);
  const waiting = queue.length - failed.length;

  // The billing screen of a table (or a Pick Up order), laid out like Petpooja's: the order on top, the up arrow for the totals,
  // the payment mode, then Save, Save & Print, Save & eBill and KOT, KOT & Print, Hold.
  const pickUp = type === "takeaway";
  const onTable = Boolean(floorTable) && !pickUp; // a dine-in table: its bill is made first and settled later
  const billMade = Boolean(onTable && curTab?.bill && curTab.bill.sig === linesSig(foodLines) && curTab.bill.total === totals.total);
  const save = (how: "save" | "print" | "ebill") => {
    if (onTable) return saveTable(how);
    // Pick Up pays at the counter: the bill is saved as paid now, and new dishes go to the kitchen on a KOT.
    if (how === "print") makeBill("guest", { tableKot: true });
    else if (how === "ebill") makeBill("whatsapp", { tableKot: true });
    else makeBill("none", { tableKot: true, quiet: true });
  };
  const billPanel = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="display truncate text-2xl">{pickUp ? `Pick Up${floorTable ? ` · ${floorTable}` : ""}` : tableName(floorTable ?? table)}</h2>
          <p className="text-xs text-muted">
            {pickUp ? "Takeaway, paid at the counter" : "Dine In"}
            {curTab?.kots ? ` · ${curTab.kots} KOT${curTab.kots > 1 ? "s" : ""}` : ""}
            {unsentCount > 0 && (curTab?.kots ?? 0) > 0 ? ` · ${unsentCount} new not sent` : ""}
            {curTab?.bill ? ` · Bill ${curTab.bill.no}${billMade ? "" : " (changed, save again)"}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button onClick={backToFloor} className={`${btn} border border-border`}>Table View</button>
          <button onClick={() => setSheet(false)} className={`${btn} border border-border lg:hidden`}>Menu</button>
        </div>
      </div>

      <div className="border-b border-border px-4 py-2">
        <button onClick={() => setShowCustomer((v) => !v)} aria-expanded={showCustomer} className="flex min-h-11 w-full items-center justify-between text-left text-sm font-semibold">
          <span>Customer details{name.trim() || phone.trim() ? `: ${[name.trim(), phone.trim()].filter(Boolean).join(" · ")}` : ""}{buyer.open && buyer.name.trim() ? " · GST bill" : ""}</span>
          <span aria-hidden="true">{showCustomer ? "▴" : "▾"}</span>
        </button>
        {showCustomer && (
          <div className="grid gap-2 pb-2">
            <div className="grid grid-cols-2 gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={pickUp ? "Name" : "Name (optional)"} maxLength={60} className="min-h-11 rounded-xl border border-border bg-background px-3 text-base" aria-label="Guest name" />
              <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9+ ]/g, ""))} inputMode="tel" maxLength={16} placeholder="Mobile (for eBill)" aria-label="Guest mobile number" className="min-h-11 rounded-xl border border-border bg-background px-3 text-base" />
            </div>
            <textarea value={kitchenNote} onChange={(e) => setKitchenNote(e.target.value)} maxLength={200} rows={2} placeholder="Order comment for the kitchen, e.g. less spicy" aria-label="Order comment" className="rounded-xl border border-border bg-background px-3 py-2 text-base" />
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={buyer.open} onChange={(e) => setBuyer({ ...buyer, open: e.target.checked })} className="h-5 w-5" />
              GST bill for a company
            </label>
            {buyer.open && (
              <>
                <input value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} maxLength={100} placeholder="Company name" aria-label="Company name" className="min-h-11 rounded-xl border border-border bg-background px-3 text-base" />
                <input value={buyer.gstin} onChange={(e) => setBuyer({ ...buyer, gstin: e.target.value.toUpperCase() })} maxLength={15} placeholder="GSTIN" aria-label="Company GSTIN" className="min-h-11 rounded-xl border border-border bg-background px-3 font-mono text-base uppercase" />
                {buyer.gstin.length === 15 && <span className={`text-xs ${gstinError(buyer.gstin) ? "text-nonveg" : "text-veg"}`}>{gstinError(buyer.gstin) ?? "GSTIN looks right."}</span>}
                <input value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} maxLength={200} placeholder="Company address (optional)" aria-label="Company address" className="min-h-11 rounded-xl border border-border bg-background px-3 text-base" />
              </>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {!lines.length && <p className="py-10 text-center text-muted">Tap a dish on the left to add it.</p>}
        <ul className="divide-y divide-border">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 py-2.5">
              <span className="min-w-0 flex-1 text-sm leading-snug">
                <span className="font-semibold">{l.name}</span>{l.variantName ? ` (${l.variantName})` : ""}
                {l.addons.map((a) => <span key={a.id} className="block text-xs text-muted">+ {a.name}</span>)}
                <span className="block text-xs tabular-nums text-muted">{inr(l.unitPrice + l.addons.reduce((s, a) => s + a.price, 0))} each</span>
                {(l.sent ?? 0) > 0 && <span className="block text-xs font-semibold text-veg">{(l.sent ?? 0) >= l.qty ? "KOT sent" : `${l.sent} in KOT`}</span>}
              </span>
              <button className="h-11 w-11 rounded-full border border-border bg-background text-lg transition active:scale-90" onClick={() => bump(l.key, -1)} aria-label={l.qty === 1 ? `Remove ${l.name}` : `Fewer ${l.name}`}>{l.qty === 1 ? "×" : "−"}</button>
              <b className="w-7 text-center text-base tabular-nums">{l.qty}</b>
              <button className="h-11 w-11 rounded-full border border-border bg-background text-lg transition active:scale-90" onClick={() => bump(l.key, 1)} aria-label={`More ${l.name}`}>+</button>
              <span className="w-[4.5rem] text-right font-semibold tabular-nums">{inr(lineTotal(l))}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="max-h-[70dvh] overflow-y-auto border-t border-border bg-surface px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button onClick={() => setShowTotals((v) => !v)} aria-expanded={showTotals} disabled={!lines.length} className="flex min-h-12 w-full items-center justify-between text-left disabled:opacity-60">
          <span className="text-sm font-semibold"><span aria-hidden="true">{showTotals ? "▾" : "▴"} </span>Total</span>
          <span className="text-2xl font-bold tabular-nums">₹{inr(totals.total)}</span>
        </button>
        {showTotals && lines.length > 0 && (
          <div className="mb-2 grid gap-2 rounded-xl bg-background p-3">
            <dl className="space-y-0.5 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{inr(totals.subtotal)}</dd></div>
              {chargeLines.map((c) => <div key={c.key} className="flex justify-between"><dt className="text-muted">{c.name}</dt><dd className="tabular-nums">{inr(c.unitPrice)}</dd></div>)}
              {totals.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="tabular-nums">-{inr(totals.discount)}</dd></div>}
              {totals.tax > 0 && <div className="flex justify-between"><dt className="text-muted">GST {tax.gst_percent}%{tax.inclusive ? " (included)" : ""}</dt><dd className="tabular-nums">{inr(totals.tax)}</dd></div>}
              {totals.roundOff !== 0 && <div className="flex justify-between"><dt className="text-muted">Round off</dt><dd className="tabular-nums">{totals.roundOff > 0 ? "+" : ""}{inr(totals.roundOff)}</dd></div>}
            </dl>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Discount</span>
              <button className={`${seg(discKind === "flat")} px-3`} onClick={() => setDiscKind("flat")} aria-pressed={discKind === "flat"}>Rs</button>
              <button className={`${seg(discKind === "pct")} px-3`} onClick={() => setDiscKind("pct")} aria-pressed={discKind === "pct"}>%</button>
              <input value={discVal} onChange={(e) => { setDiscVal(e.target.value.replace(/[^0-9.]/g, "")); setPinOk(false); }} inputMode="decimal" placeholder="0" aria-label="Discount" className="min-h-11 w-24 rounded-xl border border-border bg-surface px-3 text-base tabular-nums" />
            </div>
            {overLimit && (
              <p className={`rounded-xl px-3 py-2 text-xs font-semibold ${needPin ? "bg-nonveg/10 text-nonveg" : "bg-gold/20"}`}>
                {needPin ? `More than ${cfg.discount_limit_pct}% off needs the manager PIN. You will be asked when you save the bill.` : cfg.has_pin ? "Manager PIN accepted for this discount." : `This is more than the ${cfg.discount_limit_pct}% limit (no manager PIN is set, so it is only noted on the order).`}
              </p>
            )}
            {(cfg.service_pct > 0 || cfg.packing > 0) && (
              <div className="flex flex-wrap gap-x-4">
                {cfg.service_pct > 0 && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={svcOn} onChange={(e) => setSvcOn(e.target.checked)} />Service charge {cfg.service_pct}%</label>}
                {cfg.packing > 0 && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={packOn} onChange={(e) => setPackOn(e.target.checked)} />Packing Rs {inr(cfg.packing)}</label>}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Payment mode">
          {payModes.map((m) => <button key={m} role="radio" aria-checked={pay === m} className={`${seg(pay === m)} flex-1 px-2`} onClick={() => setPay(m)}>{PAY_BUTTON[m]}</button>)}
        </div>
        {pay === "split" && pickUp && (
          <div className="mt-2 grid grid-cols-2 items-center gap-2">
            <input value={splitCash} onChange={(e) => setSplitCash(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Cash amount" aria-label="Cash amount" className="min-h-11 rounded-xl border border-border bg-background px-3 text-base tabular-nums" />
            <p className="text-sm tabular-nums">UPI: <b>Rs {inr(upiPart)}</b></p>
          </div>
        )}
        {pay === "later" && pickUp && <p className="mt-2 rounded-xl bg-gold/20 px-3 py-2 text-xs">Due: saved as not paid. Type the guest&apos;s name in Customer details.</p>}
        {msg && <p role="alert" className="mt-2 text-sm font-semibold text-nonveg">{msg}</p>}

        {onTable && billMade && (
          <button onClick={openSettle} className={`${btn} mt-3 min-h-14 w-full bg-green-700 text-base text-white`}>Settle &amp; Save · ₹{inr(totals.total)}</button>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button disabled={!lines.length} onClick={() => save("save")} className={`${btn} min-h-12 border-2 border-brand px-2 text-brand`}>Save</button>
          <button disabled={!lines.length} onClick={() => save("print")} className={`${btn} min-h-12 bg-brand px-2 text-brand-foreground`}>Save &amp; Print</button>
          <button disabled={!lines.length} onClick={() => save("ebill")} className={`${btn} min-h-12 border-2 border-brand px-2 text-brand`}>Save &amp; eBill</button>
          <button disabled={!unsentCount} onClick={() => holdTable(true, false)} className={`${btn} min-h-12 border-2 border-espresso px-2`}>KOT</button>
          <button disabled={!unsentCount} onClick={() => holdTable(true)} className={`${btn} min-h-12 bg-espresso px-2 text-[#fbf6ef]`}>KOT &amp; Print</button>
          <button disabled={!lines.length && !curTab} onClick={() => holdTable(false)} className={`${btn} min-h-12 border border-border px-2`}>Hold</button>
        </div>
      </div>
    </>
  );

  return (
    <>
      <PaperApply />
      <div className="flex h-dvh flex-col bg-background print:hidden">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface px-3 py-2">
          <button onClick={() => setExitAsk(true)} className="min-h-11 rounded-full border border-border px-3 text-xs font-semibold">Exit POS</button>
          <b className="rounded-lg bg-brand px-2.5 py-1 text-sm text-brand-foreground">Counter {counter}</b>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${online ? "bg-veg/15 text-veg" : "bg-nonveg/15 text-nonveg"}`} role="status">{online ? "Online" : "Offline · bills are saved here"}</span>
          {waiting > 0 && <button onClick={() => void sync()} className="min-h-11 rounded-full border border-border px-3 text-xs font-semibold">{waiting} waiting to send · Send now</button>}
          {kotWaiting > 0 && online && <span className="rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold">{kotWaiting} KOT waiting to reach the kitchen screen</span>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button onClick={() => (view === "order" ? backToFloor() : setView("floor"))} aria-pressed={view === "floor"} className={`min-h-11 rounded-full border px-3 text-xs font-semibold ${view === "floor" ? "border-brand bg-brand text-brand-foreground" : "border-border"}`}>Table View</button>
            <button onClick={startPickUp} aria-pressed={view === "order" && type === "takeaway" && !floorTable} className={`min-h-11 rounded-full border px-3 text-xs font-semibold ${view === "order" && type === "takeaway" && !floorTable ? "border-brand bg-brand text-brand-foreground" : "border-border"}`}>Pick Up{!floorTable && lines.length && view === "floor" ? " (open)" : ""}</button>
            <a href="/kitchen/kots" target="birch-kitchen" className="inline-flex min-h-11 items-center rounded-full border border-border px-3 text-xs font-semibold">Kitchen tickets</a>
            <button onClick={() => setBillsOpen(true)} className="min-h-11 rounded-full border border-border px-3 text-xs font-semibold">Today: {today.n} bills · Rs {inr(today.total)}</button>
            <PrinterSettings className="min-h-11 rounded-full border border-border px-3 text-xs font-semibold" />
          </div>
        </header>

        {authLost && (
          <p role="alert" className="border-b border-nonveg/30 bg-nonveg/10 px-4 py-2 text-sm">
            <b>You are signed out.</b> Bills made now are kept on this device and will be sent after you <a className="font-semibold underline" href="/admin/login?next=/kitchen/pos">sign in again</a>.
          </p>
        )}
        {failed.length > 0 && (
          <div className="border-b border-nonveg/30 bg-nonveg/10 px-4 py-2 text-sm">
            <b>{failed.length} bill{failed.length > 1 ? "s" : ""} could not be saved on the server.</b> They are safe on this device. Tell the owner.
            {failed.map((b) => <p key={b.key}>{b.billNo}: {b.error}</p>)}
            <button className="mt-1 min-h-11 underline" onClick={() => { failed.forEach((b) => store.clearError(b.key)); refreshLocal(); void sync(); }}>Try again</button>
          </div>
        )}
        {!online && stale && <p className="border-b border-border bg-gold/20 px-4 py-1.5 text-center text-xs">Menu and prices last updated {when.format(new Date(menuAt))}. Bills use these prices until the internet is back.</p>}

        {msg && view === "floor" && <p role="alert" className="border-b border-nonveg/30 bg-nonveg/10 px-4 py-2 text-sm font-semibold text-nonveg">{msg}</p>}
        {view === "floor" ? (
          <section aria-label="Tables" className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              {(["free", "running", "kot", "billed"] as const).map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5"><i className={`h-3.5 w-3.5 rounded ${TABLE_LOOK[k].dot}`} />{TABLE_LOOK[k].name}{k !== "free" ? ` (${floor.filter((f) => tableState(f.tab) === k).length})` : ""}</span>
              ))}
              <span className="ml-auto text-muted">Tap a table to open its bill. Pick Up (top) is for takeaway.</span>
            </div>
            {floorGroups.map((g) => (
            <div key={g.name} className="mb-4">
            {g.name && <h3 className="mb-2 border-b border-border pb-1 text-sm font-bold uppercase tracking-wider text-muted">{g.name}</h3>}
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
              {g.tables.map((f) => {
                const st = tableState(f.tab);
                const amt = f.tab ? (st === "billed" ? f.tab.bill!.total : priceBill(f.tab.lines, tax).total) : 0;
                const mins = f.tab ? Math.max(0, Math.floor((clockNow - Date.parse(f.tab.at)) / 60000)) : 0;
                return (
                  <li key={f.tab?.id ?? f.label}>
                    <button
                      onClick={() => openTable(f.label, f.tab)}
                      aria-label={`${tableName(f.label)}: ${TABLE_LOOK[st].name}${st === "free" ? "" : `, Rs ${inr(amt)}`}`}
                      className={`flex min-h-24 w-full flex-col justify-between rounded-xl border-2 p-2.5 text-left transition active:scale-[0.97] ${TABLE_LOOK[st].card}`}>
                      <span className="flex items-start justify-between gap-1">
                        <span className="text-2xl font-bold leading-none">{/^\d+$/.test(f.label) ? f.label : <span className="text-base">{f.label}</span>}</span>
                        {st !== "free" && <span className="text-[11px] font-semibold tabular-nums opacity-80">{mins} Min</span>}
                      </span>
                      {st === "free" ? <span className="text-xs text-muted">&nbsp;</span> : (
                        <span className="text-sm font-bold tabular-nums leading-tight">
                          ₹{inr(amt)}
                          <span className="block text-[11px] font-medium opacity-80">{st === "billed" ? "Bill printed" : st === "kot" ? `${f.tab?.kots ?? 0} KOT` : "No KOT yet"}</span>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            </div>
            ))}
            {!menu && <p className="mt-4 text-center text-sm text-muted">{online ? "Loading the menu…" : "No menu on this device yet. Connect to the internet once to load it."}</p>}
          </section>
        ) : !menu ? (
          <p className="p-8 text-center text-muted">{online ? "Loading the menu…" : "No menu on this device yet. Connect to the internet once to load it."}</p>
        ) : (
          <div className="flex min-h-0 flex-1">
            <section className="flex min-w-0 flex-1 flex-col" aria-label="Menu">
              <div className="space-y-2 border-b border-border bg-surface px-3 py-2">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item" className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base" aria-label="Search item" />
                <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
                  {[{ id: "all", name: "All" }, ...menu.categories].map((c) => (
                    <button key={c.id} onClick={() => setCat(c.id)} className={`${seg(cat === c.id)} shrink-0`}>{c.name}</button>
                  ))}
                </div>
              </div>
              <div className="flex min-h-0 flex-1">
              {/* Categories down the left, as on Petpooja's billing screen (on a phone they are the chips above). */}
              <nav aria-label="Categories" className="hidden w-48 shrink-0 overflow-y-auto border-r border-border bg-surface lg:block">
                {[{ id: "all", name: "All items" }, ...menu.categories].map((c) => (
                  <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`block min-h-11 w-full border-b border-border px-3 py-2 text-left text-sm font-semibold ${cat === c.id ? "bg-brand text-brand-foreground" : ""}`}>{c.name}</button>
                ))}
              </nav>
              <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-28 lg:pb-3">
                {shown.map((c) => (
                  <div key={c.id} className="mb-5">
                    {cat === "all" && <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{c.name}</h3>}
                    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                      {c.items.map((i) => {
                        const n = inBill.get(i.id) ?? 0;
                        return (
                          <li key={i.id}>
                            <button disabled={i.out} onClick={() => tap(i)} className={`relative flex min-h-24 w-full flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.97] disabled:opacity-40 ${n ? "border-brand bg-brand/10" : "border-border bg-surface"}`}>
                              <span className="flex items-start gap-1.5 pr-6 text-[15px] font-semibold leading-snug">
                                <span className={`mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-sm ${i.veg ? "bg-veg" : "bg-nonveg"}`} aria-label={i.veg ? "Veg" : "Non-veg"} />
                                <span className="line-clamp-3">{i.name}</span>
                              </span>
                              <span className="mt-2 text-sm tabular-nums text-muted">{i.out ? "Sold out" : isMrp(i) ? "MRP · type price" : `${i.variants.length ? "from " : ""}${inr(i.price)}`}</span>
                              {n > 0 && <span className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-bold text-brand-foreground">{n}</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {!shown.length && <p className="py-10 text-center text-muted">No dish matches.</p>}
              </div>
              </div>
            </section>

            <aside aria-label="Bill" className={`${sheet ? "fixed inset-0 z-30 flex" : "hidden"} flex-col bg-surface lg:static lg:z-auto lg:flex lg:w-[26rem] lg:shrink-0 lg:border-l lg:border-border`}>
              {billPanel}
            </aside>
          </div>
        )}

        {menu && !sheet && view === "order" && (
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
            <button onClick={() => setSheet(true)} disabled={!lines.length} className="flex min-h-14 w-full items-center justify-between rounded-xl bg-brand px-5 text-base font-semibold text-brand-foreground transition active:scale-95 disabled:opacity-40">
              <span>{lines.length ? `${floorTable && type === "dine_in" ? tableName(floorTable) : "Pick Up"} · ${count} item${count > 1 ? "s" : ""}` : "Tap a dish to add it"}</span>
              {lines.length > 0 && <span className="tabular-nums">Rs {inr(totals.total)}</span>}
            </button>
          </div>
        )}

        {exitDialog}
        {toast && <p role="status" className="fixed left-1/2 top-16 z-40 max-w-[92vw] -translate-x-1/2 rounded-full bg-espresso px-5 py-2 text-center text-sm font-semibold text-[#fbf6ef] shadow-card">{toast}</p>}

        {picking && (
          <div ref={pickBox} role="dialog" aria-modal="true" aria-label={`Choose options for ${picking.item.name}`} className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center">
            <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
              <h3 className="display text-2xl">{picking.item.name}</h3>
              {picking.item.variants.length > 0 && (
                <div className="mt-3 grid gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">Size</p>
                  {picking.item.variants.map((v) => (
                    <button key={v.id} onClick={() => setPicking({ ...picking, variantId: v.id })} aria-pressed={picking.variantId === v.id} className={`flex min-h-12 w-full items-center justify-between rounded-xl border px-4 text-sm font-semibold transition active:scale-95 ${picking.variantId === v.id ? "border-brand bg-brand/10" : "border-border"}`}><span>{v.name}</span><span className="tabular-nums">{isMrp(picking.item) ? "MRP" : inr(v.price)}</span></button>
                  ))}
                </div>
              )}
              {isMrp(picking.item) && (
                <label className="mt-4 grid gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-nonveg">MRP ₹ (from the bottle) · required</span>
                  <input autoFocus inputMode="decimal" value={picking.mrp} onChange={(e) => setPicking({ ...picking, mrp: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="e.g. 60" className="min-h-12 rounded-xl border-2 border-nonveg bg-background px-4 text-lg tabular-nums" />
                </label>
              )}
              {picking.item.addons.length > 0 && (
                <div className="mt-4 grid gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">Extras</p>
                  {picking.item.addons.map((a) => (
                    <label key={a.id} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border px-3">
                      <span className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5" checked={picking.addonIds.includes(a.id)} onChange={(e) => setPicking({ ...picking, addonIds: e.target.checked ? [...picking.addonIds, a.id] : picking.addonIds.filter((x) => x !== a.id) })} />{a.name}</span>
                      <span className="tabular-nums">+{inr(a.price)}</span>
                    </label>
                  ))}
                </div>
              )}
              <div className="mt-5 flex gap-2">
                <button className={`${btn} min-h-12 flex-1 border border-border`} onClick={() => setPicking(null)}>Cancel</button>
                <button disabled={isMrp(picking.item) && !(Number(picking.mrp) > 0)} className={`${btn} min-h-12 flex-1 bg-brand text-brand-foreground`} onClick={() => add(picking.item, picking.variantId || null, picking.addonIds, isMrp(picking.item) ? Number(picking.mrp) : 0)}>Add to bill</button>
              </div>
            </div>
          </div>
        )}

        {pinAsk && (
          <div ref={pinBox} role="dialog" aria-modal="true" aria-label="Manager PIN" className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
            <div className="w-full max-w-sm rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
              <h3 className="display text-2xl">Manager PIN</h3>
              <p className="mt-1 text-sm text-muted">This discount is more than {cfg.discount_limit_pct}% of the food. A manager or the owner types their PIN to allow it.</p>
              <input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pinAsk.pin} onChange={(e) => setPinAsk({ ...pinAsk, pin: e.target.value.replace(/\D/g, "") })} onKeyDown={(e) => e.key === "Enter" && void checkPin()} aria-label="PIN" className="mt-3 min-h-12 w-full rounded-xl border-2 border-brand bg-background px-4 text-center text-2xl tracking-[0.4em] tabular-nums" />
              {pinAsk.error && <p role="alert" className="mt-2 text-sm font-semibold text-nonveg">{pinAsk.error}</p>}
              <div className="mt-4 flex gap-2">
                <button className={`${btn} min-h-12 flex-1 border border-border`} onClick={() => setPinAsk(null)}>Cancel</button>
                <button disabled={pinAsk.busy || pinAsk.pin.length < 4} className={`${btn} min-h-12 flex-1 bg-brand text-brand-foreground`} onClick={() => void checkPin()}>{pinAsk.busy ? "Checking…" : "Allow"}</button>
              </div>
            </div>
          </div>
        )}

        {voidAsk && (
          <div ref={voidBox} role="dialog" aria-modal="true" aria-label="Cancel bill" className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
            <div className="w-full max-w-sm rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
              <h3 className="display text-2xl">Cancel bill {voidAsk.bill.billNo}?</h3>
              <p className="mt-1 text-sm text-muted">Rs {inr(voidAsk.bill.total)} · {PAY_LABEL[voidAsk.bill.pay].toLowerCase()}. The sale stays in the records, marked cancelled with the reason. Give the money back by hand.</p>
              <input autoFocus value={voidAsk.reason} onChange={(e) => setVoidAsk({ ...voidAsk, reason: e.target.value })} maxLength={120} placeholder="Reason, e.g. wrong order" aria-label="Reason" className="mt-3 min-h-12 w-full rounded-xl border border-border bg-background px-4 text-base" />
              {cfg.has_pin && <input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={voidAsk.pin} onChange={(e) => setVoidAsk({ ...voidAsk, pin: e.target.value.replace(/\D/g, "") })} placeholder="Manager PIN" aria-label="Manager PIN" className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-4 text-center text-xl tracking-[0.4em] tabular-nums" />}
              {voidAsk.error && <p role="alert" className="mt-2 text-sm font-semibold text-nonveg">{voidAsk.error}</p>}
              <div className="mt-4 flex gap-2">
                <button className={`${btn} min-h-12 flex-1 border border-border`} onClick={() => setVoidAsk(null)}>Keep the bill</button>
                <button disabled={voidAsk.busy} className={`${btn} min-h-12 flex-1 bg-nonveg text-white`} onClick={() => void doVoid()}>{voidAsk.busy ? "Cancelling…" : "Cancel the bill"}</button>
              </div>
            </div>
          </div>
        )}

        {settleAsk && settleAsk.tab.bill?.doc && (() => {
          const doc = settleAsk.tab.bill.doc;
          const change = settleAsk.pay === "cash" && Number(settleAsk.given) > doc.total ? round2(Number(settleAsk.given) - doc.total) : 0;
          return (
            <div ref={settleBox} role="dialog" aria-modal="true" aria-label="Settle bill" className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
              <div className="w-full max-w-md rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
                <h3 className="display text-2xl">Settle · {tableName(settleAsk.tab.table || settleAsk.tab.name)}</h3>
                <p className="mt-1 text-sm text-muted">Bill {doc.billNo} · printed {clock.format(new Date(doc.placedAt))}</p>
                <p className="mt-3 text-3xl font-bold tabular-nums">₹{inr(doc.total)}</p>
                <p className="mt-3 text-xs font-bold uppercase tracking-wider text-muted">Payment mode</p>
                <div className={`mt-1 grid gap-2 ${payModes.length > 4 ? "grid-cols-5" : "grid-cols-4"}`}>
                  {payModes.map((m) => <button key={m} className={seg(settleAsk.pay === m)} onClick={() => setSettleAsk({ ...settleAsk, pay: m, error: "" })} aria-pressed={settleAsk.pay === m}>{PAY_BUTTON[m]}</button>)}
                </div>
                {settleAsk.pay === "cash" && (
                  <label className="mt-3 flex items-center gap-2 text-sm">Customer paid ₹
                    <input value={settleAsk.given} onChange={(e) => setSettleAsk({ ...settleAsk, given: e.target.value.replace(/[^0-9.]/g, "") })} inputMode="decimal" placeholder={inr(doc.total)} aria-label="Customer paid" className="min-h-11 w-28 rounded-xl border border-border bg-background px-3 text-base tabular-nums" />
                    {change > 0 && <b className="tabular-nums">Return ₹{inr(change)}</b>}
                  </label>
                )}
                {settleAsk.pay === "split" && (
                  <div className="mt-3 flex items-center gap-2 text-sm">Cash ₹
                    <input autoFocus value={settleAsk.cash} onChange={(e) => setSettleAsk({ ...settleAsk, cash: e.target.value.replace(/[^0-9.]/g, ""), error: "" })} inputMode="decimal" aria-label="Cash part" className="min-h-11 w-28 rounded-xl border border-border bg-background px-3 text-base tabular-nums" />
                    <span className="tabular-nums">UPI ₹{inr(Math.max(0, round2(doc.total - (Number(settleAsk.cash) || 0))))}</span>
                  </div>
                )}
                {settleAsk.pay === "later" && <p className="mt-3 rounded-xl bg-gold/20 px-3 py-2 text-xs">Due: saved as not paid. It waits on the kitchen screen under &quot;Served: payment and bill&quot; until someone presses Payment received.</p>}
                <label className="mt-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={settleAsk.receipt} onChange={(e) => setSettleAsk({ ...settleAsk, receipt: e.target.checked })} />Print the bill again, marked paid</label>
                {settleAsk.error && <p role="alert" className="mt-2 text-sm font-semibold text-nonveg">{settleAsk.error}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button className={`${btn} min-h-12 border border-border`} onClick={() => setSettleAsk(null)}>Back</button>
                  <button className={`${btn} min-h-12 bg-green-700 text-white`} onClick={settleFromFloor}>Settle &amp; Save</button>
                </div>
              </div>
            </div>
          );
        })()}

        {billsOpen && (
          <div ref={billsBox} role="dialog" aria-modal="true" aria-label="Today's bills" className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center">
            <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="display text-2xl">Bills on this device</h3>
                <button onClick={() => setBillsOpen(false)} className={`${btn} border border-border`}>Done</button>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
                <div className="rounded-xl bg-background p-2"><dt className="text-xs text-muted">Today</dt><dd className="font-bold tabular-nums">Rs {inr(today.total)}</dd></div>
                <div className="rounded-xl bg-background p-2"><dt className="text-xs text-muted">Cash</dt><dd className="font-bold tabular-nums">Rs {inr(today.cash)}</dd></div>
                <div className="rounded-xl bg-background p-2"><dt className="text-xs text-muted">UPI</dt><dd className="font-bold tabular-nums">Rs {inr(today.upi)}</dd></div>
                <div className="rounded-xl bg-background p-2"><dt className="text-xs text-muted">Pay later</dt><dd className="font-bold tabular-nums">Rs {inr(today.later)}</dd></div>
              </dl>
              <details className="mt-2 rounded-xl border border-border p-3 text-sm">
                <summary className="min-h-8 cursor-pointer font-semibold">Close the day</summary>
                <p className="mt-2 text-xs text-muted">For the bills made on this device today. Count the cash in the drawer and type it below.</p>
                <label className="mt-2 grid gap-1"><span className="text-xs font-bold uppercase tracking-wider text-muted">Cash in the drawer now (Rs)</span>
                  <input value={cashCounted} onChange={(e) => setCashCounted(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="min-h-11 rounded-xl border border-border bg-background px-3 text-base tabular-nums" /></label>
                <label className="mt-2 grid gap-1"><span className="text-xs font-bold uppercase tracking-wider text-muted">Cash you started the day with (Rs, optional)</span>
                  <input value={floatCash} onChange={(e) => setFloatCash(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="min-h-11 rounded-xl border border-border bg-background px-3 text-base tabular-nums" /></label>
                {cashCounted !== "" && (() => {
                  const expected = round2(today.cash + (Number(floatCash) || 0));
                  const diff = round2(Number(cashCounted) - expected);
                  return <p className={`mt-2 rounded-xl px-3 py-2 font-semibold ${diff === 0 ? "bg-veg/10 text-veg" : "bg-nonveg/10 text-nonveg"}`}>Expected Rs {inr(expected)} · counted Rs {inr(Number(cashCounted))} · {diff === 0 ? "matches" : diff > 0 ? `Rs ${inr(diff)} extra` : `Rs ${inr(-diff)} short`}</p>;
                })()}
                <ul className="mt-2 grid gap-1 text-xs text-muted">
                  <li>Bills: {today.n} · cancelled: {today.voids} · UPI Rs {inr(today.upi)}{today.card > 0 ? ` · card Rs ${inr(today.card)}` : ""} · left to pay Rs {inr(today.later)}</li>
                  <li>Discounts given: Rs {inr(today.discounts)} · prices changed: {today.priceChanges} · new items typed in: {today.newItems}</li>
                </ul>
              </details>
              <ul className="mt-3 min-h-0 flex-1 divide-y divide-border overflow-y-auto">
                {recent.slice(0, 40).map((b) => (
                  <li key={b.key} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      <b className={b.voided ? "line-through" : ""}>{b.billNo}</b> · Rs {inr(b.total)} · {PAY_LABEL[b.pay].toLowerCase()}
                      <span className="block text-xs text-muted">{clock.format(new Date(b.placedAt))}{b.voided ? ` · CANCELLED: ${b.voided}` : queue.some((x) => x.key === b.key) ? " · not sent yet" : " · sent"}</span>
                    </span>
                    <span className="flex shrink-0 gap-1.5">
                      <button className={`${btn} border border-border px-3`} onClick={() => { setBillsOpen(false); setPrinting({ bill: b, guest: true, kot: false, copy: true, at: Date.now() }); }}>Guest bill</button>
                      <button className={`${btn} border border-border px-3`} onClick={() => { setBillsOpen(false); setPrinting({ bill: b, guest: false, kot: true, copy: true, at: Date.now() }); }}>Kitchen</button>
                      {!b.voided && <button className={`${btn} px-3 text-nonveg`} onClick={() => setVoidAsk({ bill: b, reason: "", pin: "", error: "", busy: false })}>Cancel</button>}
                    </span>
                  </li>
                ))}
                {!recent.length && <li className="py-6 text-center text-muted">No bills yet.</li>}
              </ul>
              <p className="mt-2 text-xs text-muted">Totals are for bills made on this device today. The admin Orders page has every counter.</p>
            </div>
          </div>
        )}
      </div>

      {printing && (
        <div className="hidden print:block">
          {printing.small?.map((t) => <SmallKot key={t.key} t={t} />)}
          {printing.guest && printing.bill && <PosBillSlip b={printing.bill} shop={shop} tax={tax} copy={printing.copy} due={printing.due} />}
          {printing.kot && printing.bill && <Kot o={kotOf(printing.kotBill ?? printing.bill)} printedAt={printing.at} />}
        </div>
      )}
    </>
  );
}
