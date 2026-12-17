import { describe, expect, it } from "vitest";
import type { PosLine } from "./pos";
import { floorTables, linesSig, tableState, type Tab } from "./pos-tabs";
import { istDay, kotLines, mergeTickets, nextKotNo, type KotTicket } from "./kot-feed";

const L = (key: string, qty: number, extra: Partial<PosLine> = {}): PosLine => ({ key, itemId: key, name: key, variantId: null, variantName: null, unitPrice: 100, addons: [], qty, ...extra });
const T = (id: string, table: string, lines: PosLine[], extra: Partial<Tab> = {}): Tab => ({ id, table, name: "", note: "", lines, at: "2026-12-17T10:00:00Z", ...extra });
const K = (key: string, at: string, readyAt: string | null = null): KotTicket => ({ key, kotNo: 1, counter: "A", table: "1", guest: "", note: "", round: 1, at, lines: [], readyAt });

describe("KOT numbers", () => {
  it("start at 1 each India day and go up", () => {
    const a = nextKotNo(null, new Date("2026-12-17T04:00:00Z"));
    expect(a).toEqual({ day: "2026-12-17", n: 1 });
    expect(nextKotNo(a, new Date("2026-12-17T15:00:00Z")).n).toBe(2);
    // 19:00 UTC is 00:30 the next day in India: a new day, back to 1.
    expect(nextKotNo({ day: "2026-12-17", n: 40 }, new Date("2026-12-17T19:00:00Z"))).toEqual({ day: "2026-12-18", n: 1 });
  });
  it("uses India's date whatever the clock zone", () => {
    expect(istDay(new Date("2026-12-31T18:29:00Z"))).toBe("2026-12-31");
    expect(istDay(new Date("2026-12-31T18:31:00Z"))).toBe("2027-01-01");
  });
});

describe("KOT lines", () => {
  it("keeps names, sizes, extras and quantity, and leaves out charges", () => {
    const r = kotLines([L("a", 2, { name: "Pizza", variantName: "Large", addons: [{ id: "x", name: "Cheese", price: 30 }] }), L("svc", 1, { charge: true })]);
    expect(r).toEqual([{ name: "Pizza", variant: "Large", qty: 2, addons: ["Cheese"] }]);
  });
});

describe("kitchen screen", () => {
  it("shows each ticket once, newest first, and keeps a ready mark from either side", () => {
    const r = mergeTickets([K("k1", "2026-12-17T10:00:00Z"), K("k2", "2026-12-17T10:05:00Z", "2026-12-17T10:20:00Z")], [K("k1", "2026-12-17T10:00:00Z", "2026-12-17T10:15:00Z")]);
    expect(r.map((t) => [t.key, Boolean(t.readyAt)])).toEqual([["k2", true], ["k1", true]]);
  });
});

describe("floor", () => {
  it("shows tables 1 to 30 with their state, then orders on other names", () => {
    const billed = [L("b", 2, { sent: 2 })];
    const tabs = [T("t1", "5", [L("a", 1)]), T("t2", "9", billed, { kots: 1, bill: { no: "A-000004", key: "k", at: "", total: 200, prints: 1, sig: linesSig(billed) } }), T("t3", "12-B", [L("c", 1)]), T("t4", "3", [L("d", 1, { sent: 1 })], { kots: 1 })];
    const f = floorTables(30, tabs);
    expect(f).toHaveLength(31);
    expect(tableState(f[4].tab)).toBe("running");
    expect(tableState(f[2].tab)).toBe("kot");
    expect(tableState(f[8].tab)).toBe("billed");
    // A dish added after the bill was printed: back to a KOT table until the bill is printed again.
    expect(tableState({ ...f[8].tab!, lines: [...billed, L("e", 1)] })).toBe("kot");
    expect(tableState(f[0].tab)).toBe("free");
    expect(f[30].label).toBe("12-B");
  });
  it("never shows fewer than 1 or more than 200 tables", () => {
    expect(floorTables(0, [])).toHaveLength(1);
    expect(floorTables(500, [])).toHaveLength(200);
  });
});

describe("floor sections", () => {
  it("reads areas typed by the owner", async () => {
    const { parseSections, sectionsText } = await import("./pos-config");
    const s = parseSections("AC 1-12, Garden: 13-24\nFamily 30-25, Terrace 31, nonsense, Roof 0-3");
    expect(s).toEqual([{ name: "AC", from: 1, to: 12 }, { name: "Garden", from: 13, to: 24 }, { name: "Family", from: 25, to: 30 }, { name: "Terrace", from: 31, to: 31 }]);
    expect(sectionsText(s)).toBe("AC 1-12, Garden 13-24, Family 25-30, Terrace 31");
  });
});
