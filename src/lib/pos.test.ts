import { describe, expect, it } from "vitest";
import { billNo, financialYear, lineTotal, priceBill, round2, validCounter } from "./pos";

const line = (unitPrice: number, qty: number, addons: number[] = []) => ({ unitPrice, qty, addons: addons.map((price, i) => ({ id: String(i), name: "x", price })) });

describe("pos money", () => {
  it("prices a line as (price + extras) x qty", () => {
    expect(lineTotal(line(260, 2, [20, 10]))).toBe(580);
  });

  it("adds GST on top when the menu is exclusive", () => {
    // 260 + 280 + 240 + 270 + 60 + 320 = 1430; 5% = 71.50
    const lines = [line(260, 1), line(280, 1), line(240, 1), line(270, 1), line(60, 1), line(320, 1)];
    expect(priceBill(lines, { gst_percent: 5 })).toEqual({ subtotal: 1430, tax: 71.5, total: 1501.5 });
  });

  it("rounds GST to the paisa like the database", () => {
    expect(priceBill([line(99, 1)], { gst_percent: 5 })).toEqual({ subtotal: 99, tax: 4.95, total: 103.95 });
    expect(priceBill([line(33.3, 1)], { gst_percent: 5 }).tax).toBe(1.67); // 1.665 rounds up
  });

  it("keeps the price as the total when GST is inclusive", () => {
    const b = priceBill([line(105, 1)], { gst_percent: 5, inclusive: true });
    expect(b).toEqual({ subtotal: 105, tax: 5, total: 105 });
  });

  it("handles zero GST", () => {
    expect(priceBill([line(100, 3)], { gst_percent: 0 })).toEqual({ subtotal: 300, tax: 0, total: 300 });
  });

  it("round2 does not drift on common values", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
});

describe("pos numbering", () => {
  it("builds the bill number from the counter letter", () => {
    expect(billNo("A", 123)).toBe("A-000123");
    expect(validCounter("A")).toBe(true);
    expect(validCounter("a")).toBe(false);
    expect(validCounter("AB")).toBe(false);
  });

  it("uses the April to March financial year in India time", () => {
    expect(financialYear(new Date("2026-11-27T10:00:00Z"))).toBe("26-27");
    expect(financialYear(new Date("2027-03-31T20:00:00Z"))).toBe("27-28"); // 1 April 01:30 in India
    expect(financialYear(new Date("2027-03-31T10:00:00Z"))).toBe("26-27");
  });
});
