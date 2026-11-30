"use client";
// What the counter billing screen keeps on the device so it works without internet: the text-only menu, this counter's
// letter and running bill number, and the queue of finished bills not yet sent to the server.
import type { PosMenu } from "./pos-menu";
import type { PosBill } from "./pos";

const K = { menu: "birch.pos.menu", menuAt: "birch.pos.menu.at", pref: "birch.pos.pref.", etag: "birch.pos.etag", counter: "birch.pos.counter", seq: "birch.pos.seq.", queue: "birch.pos.queue", log: "birch.pos.log" };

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
export const getMenuAt = () => read<number>(K.menuAt, 0);
export const getPref = (name: string, fallback: boolean) => read<boolean>(K.pref + name, fallback);
export const setPref = (name: string, v: boolean) => write(K.pref + name, v);
export const getCounter = () => read<string>(K.counter, "");
export const setCounter = (c: string) => write(K.counter, c);

/** Fetches the menu only when it changed (ETag). Returns the menu now on the device, or null if there is none yet. */
export async function refreshMenu(): Promise<{ menu: PosMenu | null; updated: boolean; offline: boolean; authLost: boolean }> {
  const have = getMenu();
  try {
    const etag = read<string>(K.etag, "");
    // A weak connection must not hang the screen: give up after 8 seconds and keep the menu already on the device.
    const res = await fetch("/api/pos/menu", { headers: have && etag ? { "If-None-Match": etag } : {}, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.status === 401) return { menu: have, updated: false, offline: false, authLost: true };
    if (res.status === 304) {
      write(K.menuAt, Date.now());
      return { menu: have, updated: false, offline: false, authLost: false };
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return { menu: have, updated: false, offline: false, authLost: false };
    const menu = (await res.json()) as PosMenu;
    write(K.menu, menu);
    write(K.menuAt, Date.now());
    write(K.etag, res.headers.get("ETag") ?? "");
    return { menu, updated: true, offline: false, authLost: false };
  } catch {
    return { menu: have, updated: false, offline: true, authLost: false };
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

/** A cancelled bill: kept in the list with its reason, and taken off the send queue if it had not reached the server. */
export function markVoided(key: string, reason: string) {
  write(K.log, getRecent().map((b) => (b.key === key ? { ...b, voided: reason } : b)));
  markSent([key]);
}

/** The last 200 bills made on this device (sent or not), for reprints and the day's totals. */
export const getRecent = () => read<PosBill[]>(K.log, []);
export function remember(bill: PosBill) {
  write(K.log, [bill, ...getRecent()].slice(0, 200));
}
