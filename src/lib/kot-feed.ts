// Kitchen order tickets (KOT) for table orders. The counter makes a ticket each time new dishes go to the kitchen. The ticket is
// printed, kept on the device (so a kitchen window on the same laptop sees it with no internet), and queued for the server (so a
// kitchen screen on another device sees it when the connection is up). Pure helpers first, so they can be tested.
import type { PosLine } from "./pos";

export type KotLine = { name: string; variant: string | null; qty: number; addons: string[] };
export type KotTicket = {
  key: string; // made on the device; the server stores a ticket once per key
  kotNo: number; // printed number, 1, 2, 3... from the start of each day, per counter
  counter: string;
  table: string;
  guest: string;
  note: string;
  round: number; // 1 = the table's first order, 2 = first add-on, and so on
  at: string; // ISO time on the device
  lines: KotLine[];
  readyAt?: string | null; // set when the kitchen marks it ready
};

/** The dishes as the kitchen needs them: names, sizes, extras and how many. No prices. */
export const kotLines = (ls: PosLine[]): KotLine[] =>
  ls.filter((l) => !l.charge && l.qty > 0).map((l) => ({ name: l.name, variant: l.variantName, qty: l.qty, addons: l.addons.map((a) => a.name) }));

/** India's calendar day, whatever the device's clock zone: "2026-12-17". */
export const istDay = (at: Date) => new Date(at.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

/** The next KOT number: 1 at the start of each day, then one more for every ticket. */
export function nextKotNo(prev: { day: string; n: number } | null, now: Date): { day: string; n: number } {
  const day = istDay(now);
  return { day, n: prev && prev.day === day ? Math.min(prev.n + 1, 9999) : 1 };
}

/** Joins the tickets kept on this device with those read from the server: one per key, the "ready" mark from either side wins. */
export function mergeTickets(local: KotTicket[], server: KotTicket[]): KotTicket[] {
  const by = new Map<string, KotTicket>();
  for (const t of [...server, ...local]) {
    const had = by.get(t.key);
    by.set(t.key, had ? { ...had, readyAt: had.readyAt ?? t.readyAt ?? null } : t);
  }
  return [...by.values()].sort((a, b) => b.at.localeCompare(a.at));
}

// ---- Device storage (browser only) ----

const K = { feed: "birch.kot.feed", outbox: "birch.kot.outbox", seq: "birch.kot.seq." };
export const KOT_CHANNEL = "birch-kot";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Takes the next KOT number for this counter and remembers it. */
export function takeKotNo(counter: string): number {
  const next = nextKotNo(read<{ day: string; n: number } | null>(K.seq + counter, null), new Date());
  write(K.seq + counter, next);
  return next.n;
}

/** The tickets kept on this device: the last two days, at most 300. */
export function getFeed(): KotTicket[] {
  return read<KotTicket[]>(K.feed, []);
}
function setFeed(list: KotTicket[]) {
  const since = Date.now() - 2 * 24 * 3600_000;
  write(K.feed, list.filter((t) => Date.parse(t.at) > since).slice(0, 300));
}

/** Tells kitchen windows open on this device (other tabs) that the tickets changed. Works offline. */
function announce() {
  try {
    const ch = new BroadcastChannel(KOT_CHANNEL);
    ch.postMessage({ type: "changed" });
    ch.close();
  } catch {
    /* an old browser: the kitchen window still sees the change through the storage event */
  }
}

/** Keeps a new ticket on the device, queues it for the server, and tells any kitchen window here. */
export function addTicket(t: KotTicket): boolean {
  const ok = write(K.outbox, [...getKotOutbox(), t]);
  setFeed([t, ...getFeed().filter((x) => x.key !== t.key)]);
  announce();
  return ok;
}

/** Marks a ticket ready (or back to cooking) on this device. */
export function setReadyLocal(key: string, ready: boolean) {
  setFeed(getFeed().map((t) => (t.key === key ? { ...t, readyAt: ready ? new Date().toISOString() : null } : t)));
  announce();
}

export const getKotOutbox = () => read<KotTicket[]>(K.outbox, []);
export function clearSent(keys: string[]) {
  write(K.outbox, getKotOutbox().filter((t) => !keys.includes(t.key)));
}

/** The "ready" presses made while offline, sent when the connection is back. */
const RK = "birch.kot.readyq";
export const getReadyQueue = () => read<{ key: string; ready: boolean }[]>(RK, []);
export function queueReady(key: string, ready: boolean) {
  write(RK, [...getReadyQueue().filter((r) => r.key !== key), { key, ready }]);
}
export function clearReady(keys: string[]) {
  write(RK, getReadyQueue().filter((r) => !keys.includes(r.key)));
}
