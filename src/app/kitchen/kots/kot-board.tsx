"use client";
// The kitchen's ticket screen for table orders. Tickets come two ways: from this device's own storage (a kitchen window on the
// counter laptop, no internet needed) and from the server (a kitchen tablet or PC, when the connection is up). Each ticket shows
// once. "Ready" works offline too: the press is kept and sent when the connection is back.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { KOT_CHANNEL, clearReady, getFeed, getReadyQueue, mergeTickets, queueReady, setReadyLocal, type KotTicket } from "@/lib/kot-feed";
import { PaperApply } from "@/lib/printer";
import { PrinterSettings } from "../printer-settings";
import { SmallKot } from "../small-kot";
import { listTickets, setTicketsReady } from "./actions";

const SERVER_COPY = "birch.kot.server";
const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const btn = "inline-flex min-h-12 items-center justify-center rounded-xl px-4 text-sm font-semibold transition active:scale-95 disabled:opacity-40";
const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
const place = (t: KotTicket) => (t.table ? (/^\d+$/.test(t.table) ? `Table ${t.table}` : t.table) : t.guest || "Dine in");

function readServerCopy(): KotTicket[] {
  try {
    return JSON.parse(localStorage.getItem(SERVER_COPY) ?? "[]") as KotTicket[];
  } catch {
    return [];
  }
}

export function KotBoard({ actions, lateMinutes = 20 }: { actions: ReactNode; lateMinutes?: number }) {
  const [ready, setReady] = useState(false);
  const [local, setLocal] = useState<KotTicket[]>([]);
  const [server, setServer] = useState<KotTicket[]>([]);
  const [online, setOnline] = useState(true);
  const [serverNote, setServerNote] = useState("");
  const [tab, setTab] = useState<"cooking" | "ready">("cooking");
  const [now, setNow] = useState(() => Date.now());
  const [soundOn, setSoundOn] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  const [printing, setPrinting] = useState<KotTicket[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const busy = useRef(false);

  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    [0, 0.25].forEach((delay) => {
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

  const all = useMemo(() => mergeTickets(local, server), [local, server]);

  // A new ticket: beep (if sound is on) and print it here (if this screen prints).
  useEffect(() => {
    if (!ready) return;
    const keys = new Set(all.map((t) => t.key));
    if (seen.current) {
      const fresh = all.filter((t) => !seen.current!.has(t.key) && !t.readyAt);
      if (fresh.length) {
        beep();
        if (autoPrint) setPrinting((p) => [...p, ...fresh.reverse()]);
      }
    }
    seen.current = keys;
  }, [all, ready, beep, autoPrint]);

  const readLocal = useCallback(() => setLocal(getFeed()), []);

  const pull = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    try {
      // Presses made offline go first, so the list read next already has them.
      const q = getReadyQueue();
      if (q.length) {
        const r = await withTimeout(setTicketsReady(q), 12000);
        if (r.ok) clearReady(r.keys);
      }
      const r = await withTimeout(listTickets(), 12000);
      if (r.ok) {
        setServer(r.tickets);
        setServerNote("");
        try { localStorage.setItem(SERVER_COPY, JSON.stringify(r.tickets)); } catch { /* storage full: the list still shows */ }
      } else setServerNote(r.error === "signin" ? "signin" : r.error === "missing" ? "missing" : "");
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      readLocal();
      setServer(readServerCopy());
      setOnline(navigator.onLine);
      try {
        setAutoPrint(localStorage.getItem("birch.kot.autoprint") === "1");
      } catch { /* storage blocked */ }
      setReady(true);
      void pull();
    }, 0);
    // Keep this screen working with no internet.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/pos-sw.js").then(() => navigator.serviceWorker.ready).then((reg) => {
        const urls = performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => p.startsWith("/_next/static/"));
        reg.active?.postMessage({ type: "warm", urls: [...new Set(urls)], page: "/kitchen/kots" });
      }).catch(() => {});
    }
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(KOT_CHANNEL);
      ch.onmessage = () => readLocal();
    } catch { /* old browser: the storage event below still works */ }
    const onStorage = (e: StorageEvent) => { if (e.key === "birch.kot.feed") readLocal(); };
    const up = () => { setOnline(true); void pull(); };
    const down = () => setOnline(false);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    const poll = setInterval(() => void pull(), 8000);
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearTimeout(t); ch?.close(); window.removeEventListener("storage", onStorage); window.removeEventListener("online", up); window.removeEventListener("offline", down); clearInterval(poll); clearInterval(tick); };
  }, [readLocal, pull]);

  // Print the queued tickets one print job at a time.
  useEffect(() => {
    if (!printing.length) return;
    const done = () => setPrinting([]);
    window.addEventListener("afterprint", done, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => clearTimeout(t);
  }, [printing]);

  function mark(t: KotTicket, readyNow: boolean) {
    setReadyLocal(t.key, readyNow);
    setServer((s) => s.map((x) => (x.key === t.key ? { ...x, readyAt: readyNow ? new Date().toISOString() : null } : x)));
    queueReady(t.key, readyNow);
    readLocal();
    void pull();
  }

  async function toggleSound() {
    if (!soundOn) {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      beep();
    }
    setSoundOn((v) => !v);
  }
  function toggleAutoPrint() {
    const next = !autoPrint;
    setAutoPrint(next);
    try { localStorage.setItem("birch.kot.autoprint", next ? "1" : "0"); } catch { /* storage blocked */ }
  }

  const cooking = all.filter((t) => !t.readyAt);
  const done = all.filter((t) => t.readyAt).slice(0, 40);
  const shown = tab === "cooking" ? [...cooking].reverse() : done; // cooking: oldest first, so the next dish to cook is first

  return (
    <>
      <PaperApply />
      <div className="min-h-svh bg-background print:hidden">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-espresso px-4 py-2.5 text-[#fbf6ef]">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="display mr-2 text-2xl">Kitchen display (KOT)</h1>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${online ? "bg-veg/30" : "bg-nonveg/40"}`} role="status">{online ? "Online" : "Offline · tickets from this laptop only"}</span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button onClick={() => void toggleSound()} aria-pressed={soundOn} className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium">{soundOn ? "Sound on" : "Sound off"}</button>
              <button onClick={toggleAutoPrint} aria-pressed={autoPrint} className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium">{autoPrint ? "Prints new tickets" : "Does not print"}</button>
              <PrinterSettings className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium" />
              {actions}
            </div>
          </div>
        </header>
        {serverNote === "signin" && <p role="alert" className="border-b border-nonveg/30 bg-nonveg/10 px-4 py-2 text-sm"><b>Signed out.</b> Tickets from this laptop still show. <a className="font-semibold underline" href="/admin/login?next=/kitchen/kots">Sign in again</a> to see the other devices&apos; tickets.</p>}
        {serverNote === "missing" && <p role="status" className="border-b border-border bg-gold/20 px-4 py-2 text-sm">Tickets are shown from this laptop only. The server part is not switched on yet (database update 0042).</p>}

        <div className="flex gap-2 px-4 pt-4">
          <button onClick={() => setTab("cooking")} aria-pressed={tab === "cooking"} className={`${btn} border ${tab === "cooking" ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface"}`}>Pending ({cooking.length})</button>
          <button onClick={() => setTab("ready")} aria-pressed={tab === "ready"} className={`${btn} border ${tab === "ready" ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface"}`}>Food Ready ({done.length})</button>
        </div>

        <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((t) => {
            const age = Math.max(0, Math.floor((now - Date.parse(t.at)) / 60000));
            const late = !t.readyAt && age >= lateMinutes;
            return (
              <li key={t.key} className={`flex flex-col rounded-2xl bg-surface p-4 shadow-card ${late ? "border-2 border-nonveg" : "border border-border"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="display text-3xl leading-none">{place(t)}</p>
                    <p className="mt-1 text-sm font-semibold text-muted">Dine In · KOT {t.kotNo} · {clock.format(new Date(t.at))}{t.round > 1 && <span className="ml-2 rounded-full bg-gold/30 px-2 py-0.5 text-xs font-bold text-foreground">ADD-ON {t.round - 1}</span>}</p>
                  </div>
                  <p className={`shrink-0 text-right text-2xl font-bold tabular-nums ${late ? "text-nonveg" : "text-muted"}`}>{age}<span className="text-sm font-medium"> min</span>{late && <span className="block text-xs font-bold uppercase tracking-wide">Late</span>}</p>
                </div>
                <ul className="mt-3 flex-1 divide-y divide-border">
                  {t.lines.map((l, i) => (
                    <li key={i} className="flex items-start gap-3 py-2">
                      <span className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-1.5 text-lg font-bold tabular-nums ${l.qty > 1 ? "bg-espresso text-[#fbf6ef]" : "border-2 border-espresso"}`}>{l.qty}</span>
                      <span className="min-w-0 text-base font-semibold leading-snug">
                        {l.name}{l.variant && <span className="ml-1 text-sm font-bold uppercase text-muted">{l.variant}</span>}
                        {l.addons.map((a) => <span key={a} className="block text-sm font-normal text-muted">+ {a}</span>)}
                      </span>
                    </li>
                  ))}
                </ul>
                {t.note && <p className="mt-2 rounded-xl bg-gold/20 px-3 py-2 text-sm font-semibold">Note: {t.note}</p>}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {t.readyAt
                    ? <button onClick={() => mark(t, false)} className={`${btn} border border-border`}>Back to pending</button>
                    : <button onClick={() => mark(t, true)} className={`${btn} bg-veg text-white`}>Food Ready</button>}
                  <button onClick={() => setPrinting([t])} className={`${btn} border border-border`}>Print</button>
                </div>
              </li>
            );
          })}
          {ready && !shown.length && <li className="col-span-full py-16 text-center text-muted">{tab === "cooking" ? "No pending KOT. New table orders appear here." : "No KOT marked Food Ready yet."}</li>}
        </ul>
      </div>
      {printing.length > 0 && (
        <div className="hidden print:block">
          {printing.map((t) => <SmallKot key={t.key} t={t} />)}
        </div>
      )}
    </>
  );
}
