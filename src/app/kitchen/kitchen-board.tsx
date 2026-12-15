"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { setSizeAvailable, setSoldOut } from "./actions";
import { BackButton } from "@/components/back-button";
import { Wordmark } from "@/components/wordmark";
import { Kot } from "./kot";
import { PrinterSettings } from "./printer-settings";
import { SettleSheet, type SettleArgs } from "./settle-sheet";
import { PaperApply } from "@/lib/printer";
import * as offlineStore from "@/lib/kitchen-offline";
import { FULL_EVERY_MS, isOnScreen, latestChange, mergeOrders, OVERLAP_MS, WINDOW_MS } from "@/lib/kitchen-merge";
import { formatMoney } from "@/lib/format";
import { orderTypeLabel, type OrderStatus } from "@/lib/order";
import { createClient } from "@/lib/supabase/browser";
import { useFocusTrap } from "@/lib/use-focus-trap";

type KItem = { id: string; name: string; variant_name: string | null; qty: number; unit_price: number | string; price_pending?: boolean; addons: { name: string; price: number | string }[]; note: string | null };
type KOrder = {
  id: string; order_no: number; status: OrderStatus; payment_status: string; payment_method: string; order_type: "dine_in" | "takeaway" | "delivery";
  note: string | null; guest_name: string | null; guest_phone: string | null; subtotal: number | string; discount: number | string; tax: number | string; total: number; placed_at: string; bench: { label: string } | null; items: KItem[];
  table_hint: string | null; delivery_address: string | null; delivery_km: number | null; delivery_lat: number | null; delivery_lng: number | null; delivery_charge: number;
  confirmed_at: string | null; kot_printed_at: string | null; updated_at?: string;
};
type Request = { id: string; kind: "waiter" | "bill"; created_at: string; table_hint: string | null; bench: { label: string } | null };
type Size = { id: string; name: string; available: boolean };

const SELECT =
  "id,order_no,status,payment_status,payment_method,order_type,note,guest_name,guest_phone,subtotal,discount,tax,total,placed_at,table_hint,delivery_address,delivery_km,delivery_lat,delivery_lng,delivery_charge,confirmed_at,kot_printed_at,updated_at,bench:benches(label),items:order_items(id,name,variant_name,qty,unit_price,price_pending,addons,note)";
/** Orders shown per column before "Show more". A full download is capped, and a burst of changes falls back to one. */
const PAGE = 12;
const FULL_LIMIT = 300;
const DELTA_LIMIT = 100;
const placeLabel = (o: KOrder) => o.bench?.label ?? (o.table_hint ? `Table ${o.table_hint}` : orderTypeLabel[o.order_type]);
const requestPlace = (r: Request) => r.bench?.label ?? (r.table_hint ? `Table ${r.table_hint}` : "A table");
const minutesAgo = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));

type Action = "confirm_order" | "serve_order" | "mark_counter_paid" | "settle_order" | "set_order_status";

/**
 * The kitchen screen, kept to two things: orders that have come in (New) and orders the kitchen is working on (Confirmed).
 * A guest's order waits in New until a waiter confirms it. A delivery order is confirmed by "Payment received" after the
 * verification call. Confirming is what prints the kitchen ticket (KOT); the bill can only be printed once payment is received.
 */
export function KitchenBoard({ actions, dishes, lateMinutes = 20 }: { actions: ReactNode; dishes: { id: string; name: string; soldOut: boolean; sizes: Size[] }[]; lateMinutes?: number }) {
  // Dishes the cook has ticked as ready, kept on this screen only (a tick is a reminder for the cook, not an order status).
  const [doneItems, setDoneItems] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => {
      try { setDoneItems(new Set(JSON.parse(localStorage.getItem("birch.kitchen.done") ?? "[]") as string[])); } catch { /* storage blocked: ticks last until the page is closed */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  function toggleDone(id: string) {
    setDoneItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      try { localStorage.setItem("birch.kitchen.done", JSON.stringify([...next].slice(-400))); } catch { /* storage blocked */ }
      return next;
    });
  }
  const sb = useRef(createClient());
  const [orders, setOrders] = useState<KOrder[] | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);
  const [live, setLive] = useState(false);
  const [offline, setOffline] = useState(false);
  const [snapAt, setSnapAt] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const flushing = useRef(false);
  const stamp = useRef("");
  const lastFull = useRef(0);
  // The list as last downloaded, and the time of the newest order change seen, so a refresh can ask only for what changed since.
  const ordersRef = useRef<KOrder[] | null>(null);
  const cursor = useRef("");
  // How many orders each column shows before "Show more" (the screen stays quick on a busy night).
  const [shownCount, setShownCount] = useState({ incoming: PAGE, confirmed: PAGE, served: PAGE });
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [soundOn, setSoundOn] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [printing, setPrinting] = useState<{ o: KOrder; at: number } | null>(null);
  // Auto-print: the screen with the printer prints each confirmed order's ticket once (claimed in the database first, so two
  // screens never print the same one). Remembered on this computer.
  const [autoPrint, setAutoPrint] = useState(false);
  const autoPrintRef = useRef(false);
  const autoSince = useRef(0);
  const claimed = useRef(new Set<string>());
  const [printQueue, setPrintQueue] = useState<KOrder[]>([]);
  const [soldPanel, setSoldPanel] = useState(false);
  const [dishQ, setDishQ] = useState("");
  const [dishState, setDishState] = useState<Record<string, boolean>>(() => Object.fromEntries(dishes.map((d) => [d.id, d.soldOut])));
  const [sizeState, setSizeState] = useState<Record<string, boolean>>(() => Object.fromEntries(dishes.flatMap((d) => d.sizes.map((s) => [s.id, s.available]))));
  const seen = useRef<Set<string> | null>(null);
  const seenReq = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [settling, setSettling] = useState<KOrder | null>(null);
  // MRP drinks (Diet Coke): the price typed for each unpriced order line, and the lines being saved.
  const [mrp, setMrp] = useState<Record<string, string>>({});
  const [mrpBusy, setMrpBusy] = useState<Set<string>>(new Set());
  const inflight = useRef(new Set<string>());
  const soldDialog = useRef<HTMLDivElement>(null);
  useFocusTrap(soldDialog, soldPanel, () => setSoldPanel(false));

  const beep = useCallback((double = false) => {
    const ctx = audio.current;
    if (!ctx) return;
    (double ? [0, 0.25] : [0]).forEach((delay) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.32);
    });
  }, []);

  // Sends one button press. "Payment received" uses settle_order (cash, UPI, card, split or room). If the database does not
  // have it yet (the billing update, migration 0040, not run), the order is still marked paid the old way, so the kitchen
  // is never stuck; only the payment mode is not recorded.
  const callAction = useCallback(async (fn: Action, id: string, args: SettleArgs) => {
    const res = await sb.current.rpc(fn, { p_id: id, ...args });
    if (fn === "settle_order" && res.error?.code === "PGRST202") return sb.current.rpc("mark_counter_paid", { p_id: id });
    return res;
  }, []);

  // Button presses made while offline are sent first, oldest first. A press the server refuses (for example the order moved on
  // already) is dropped; a press that fails for lack of connection stays queued.
  const flush = useCallback(async () => {
    if (flushing.current || !navigator.onLine) return;
    flushing.current = true;
    try {
      for (const a of offlineStore.getOutbox()) {
        const { error: e } = await callAction(a.fn as Action, a.id, a.args as SettleArgs);
        if (e && !e.code) break;
        offlineStore.dequeue(a.qid);
        if (a.fn === "confirm_order" && a.printed) await sb.current.rpc("claim_kot_print", { p_id: a.id });
      }
    } finally {
      flushing.current = false;
      setPendingCount(offlineStore.getOutbox().length);
    }
  }, [callAction]);

  // "Did anything change?" asked in a few bytes: the time of the latest order change and the ids of open table requests. A quiet
  // minute then costs almost nothing, instead of re-downloading every order (the free Supabase plan allows 5 GB a month).
  const peek = useCallback(async () => {
    const [o, r] = await Promise.all([
      sb.current.from("orders").select("updated_at").order("updated_at", { ascending: false }).limit(1),
      sb.current.from("service_requests").select("id").eq("status", "open"),
    ]);
    if (o.error || r.error) throw o.error ?? r.error;
    return `${o.data?.[0]?.updated_at ?? ""}|${(r.data ?? []).map((x) => x.id).join(",")}`;
  }, []);

  /** Every order that belongs on the screen right now. Used for the first look and now and then as a safety net. */
  const fullList = useCallback(async () => {
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    // Served orders stay on screen while payment is due, and for 20 minutes after, so the bill can be printed.
    const recent = new Date(Date.now() - 20 * 60_000).toISOString();
    const o = await sb.current
      .from("orders")
      .select(SELECT)
      .or(`status.in.(received,preparing,ready),and(status.eq.served,payment_status.eq.unpaid),and(status.eq.served,updated_at.gte.${recent})`)
      .gte("placed_at", since)
      .order("placed_at")
      .limit(FULL_LIMIT);
    if (o.error) throw o.error;
    return o.data as unknown as KOrder[];
  }, []);

  const load = useCallback(async () => {
    await flush();
    try {
      const stampNow = await peek(); // asked before the list, so a change made during the download is noticed next time
      const have = ordersRef.current;
      const stale = !have || !cursor.current || Date.now() - lastFull.current > FULL_EVERY_MS;
      const reqsP = sb.current.from("service_requests").select("id,kind,created_at,table_hint,bench:benches(label)").eq("status", "open").order("created_at");
      let list: KOrder[] | null = null;
      if (!stale) {
        // Only the orders that changed since the last look, merged into the list already on the screen.
        const since = new Date(Date.now() - WINDOW_MS).toISOString();
        const d = await sb.current
          .from("orders")
          .select(SELECT)
          .gt("updated_at", new Date(Date.parse(cursor.current) - OVERLAP_MS).toISOString())
          .gte("placed_at", since)
          .order("updated_at")
          .limit(DELTA_LIMIT);
        if (d.error) throw d.error;
        const changed = d.data as unknown as KOrder[];
        // A burst bigger than one page of changes is not worth merging: take a fresh full list instead.
        if (changed.length < DELTA_LIMIT) {
          list = mergeOrders(have!, changed, Date.now());
          cursor.current = latestChange(changed, cursor.current);
        }
      }
      if (!list) {
        list = await fullList();
        lastFull.current = Date.now();
        cursor.current = stampNow.split("|")[0] || cursor.current || new Date().toISOString();
      }
      const r = await reqsP;
      if (r.error) throw r.error;
      const reqs = r.data as unknown as Request[];
      stamp.current = stampNow;
      ordersRef.current = list;
      setOffline(false);
      setSnapAt(null);
      setOrders(list);
      setRequests(reqs);

      const ids = new Set(list.map((x) => x.id));
      if (seen.current) {
        const added = list.filter((x) => !seen.current!.has(x.id) && x.status === "received").map((x) => x.id);
        if (added.length) {
          beep(true);
          setFresh((f) => new Set([...f, ...added]));
          setTimeout(() => setFresh((f) => new Set([...f].filter((id) => !added.includes(id)))), 10_000);
        }
      }
      seen.current = ids;
      const reqIds = new Set(reqs.map((x) => x.id));
      if (seenReq.current && reqs.some((x) => !seenReq.current!.has(x.id))) beep();
      seenReq.current = reqIds;

      // The printer screen: print the ticket of every order confirmed since auto-print was switched on, once.
      if (autoPrintRef.current) {
        for (const x of list) {
          if (!x.confirmed_at || x.kot_printed_at || claimed.current.has(x.id) || new Date(x.confirmed_at).getTime() < autoSince.current) continue;
          claimed.current.add(x.id);
          const { data, error: e } = await sb.current.rpc("claim_kot_print", { p_id: x.id });
          if (e) claimed.current.delete(x.id);
          else if (data === true) setPrintQueue((q) => [...q, x]);
        }
      }
    } catch {
      setOffline(true);
    }
  }, [beep, flush, peek, fullList]);

  // Realtime pushes changes; polling is the fallback if the socket drops.
  // Open with the last orders saved on this device, so a reload with no internet still shows the kitchen. Also keeps the screen's
  // page and scripts in a small cache (the service worker) so it can open offline at all.
  useEffect(() => {
    const t = setTimeout(() => {
      const snap = offlineStore.readSnap<KOrder, Request>();
      if (snap) {
        setOrders((cur) => cur ?? snap.orders);
        setRequests((cur) => (cur.length ? cur : snap.requests));
        setSnapAt(snap.at);
      }
      setPendingCount(offlineStore.getOutbox().length);
    }, 0);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/pos-sw.js").then(() => navigator.serviceWorker.ready).then((reg) => {
        const urls = performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => p.startsWith("/_next/static/"));
        reg.active?.postMessage({ type: "warm", urls: [...new Set(urls)], page: "/kitchen" });
      }).catch(() => {});
    }
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (orders) offlineStore.writeSnap(orders, requests);
  }, [orders, requests]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    // One order moving through its stages fires several events in a burst; wait a moment and reload once.
    let queued: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      clearTimeout(queued);
      queued = setTimeout(load, 800);
    };
    const channel = sb.current
      .channel("kitchen")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, reload)
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    const client = sb.current;
    return () => {
      clearTimeout(first);
      clearTimeout(queued);
      void client.removeChannel(channel);
    };
  }, [load]);

  useEffect(() => {
    // Realtime is the main path; this is the safety net, so it is slow while the socket is up and idle while the screen is off.
    // Every few seconds when the live connection is down, every two minutes when it is up. Each round only asks "did anything change?";
    // the full list is downloaded when the answer is yes, and at least every five minutes (served orders leave the list by time alone).
    const id = setInterval(async () => {
      if (document.hidden) return;
      try {
        if ((await peek()) !== stamp.current || Date.now() - lastFull.current > FULL_EVERY_MS) await load();
      } catch {
        setOffline(true);
      }
    }, live ? 120_000 : 15_000);
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      // A served order that has been paid for a while leaves the list by time alone, with no download.
      setOrders((list) => (list && list.some((o) => !isOnScreen(o, t)) ? list.filter((o) => isOnScreen(o, t)) : list));
    }, 30_000);
    const wake = () => !document.hidden && load();
    window.addEventListener("online", load);
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearInterval(id);
      clearInterval(tick);
      window.removeEventListener("online", load);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [load, live, peek]);

  // The saved auto-print choice (set after the first paint so the page and the server agree).
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const on = localStorage.getItem("birch.autoprint") === "1";
        autoPrintRef.current = on;
        autoSince.current = Date.now() - 5 * 60_000;
        setAutoPrint(on);
      } catch {
        /* storage blocked: auto-print stays off */
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // One ticket at a time: when nothing is printing, take the next queued order.
  useEffect(() => {
    if (printing || !printQueue.length) return;
    const t = setTimeout(() => {
      setPrinting({ o: printQueue[0], at: Date.now() });
      setPrintQueue((q) => q.slice(1));
    }, 0);
    return () => clearTimeout(t);
  }, [printing, printQueue]);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done, { once: true });
    // Some browsers never report the end of printing (a cancelled dialog, a tablet's share sheet). Without this the
    // next tickets would wait forever, so after 45 seconds the queue moves on.
    const stuck = setTimeout(done, 45_000);
    window.print();
    return () => {
      clearTimeout(stuck);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  function toggleAutoPrint() {
    const next = !autoPrintRef.current;
    autoPrintRef.current = next;
    if (next) autoSince.current = Date.now() - 60_000;
    setAutoPrint(next);
    if (!next) setPrintQueue([]);
    try {
      localStorage.setItem("birch.autoprint", next ? "1" : "0");
    } catch {
      /* storage blocked: this session still follows the switch */
    }
    if (next) void load();
  }

  async function toggleSound() {
    if (!soundOn) {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      beep();
    }
    setSoundOn((v) => !v);
  }

  /** What the screen shows right after a press made offline, until the server confirms it. null removes the order. */
  function applyLocal(o: KOrder, fn: Action, args: SettleArgs): KOrder | null {
    if (fn === "confirm_order") return { ...o, status: "preparing", confirmed_at: new Date().toISOString(), payment_status: args.p_paid ? "paid" : o.payment_status };
    if (fn === "serve_order") return { ...o, status: "served" };
    if (fn === "mark_counter_paid" || fn === "settle_order") return { ...o, payment_status: "paid" };
    if (fn === "set_order_status" && args.p_status === "cancelled") return null;
    return o;
  }

  async function run(id: string, fn: Action, args: SettleArgs) {
    // One action per order at a time, so a double tap cannot skip a step.
    if (inflight.current.has(id)) return;
    inflight.current.add(id);
    setBusy(new Set(inflight.current));
    setError("");
    try {
      await flush(); // earlier offline presses go first, so the steps stay in order
      let e: { code?: string; message: string } | null = null;
      if (navigator.onLine) ({ error: e } = await callAction(fn, id, args));
      // No connection (the browser says so, or the request never got an answer): keep the press on this device and show its result now.
      if (!navigator.onLine || (e && !e.code)) {
        const o = (orders ?? []).find((x) => x.id === id);
        if (!o) return;
        const printed = fn === "confirm_order" && autoPrintRef.current;
        if (printed) {
          claimed.current.add(id);
          setPrintQueue((q) => [...q, { ...o, confirmed_at: new Date().toISOString() }]);
        }
        offlineStore.enqueue({ id, fn, args, printed });
        setPendingCount(offlineStore.getOutbox().length);
        setOrders((list) => (list ?? []).flatMap((x) => (x.id !== id ? [x] : applyLocal(x, fn, args) ?? [])));
        return;
      }
      if (e) setError(e.code === "P0001" ? e.message : "Could not save that. Try again.");
      await load();
    } finally {
      inflight.current.delete(id);
      setBusy(new Set(inflight.current));
    }
  }

  /** Saves the MRP of one drink on an order. The server refuses to confirm, print or take payment for the order until every MRP is set. */
  async function saveMrp(lineId: string) {
    const price = Number(mrp[lineId]);
    if (!(price > 0) || price > 100000) return setError("Enter the MRP in rupees.");
    if (!navigator.onLine) return setError("No internet. The MRP must be saved before the order can be confirmed.");
    setError("");
    setMrpBusy((s) => new Set(s).add(lineId));
    const { error: e } = await sb.current.rpc("set_mrp_price", { p_line: lineId, p_price: price });
    setMrpBusy((s) => { const n = new Set(s); n.delete(lineId); return n; });
    if (e) return setError(e.code === "P0001" ? e.message : "Could not save the MRP. Try again.");
    setMrp((m) => { const n = { ...m }; delete n[lineId]; return n; });
    await load();
  }

  async function flipDish(id: string, next: boolean) {
    setDishState((s) => ({ ...s, [id]: next }));
    try {
      await setSoldOut(id, next);
    } catch {
      setDishState((s) => ({ ...s, [id]: !next }));
      setError("Could not update that dish. Check the connection.");
    }
  }

  async function flipSize(id: string, available: boolean) {
    setSizeState((s) => ({ ...s, [id]: available }));
    try {
      await setSizeAvailable(id, available);
    } catch {
      setSizeState((s) => ({ ...s, [id]: !available }));
      setError("Could not update that size. Check the connection.");
    }
  }

  const all = orders ?? [];
  const incoming = all.filter((o) => o.status === "received");
  /** "Show more" at the end of a long column. */
  const more = (col: "incoming" | "confirmed" | "served", total: number) =>
    total > shownCount[col] ? (
      <li key={`more-${col}`}>
        <button onClick={() => setShownCount((c) => ({ ...c, [col]: c[col] + PAGE }))} className="min-h-12 w-full rounded-xl border border-border bg-surface text-base font-semibold transition active:scale-95">
          Show {Math.min(PAGE, total - shownCount[col])} more · {total - shownCount[col]} not shown
        </button>
      </li>
    ) : null;
  const confirmed = all.filter((o) => o.status === "preparing" || o.status === "ready");
  const served = all.filter((o) => o.status === "served");
  const big = "min-h-14 rounded-xl px-4 text-lg font-semibold transition active:scale-95 disabled:opacity-60";
  const small = "inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-border bg-background px-3 text-base font-medium transition active:scale-95 disabled:opacity-60";

  const cancelButton = (o: KOrder, pending: boolean) => (
    <button disabled={pending} onClick={() => confirm(`Cancel order #${o.order_no}?`) && run(o.id, "set_order_status", { p_status: "cancelled" })} className={`${small} text-nonveg`}>
      Cancel
    </button>
  );
  // Opens the settle sheet: cash, UPI, card, split, or send to a hotel room, with optional company GST details.
  const paymentButton = (o: KOrder, pending: boolean) => (
    <button disabled={pending} onClick={() => setSettling(o)} className={`${small} !border-veg font-semibold text-veg`}>
      Payment received {formatMoney(o.total)}
    </button>
  );
  const billLink = (o: KOrder) => (
    <a href={`/bill/${o.id}`} target="_blank" rel="noopener noreferrer" className={`${small} font-semibold`}>
      Print bill
    </a>
  );

  const renderOrder = (o: KOrder) => {
    const age = minutesAgo(o.placed_at, now);
    const isNew = o.status === "received";
    const isDelivery = o.order_type === "delivery";
    const pending = busy.has(o.id);
    const paid = o.payment_status === "paid";
    const needsMrp = o.items.some((i) => i.price_pending);
    return (
      <li key={o.id} className={`rounded-2xl bg-surface p-4 shadow-card ${age >= lateMinutes ? "border-2 border-nonveg" : isNew ? "border-2 border-brand" : "border border-border"} ${fresh.has(o.id) ? "kitchen-new" : ""}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-baseline gap-2">
              <span className="display text-4xl tabular-nums">#{o.order_no}</span>
              <span className="truncate text-xl font-semibold">{placeLabel(o)}</span>
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <span className={`rounded-md px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${isDelivery ? "bg-info text-white" : o.order_type === "takeaway" ? "bg-gold text-[#1f2b25]" : "bg-sand text-foreground"}`}>{orderTypeLabel[o.order_type]}</span>
              {o.guest_name && <span>{o.guest_name}</span>}
              {o.guest_phone && <a className="underline" href={`tel:${o.guest_phone}`}>{o.guest_phone}</a>}
            </p>
          </div>
          <p className={`shrink-0 text-right text-2xl font-bold tabular-nums ${age >= lateMinutes ? "text-nonveg" : "text-muted"}`}>{age}<span className="text-sm font-medium"> min</span>{age >= lateMinutes && <span className="block text-xs font-bold uppercase tracking-wide">Late</span>}</p>
        </div>

        {isDelivery && o.delivery_address && (
          <p className="mt-2 text-base">
            <span className="font-semibold">Deliver to:</span> {o.delivery_address} <span className="text-muted">({o.delivery_km} km)</span>{" "}
            <a className="font-medium text-brand underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${o.delivery_lat != null && o.delivery_lng != null ? `${o.delivery_lat},${o.delivery_lng}` : encodeURIComponent(o.delivery_address)}`}>
              {o.delivery_lat != null ? "Map (their GPS pin)" : "Map"}
            </a>
          </p>
        )}
        {isNew && isDelivery && (
          <p className="mt-2 rounded-lg bg-info/10 p-2 text-base font-medium">
            Call {o.guest_phone ? <a className="underline" href={`tel:${o.guest_phone}`}>{o.guest_phone}</a> : "the customer"} to check the order and address. Take the payment (UPI QR), then press Payment received.
          </p>
        )}

        <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
          {o.items.map((i) => (
            <li key={i.id} className={`text-xl leading-snug ${doneItems.has(i.id) ? "opacity-60" : ""}`}>
              <button type="button" role="checkbox" aria-checked={doneItems.has(i.id)} aria-label={`Mark ${i.name} ready`} onClick={() => toggleDone(i.id)} className="mr-2 inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-brand align-middle text-base font-bold text-brand">{doneItems.has(i.id) ? "✓" : ""}</button>
              <span className={doneItems.has(i.id) ? "line-through" : ""}>
                <span className="font-bold tabular-nums text-brand">{i.qty} ×</span> {i.name}
                {i.variant_name && <span className="font-semibold"> ({i.variant_name})</span>}
              </span>
              {i.addons.length > 0 && <span className="block text-base text-muted">+ {i.addons.map((a) => a.name).join(", ")}</span>}
              {i.note && <span className="mt-0.5 block rounded bg-gold/20 px-2 py-0.5 text-base font-medium">{i.note}</span>}
              {i.price_pending && (
                <span className="mt-1 flex items-center gap-2 rounded-lg border-2 border-nonveg bg-nonveg/10 p-2">
                  <label className="text-base font-bold text-nonveg" htmlFor={`mrp-${i.id}`}>MRP ₹ (each)</label>
                  <input id={`mrp-${i.id}`} inputMode="decimal" value={mrp[i.id] ?? ""} onChange={(e) => setMrp((m) => ({ ...m, [i.id]: e.target.value.replace(/[^0-9.]/g, "") }))} onKeyDown={(e) => e.key === "Enter" && void saveMrp(i.id)} placeholder="from the bottle" className="min-h-11 w-32 rounded-lg border border-border bg-background px-3 text-lg tabular-nums" />
                  <button type="button" disabled={mrpBusy.has(i.id) || !(Number(mrp[i.id]) > 0)} onClick={() => void saveMrp(i.id)} className="min-h-11 rounded-lg bg-nonveg px-4 text-base font-semibold text-white disabled:opacity-50">{mrpBusy.has(i.id) ? "Saving…" : "Set price"}</button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {o.note && <p className="mt-3 rounded-lg bg-gold/20 p-2 text-lg font-medium">Note: {o.note}</p>}
        <p className="mt-3 text-sm text-muted">{formatMoney(o.total)}{needsMrp ? " + MRP drinks" : ""} · {paid ? "Paid" : "Payment not received yet"}</p>
        {needsMrp && <p role="alert" className="mt-2 rounded-lg bg-nonveg/10 p-2 text-base font-semibold text-nonveg">Enter the MRP of the drink first. The order cannot be confirmed or printed until it has a price.</p>}

        <div className="mt-3 grid gap-2">
          {isNew ? (
            <>
              {isDelivery ? (
                <button disabled={pending || needsMrp} onClick={() => confirm(`Delivery #${o.order_no}: verified, and ${formatMoney(o.total)} received? It will go to the kitchen.`) && run(o.id, "confirm_order", { p_paid: true })} className={`${big} bg-brand text-brand-foreground`}>
                  {pending ? "Saving…" : "Payment received · send to kitchen"}
                </button>
              ) : (
                <button disabled={pending || needsMrp} onClick={() => run(o.id, "confirm_order", { p_paid: false })} className={`${big} bg-brand text-brand-foreground`}>
                  {pending ? "Saving…" : "Confirm order"}
                </button>
              )}
              <div className="flex gap-2">{cancelButton(o, pending)}</div>
            </>
          ) : (
            <>
              <button disabled={pending} onClick={() => run(o.id, "serve_order", {})} className={`${big} bg-brand text-brand-foreground`}>
                {pending ? "Saving…" : isDelivery ? "Delivered" : "Served"}
              </button>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setPrinting({ o, at: Date.now() })} className={small}>Print KOT</button>
                {paid ? billLink(o) : paymentButton(o, pending)}
                {!paid && cancelButton(o, pending)}
              </div>
            </>
          )}
        </div>
      </li>
    );
  };

  const renderServed = (o: KOrder) => {
    const pending = busy.has(o.id);
    const paid = o.payment_status === "paid";
    return (
      <li key={o.id} className="rounded-2xl border border-border bg-sand/60 p-3">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="display text-2xl tabular-nums">#{o.order_no}</span>
          <span className="font-semibold">{placeLabel(o)}</span>
          {o.guest_name && <span className="text-muted">{o.guest_name}</span>}
          <span className="ml-auto text-sm font-semibold text-veg">{o.order_type === "delivery" ? "Delivered ✓" : "Served ✓"}</span>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">{paid ? billLink(o) : paymentButton(o, pending)}</div>
        {!paid && <p className="mt-1 text-xs text-muted">Payment due. The bill prints after payment is received.</p>}
      </li>
    );
  };

  const dishList = dishes
    .filter((d) => !dishQ || d.name.toLowerCase().includes(dishQ.toLowerCase()))
    .sort((a, b) => Number(dishState[b.id]) - Number(dishState[a.id]) || a.name.localeCompare(b.name))
    .slice(0, 60);
  const soldCount = Object.values(dishState).filter(Boolean).length + Object.values(sizeState).filter((a) => !a).length;
  const headBtn = "inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]";

  return (
    <>
      <PaperApply />
      <div className="min-h-svh bg-background print:hidden">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-espresso px-4 py-2.5 text-[#fbf6ef]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <BackButton fallback="/admin" tone="dark" compact />
              <Wordmark className="text-4xl !text-gold" />
              <h1 className="display text-2xl">Kitchen</h1>
              <span className={`inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 text-sm ${offline ? "text-[#ffb3b3]" : "text-[#e4eadf]"}`} role="status">
                <span className={`h-2.5 w-2.5 rounded-full ${offline ? "bg-nonveg" : live ? "bg-[#6fd68f]" : "bg-taupe"}`} />
                {offline ? "No connection" : live ? "Live" : "Checking every 5s"}
              </span>
              <span className="flex gap-1.5 text-xs font-bold">
                <span className="rounded-full bg-[#fbf6ef] px-2.5 py-1 text-[#24523f]">{incoming.length} new</span>
                <span className="rounded-full bg-gold px-2.5 py-1 text-[#1f2b25]">{confirmed.length} to serve</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/waiter" prefetch={false} className="inline-flex min-h-11 items-center rounded-full bg-[#fbf6ef] px-4 text-sm font-semibold text-[#24523f]">+ New order for a guest</Link>
              <button onClick={() => setSoldPanel(true)} className={headBtn}>Sold out{soldCount ? ` (${soldCount})` : ""}</button>
              <PrinterSettings className={headBtn} />
              <button onClick={toggleAutoPrint} aria-pressed={autoPrint} className={headBtn}>{autoPrint ? "Auto-print KOT: on" : "Auto-print KOT: off"}</button>
              <button onClick={toggleSound} aria-pressed={soundOn} className={headBtn}>{soundOn ? "Sound on" : "Turn sound on"}</button>
              {actions}
            </div>
          </div>
        </header>

        {(offline || pendingCount > 0) && (
          <p role="alert" className="bg-nonveg/15 px-4 py-2 text-center text-sm text-nonveg">
            {offline ? `No internet. Showing the orders saved${snapAt ? ` at ${new Date(snapAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : ""}. New orders appear when it comes back.` : "Sending your saved changes…"}
            {pendingCount > 0 && ` ${pendingCount} change${pendingCount > 1 ? "s" : ""} will be sent when the connection is back.`}
          </p>
        )}
        {error && <p role="alert" className="bg-nonveg/15 px-4 py-2 text-center text-nonveg">{error}</p>}

        {requests.length > 0 && (
          <ul className="flex flex-wrap gap-3 px-4 pt-4" aria-label="Table requests">
            {requests.map((r) => (
              <li key={r.id} className="kitchen-new flex items-center gap-3 rounded-2xl border-2 border-info bg-surface px-4 py-2">
                <span className="text-xl font-bold">{requestPlace(r)}</span>
                <span className="text-lg">{r.kind === "waiter" ? "needs a waiter" : "wants the bill"}</span>
                <span className="text-sm text-muted">{minutesAgo(r.created_at, now)} min</span>
                <button
                  className="min-h-11 rounded-xl bg-info px-4 font-semibold text-white"
                  onClick={async () => {
                    setError("");
                    setRequests((l) => l.filter((x) => x.id !== r.id));
                    const { error: e } = await sb.current.from("service_requests").update({ status: "done" }).eq("id", r.id);
                    if (e) {
                      setError("Could not clear that request. Check the connection.");
                      await load();
                    }
                  }}
                >
                  Done
                </button>
              </li>
            ))}
          </ul>
        )}

        {orders === null ? (
          <p className="p-10 text-center text-xl text-muted">{offline ? "Waiting for a connection…" : "Loading orders…"}</p>
        ) : (
          <div className="grid gap-6 p-4 md:grid-cols-2">
            <section aria-label="New orders">
              <h2 className="mb-1 flex items-center justify-between gap-2 text-2xl font-bold">
                <span>New orders</span>
                <span className="rounded-full bg-brand px-3 text-lg tabular-nums text-brand-foreground">{incoming.length}</span>
              </h2>
              <p className="mb-3 text-sm text-muted">Confirm each order. It goes to the kitchen and its ticket prints.</p>
              <ul className="space-y-4">
                {incoming.slice(0, shownCount.incoming).map(renderOrder)}
                {incoming.length === 0 && <li className="rounded-2xl border border-dashed border-border p-8 text-center text-muted">No new orders</li>}
                {more("incoming", incoming.length)}
              </ul>
            </section>

            <section aria-label="Confirmed orders">
              <h2 className="mb-1 flex items-center justify-between gap-2 text-2xl font-bold">
                <span>Confirmed</span>
                <span className="rounded-full bg-gold px-3 text-lg tabular-nums text-[#1f2b25]">{confirmed.length}</span>
              </h2>
              <p className="mb-3 text-sm text-muted">Press Served (or Delivered) when it reaches the guest.</p>
              <ul className="space-y-4">
                {confirmed.slice(0, shownCount.confirmed).map(renderOrder)}
                {confirmed.length === 0 && <li className="rounded-2xl border border-dashed border-border p-8 text-center text-muted">Nothing to serve</li>}
                {more("confirmed", confirmed.length)}
              </ul>
              {served.length > 0 && (
                <>
                  <h3 className="mb-2 mt-6 text-lg font-bold text-muted">Served: payment and bill</h3>
                  <ul className="space-y-2">{served.slice(0, shownCount.served).map(renderServed)}{more("served", served.length)}</ul>
                </>
              )}
            </section>
          </div>
        )}

        {settling && (
          <SettleSheet
            order={{ id: settling.id, order_no: settling.order_no, total: Number(settling.total), place: placeLabel(settling) }}
            onClose={() => setSettling(null)}
            onSettle={(args) => {
              const id = settling.id;
              setSettling(null);
              void run(id, "settle_order", args);
            }}
          />
        )}
        {soldPanel && (
          <div ref={soldDialog} role="dialog" aria-modal="true" aria-label="Sold out dishes" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center">
            <div className="flex max-h-[85svh] w-full max-w-lg flex-col rounded-t-3xl bg-background p-5 sm:rounded-3xl">
              <div className="flex items-center justify-between gap-3">
                <h2 className="display text-2xl">Sold out and discontinued</h2>
                <button onClick={() => setSoldPanel(false)} className="min-h-11 rounded-full border border-border px-4 text-sm font-medium">Done</button>
              </div>
              <p className="mt-1 text-sm text-muted">Switch a dish off the moment it runs out. Sizes (like Small pizza) can be switched off or back on below the dish. Guests see it straight away.</p>
              <input value={dishQ} onChange={(e) => setDishQ(e.target.value)} placeholder="Search dishes" aria-label="Search dishes" className="mt-3 min-h-12 w-full rounded-xl border border-border bg-surface px-4 text-base outline-none focus:border-brand" />
              <ul className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                {dishList.map((d) => (
                  <li key={d.id}>
                    <button onClick={() => flipDish(d.id, !dishState[d.id])} role="switch" aria-checked={dishState[d.id]} className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 text-left text-base ${dishState[d.id] ? "border-nonveg bg-nonveg/10" : "border-border bg-surface"}`}>
                      <span className="font-medium">{d.name}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${dishState[d.id] ? "bg-nonveg text-white" : "bg-sand text-muted"}`}>{dishState[d.id] ? "SOLD OUT" : "Available"}</span>
                    </button>
                    {d.sizes.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5 pl-2">
                        {d.sizes.map((s) => (
                          <button key={s.id} onClick={() => flipSize(s.id, !sizeState[s.id])} role="switch" aria-checked={sizeState[s.id]} aria-label={`${d.name} ${s.name}`} className={`min-h-11 rounded-full border px-3 text-sm ${sizeState[s.id] ? "border-border text-muted" : "border-nonveg bg-nonveg/15 font-semibold text-nonveg"}`}>
                            {s.name}: {sizeState[s.id] ? "available" : "DISCONTINUED"}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
                {dishList.length === 0 && <li className="py-6 text-center text-muted">No dish matches.</li>}
              </ul>
            </div>
          </div>
        )}
      </div>
      {printing && <div className="hidden print:block"><Kot o={printing.o} printedAt={printing.at} /></div>}
    </>
  );
}
