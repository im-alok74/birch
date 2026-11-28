/**
 * The kitchen screen keeps a list of the orders that matter right now. Instead of downloading that whole list on every change
 * (the free Supabase plan allows 5 GB a month), it downloads only the orders that changed since its last look and merges them in.
 */
export type Mergeable = { id: string; status: string; payment_status: string; placed_at: string; updated_at?: string };

/** Served orders stay on screen while payment is due, and for this long after, so the bill can still be printed. */
export const KEEP_SERVED_MS = 20 * 60_000;
/** Orders older than this never show on the kitchen screen. */
export const WINDOW_MS = 12 * 3600_000;
/** A new snapshot of every open order is still taken now and then, as a safety net. */
export const FULL_EVERY_MS = 15 * 60_000;
/** Look back a little before the last change seen, so an order saved a moment late is never missed. */
export const OVERLAP_MS = 60_000;

/** Whether an order belongs on the kitchen screen: still being worked on, unpaid after serving, or served only a moment ago. */
export function isOnScreen(o: Mergeable, now: number): boolean {
  if (now - Date.parse(o.placed_at) > WINDOW_MS) return false;
  if (o.status === "received" || o.status === "preparing" || o.status === "ready") return true;
  if (o.status === "served") return o.payment_status === "unpaid" || now - Date.parse(o.updated_at ?? o.placed_at) <= KEEP_SERVED_MS;
  return false; // cancelled
}

/** The current list with the changed orders merged in: new ones added, changed ones replaced, finished ones dropped. Oldest first. */
export function mergeOrders<T extends Mergeable>(current: T[], changed: T[], now: number): T[] {
  const byId = new Map(current.map((o) => [o.id, o]));
  for (const o of changed) byId.set(o.id, o);
  return [...byId.values()].filter((o) => isOnScreen(o, now)).sort((a, b) => Date.parse(a.placed_at) - Date.parse(b.placed_at));
}

/** The latest change time among some orders (an ISO string), or the fallback when there are none. */
export function latestChange(rows: { updated_at?: string }[], fallback: string): string {
  return rows.reduce((max, r) => (r.updated_at && r.updated_at > max ? r.updated_at : max), fallback);
}
