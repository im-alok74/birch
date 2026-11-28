import { describe, expect, it } from "vitest";
import { isOnScreen, KEEP_SERVED_MS, latestChange, mergeOrders } from "./kitchen-merge";

const NOW = Date.parse("2026-11-28T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const order = (id: string, status: string, over: Record<string, string> = {}) => ({ id, status, payment_status: "unpaid", placed_at: ago(10 * 60_000), updated_at: ago(60_000), ...over });

describe("isOnScreen", () => {
  it("keeps orders being worked on", () => {
    for (const s of ["received", "preparing", "ready"]) expect(isOnScreen(order("a", s), NOW)).toBe(true);
  });
  it("keeps a served order while payment is due, however long ago", () => {
    expect(isOnScreen(order("a", "served", { updated_at: ago(3 * 3600_000) }), NOW)).toBe(true);
  });
  it("drops a paid served order after 20 minutes, keeps it before", () => {
    expect(isOnScreen(order("a", "served", { payment_status: "paid", updated_at: ago(KEEP_SERVED_MS - 1000) }), NOW)).toBe(true);
    expect(isOnScreen(order("a", "served", { payment_status: "paid", updated_at: ago(KEEP_SERVED_MS + 1000) }), NOW)).toBe(false);
  });
  it("drops cancelled orders and anything older than 12 hours", () => {
    expect(isOnScreen(order("a", "cancelled"), NOW)).toBe(false);
    expect(isOnScreen(order("a", "received", { placed_at: ago(13 * 3600_000) }), NOW)).toBe(false);
  });
});

describe("mergeOrders", () => {
  it("adds a new order, replaces a changed one and drops a finished one, oldest first", () => {
    const current = [order("a", "received", { placed_at: ago(30 * 60_000) }), order("b", "preparing", { placed_at: ago(20 * 60_000) })];
    const changed = [order("b", "served", { payment_status: "paid", updated_at: ago(KEEP_SERVED_MS + 5000) }), order("c", "received", { placed_at: ago(5 * 60_000) }), order("a", "preparing", { placed_at: ago(30 * 60_000) })];
    const merged = mergeOrders(current, changed, NOW);
    expect(merged.map((o) => `${o.id}:${o.status}`)).toEqual(["a:preparing", "c:received"]);
  });
  it("does not change the list when nothing changed", () => {
    const current = [order("a", "received")];
    expect(mergeOrders(current, [], NOW)).toEqual(current);
  });
});

describe("latestChange", () => {
  it("returns the newest updated_at, or the fallback", () => {
    expect(latestChange([{ updated_at: "2026-11-28T10:00:00Z" }, { updated_at: "2026-11-28T11:00:00Z" }, {}], "2026-11-28T09:00:00Z")).toBe("2026-11-28T11:00:00Z");
    expect(latestChange([], "2026-11-28T09:00:00Z")).toBe("2026-11-28T09:00:00Z");
  });
});
