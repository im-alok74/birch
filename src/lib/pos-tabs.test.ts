import { describe, expect, it } from "vitest";
import type { PosLine } from "./pos";
import { markAllSent, mergeLines, splitLines, unsentLines } from "./pos-tabs";

const L = (key: string, qty: number, sent?: number, extra: Partial<PosLine> = {}): PosLine => ({ key, itemId: key, name: key, variantId: null, variantName: null, unitPrice: 100, addons: [], qty, sent, ...extra });

describe("table tabs", () => {
  it("sends only what is new to the kitchen", () => {
    const r = unsentLines([L("a", 3, 2), L("b", 1, 1), L("c", 2), L("svc", 1, 0, { charge: true })]);
    expect(r.map((l) => [l.key, l.qty])).toEqual([["a", 1], ["c", 2]]);
  });
  it("marks everything sent after a ticket", () => {
    expect(markAllSent([L("a", 3, 1)])[0].sent).toBe(3);
    expect(unsentLines(markAllSent([L("a", 3, 1)]))).toEqual([]);
  });
  it("merges two tables, adding the same dish and keeping sent counts", () => {
    const m = mergeLines([L("a", 2, 2), L("b", 1, 0)], [L("a", 1, 0), L("c", 1, 1)]);
    expect(m.map((l) => [l.key, l.qty, l.sent])).toEqual([["a", 3, 2], ["b", 1, 0], ["c", 1, 1]]);
  });
  it("splits chosen lines out", () => {
    const s = splitLines([L("a", 1), L("b", 2), L("c", 1)], new Set(["b"]));
    expect(s.kept.map((l) => l.key)).toEqual(["a", "c"]);
    expect(s.moved.map((l) => l.key)).toEqual(["b"]);
  });
});
