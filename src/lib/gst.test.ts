import { describe, expect, it } from "vitest";
import { cgstSgst, changeDue, gstinError, gstinValid, priceQuote, qtyUnit, roomGstPercent, rupeesInWords, settlementError, stateOf } from "./gst";

describe("gstinValid", () => {
  it("accepts real GSTINs, in any case", () => {
    expect(gstinValid("10AAOCB1451F1Z7")).toBe(true); // Birch Multibiz Private Limited
    expect(gstinValid("27aapfu0939f1zv")).toBe(true);
  });
  it("refuses a wrong check character, a wrong shape or a typo", () => {
    expect(gstinValid("10AAOCB1451F1Z8")).toBe(false);
    expect(gstinValid("10AAOCB1451F1Y7")).toBe(false);
    expect(gstinValid("10AAOCB1451F1Z")).toBe(false);
    expect(gstinValid("10AAOCB1415F1Z7")).toBe(false);
  });
  it("lets an empty box through", () => {
    expect(gstinError("")).toBeNull();
    expect(gstinError("10AAOCB1451F1Z8")).toMatch(/not valid/);
  });
  it("names the state", () => expect(stateOf("10AAOCB1451F1Z7")).toBe("Bihar (10)"));
});

describe("roomGstPercent", () => {
  it("is 5% up to Rs 7,500 a night and 18% above", () => {
    expect(roomGstPercent(2500)).toBe(5);
    expect(roomGstPercent(7500)).toBe(5);
    expect(roomGstPercent(7500.01)).toBe(18);
  });
  it("follows the settings", () => expect(roomGstPercent(8000, { gst_slab_limit: 10000, gst_percent: 12 })).toBe(12));
});

describe("priceQuote", () => {
  // The same quotation as the database test: hall 25,000 at 18%, 250 veg plates at 450 less 10% at 5%, 4 room nights at 2,500 at 5%.
  const q = priceQuote([
    { description: "Banquet hall rent", qty: 1, rate: 25000, gst_percent: 18 },
    { description: "Veg buffet", qty: 250, rate: 450, discount_pct: 10, gst_percent: 5 },
    { description: "Room", qty: 4, rate: 2500, gst_percent: 5 },
  ]);
  it("matches the database to the paisa", () => {
    expect(q.subtotal).toBe(147500);
    expect(q.discount).toBe(11250);
    expect(q.taxable).toBe(136250);
    expect(q.tax).toBe(10062.5);
    expect(q.total).toBe(146312.5);
    expect(q.tax_breakup).toEqual([{ gst_percent: 5, taxable: 111250, tax: 5562.5 }, { gst_percent: 18, taxable: 25000, tax: 4500 }]);
  });
  it("rounds each line to the paisa", () => {
    expect(priceQuote([{ description: "x", qty: 3, rate: 33.333, gst_percent: 5 }]).lines[0].amount).toBe(100);
  });
});

describe("cgstSgst", () => {
  it("always adds up to the tax", () => {
    expect(cgstSgst(277)).toEqual({ cgst: 138.5, sgst: 138.5 });
    expect(cgstSgst(0.05)).toEqual({ cgst: 0.02, sgst: 0.03 });
  });
});

describe("settlementError", () => {
  it("accepts an exact split", () => expect(settlementError(1050, 500, 550, 0)).toBeNull());
  it("says how much is left or extra", () => {
    expect(settlementError(1050, 500, 500, 0)).toMatch(/50.00 still to collect/);
    expect(settlementError(1050, 1100, 0, 0)).toMatch(/50.00 more than the bill/);
    expect(settlementError(100, -1, 101, 0)).toMatch(/negative/);
  });
  it("works out the change", () => expect(changeDue(420, 500)).toBe(80));
});

describe("rupeesInWords", () => {
  it("writes Indian amounts", () => {
    expect(rupeesInWords(5847)).toBe("Rupees Five Thousand Eight Hundred Forty Seven Only");
    expect(rupeesInWords(146312.5)).toBe("Rupees One Lakh Forty Six Thousand Three Hundred Twelve and Fifty Paise Only");
    expect(rupeesInWords(12500000)).toBe("Rupees One Crore Twenty Five Lakh Only");
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
  });
});

describe("qtyUnit", () => {
  it("makes plain units plural", () => {
    expect(qtyUnit(4, "night")).toBe("4 nights");
    expect(qtyUnit(250, "plate")).toBe("250 plates");
    expect(qtyUnit(1, "day")).toBe("1 day");
    expect(qtyUnit(1, "lot")).toBe("1 lot");
    expect(qtyUnit(3, "lot")).toBe("3 lot");
    expect(qtyUnit(2, "")).toBe("2");
  });
});
