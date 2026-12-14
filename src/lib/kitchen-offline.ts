"use client";
// What the kitchen screen keeps on the device so it still opens and works with no internet: the last orders it saw, and the
// button presses (confirm, served, payment received) made while offline, which are sent when the connection comes back.
const K = { snap: "birch.kitchen.snap", outbox: "birch.kitchen.outbox" };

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
  } catch {
    /* storage full or blocked: the screen still works online */
  }
}

export type Snapshot<O, R> = { orders: O[]; requests: R[]; at: number };
export const readSnap = <O, R>() => read<Snapshot<O, R> | null>(K.snap, null);
export const writeSnap = <O, R>(orders: O[], requests: R[]) => write(K.snap, { orders, requests, at: Date.now() });

export type Queued = { qid: string; id: string; fn: string; args: Record<string, string | number | boolean>; printed: boolean };
export const getOutbox = () => read<Queued[]>(K.outbox, []);
export function enqueue(a: Omit<Queued, "qid">) {
  write(K.outbox, [...getOutbox(), { ...a, qid: crypto.randomUUID() }]);
}
export function dequeue(qid: string) {
  write(K.outbox, getOutbox().filter((a) => a.qid !== qid));
}
