"use client";
// What the counter billing screen keeps on the device so it works without internet: the text-only menu, this counter's
// letter and running bill number, and the queue of finished bills not yet sent to the server.
import type { PosMenu } from "./pos-menu";
import type { PosBill } from "./pos";

const K = { menu: "birch.pos.menu", etag: "birch.pos.etag", counter: "birch.pos.counter", seq: "birch.pos.seq.", queue: "birch.pos.queue", log: "birch.pos.log" };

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
    return false; // storage full or blocked
  }
}

export const getMenu = () => read<PosMenu | null>(K.menu, null);
export const getCounter = () => read<string>(K.counter, "");
export const setCounter = (c: string) => write(K.counter, c);

/** Fetches the menu only when it changed (ETag). Returns the menu now on the device, or null if there is none yet. */
export async function refreshMenu(): Promise<{ menu: PosMenu | null; updated: boolean; offline: boolean }> {
  const have = getMenu();
  try {
    const etag = read<string>(K.etag, "");
    const res = await fetch("/api/pos/menu", { headers: have && etag ? { "If-None-Match": etag } : {}, cache: "no-store" });
    if (res.status === 304) return { menu: have, updated: false, offline: false };
    if (!res.ok) return { menu: have, updated: false, offline: false };
    const menu = (await res.json()) as PosMenu;
    write(K.menu, menu);
    write(K.etag, res.headers.get("ETag") ?? "");
    return { menu, updated: true, offline: false };
  } catch {
    return { menu: have, updated: false, offline: true };
  }
}

/** The next bill number for this counter. It goes up for every bill, so two bills never share a number on one device. */
export function nextSeq(counter: string): number {
  const n = read<number>(K.seq + counter, 0) + 1;
  write(K.seq + counter, n);
  return n;
}

export type Queued = PosBill & { error?: string };
export const getQueue = () => read<Queued[]>(K.queue, []);
const setQueue = (q: Queued[]) => write(K.queue, q);

export function enqueue(bill: PosBill): boolean {
  return setQueue([...getQueue(), bill]);
}
export function markSent(keys: string[]) {
  setQueue(getQueue().filter((b) => !keys.includes(b.key)));
}
export function markFailed(key: string, error: string) {
  setQueue(getQueue().map((b) => (b.key === key ? { ...b, error } : b)));
}
export function clearError(key: string) {
  setQueue(getQueue().map((b) => (b.key === key ? { ...b, error: undefined } : b)));
}

/** Bills already sent, kept briefly on the device so a reprint is possible. */
export const getRecent = () => read<PosBill[]>(K.log, []);
export function remember(bill: PosBill) {
  write(K.log, [bill, ...getRecent()].slice(0, 30));
}
