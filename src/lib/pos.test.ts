import { describe, expect, it } from "vitest";
import { billNo, discountAmount, financialYear, lineTotal, priceBill, round2, validCounter } from "./pos";

const line = (unitPrice: number, qty: number, addons: number[] = []) => ({ unitPrice, qty, addons: addons.map((price, i) => ({ id: String(i), name: "x", price })) });

describe("pos money", () => {
  it("prices a line as (price + extras) x qty", () => {
    expect(lineTotal(line(260, 2, [20, 10]))).toBe(580);
  });

  it("adds GST on top when the menu is exclusive", () => {
    // 260 + 280 + 240 + 270 + 60 + 320 = 1430; 5% = 71.50
    const lines = [line(260, 1), line(280, 1), line(240, 1), line(270, 1), line(60, 1), line(320, 1)];
    expect(priceBill(lines, { gst_percent: 5 })).toEqual({ subtotal: 1430, discount: 0, tax: 71.5, roundOff: 0, total: 1501.5 });
  });

  it("rounds GST to the paisa like the database", () => {
    expect(priceBill([line(99, 1)], { gst_percent: 5 })).toEqual({ subtotal: 99, discount: 0, tax: 4.95, roundOff: 0, total: 103.95 });
    expect(priceBill([line(33.3, 1)], { gst_percent: 5 }).tax).toBe(1.67); // 1.665 rounds up
  });

  it("keeps the price as the total when GST is inclusive", () => {
    const b = priceBill([line(105, 1)], { gst_percent: 5, inclusive: true });
    expect(b).toEqual({ subtotal: 105, discount: 0, tax: 5, roundOff: 0, total: 105 });
  });

  it("handles zero GST", () => {
    expect(priceBill([line(100, 3)], { gst_percent: 0 })).toEqual({ subtotal: 300, discount: 0, tax: 0, roundOff: 0, total: 300 });
  });

  it("round2 does not drift on common values", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
});

describe("pos discount", () => {
  it("takes the discount off before GST", () => {
    // 1000 - 100 = 900; 5% of 900 = 45
    expect(priceBill([line(500, 2)], { gst_percent: 5 }, 100)).toEqual({ subtotal: 1000, discount: 100, tax: 45, roundOff: 0, total: 945 });
  });

  it("keeps an inclusive total equal to the discounted price", () => {
    expect(priceBill([line(210, 1)], { gst_percent: 5, inclusive: true }, 10)).toEqual({ subtotal: 210, discount: 10, tax: 9.52, roundOff: 0, total: 200 });
  });

  it("never discounts more than the bill", () => {
    expect(priceBill([line(100, 1)], { gst_percent: 5 }, 500)).toEqual({ subtotal: 100, discount: 100, tax: 0, roundOff: 0, total: 0 });
    expect(priceBill([line(100, 1)], { gst_percent: 5 }, -20).discount).toBe(0);
  });

  it("turns a percentage or a rupee amount into rupees", () => {
    expect(discountAmount("pct", 10, 450)).toBe(45);
    expect(discountAmount("flat", 30, 450)).toBe(30);
    expect(discountAmount("pct", 150, 450)).toBe(450);
    expect(discountAmount("flat", Number.NaN, 450)).toBe(0);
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

describe("round off", () => {
  const one = (price: number) => [{ unitPrice: price, addons: [], qty: 1 }];
  it("rounds the total to the nearest rupee and keeps the difference as its own amount", () => {
    expect(priceBill(one(197), { gst_percent: 5 }, 0, true)).toEqual({ subtotal: 197, discount: 0, tax: 9.85, roundOff: 0.15, total: 207 });
    expect(priceBill(one(99), { gst_percent: 5 }, 0, true)).toEqual({ subtotal: 99, discount: 0, tax: 4.95, roundOff: 0.05, total: 104 });
    expect(priceBill(one(102), { gst_percent: 5 }, 0, true)).toEqual({ subtotal: 102, discount: 0, tax: 5.1, roundOff: -0.1, total: 107 });
  });
  it("does nothing to a whole-rupee total or when switched off", () => {
    expect(priceBill(one(100), { gst_percent: 5 }, 0, true).roundOff).toBe(0);
    expect(priceBill(one(197), { gst_percent: 5 }).total).toBe(206.85);
  });
  it("rounds after the discount and GST", () => {
    expect(priceBill(one(500), { gst_percent: 5 }, 33, true)).toEqual({ subtotal: 500, discount: 33, tax: 23.35, roundOff: -0.35, total: 490 });
  });
});
