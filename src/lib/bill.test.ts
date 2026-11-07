import { describe, expect, it } from "vitest";
import { billText, gstSplit, lineAmount, whatsappBillHref, type BillOrder, type BillShop } from "./bill";

const shop: BillShop = { name: "Birch Restaurant", address: "Amhara, Patna", phone: "+919189491891", gstin: "10AAOCB1451F1Z7", fssai: "" };
const order: BillOrder = {
  order_no: 12, placed_at: "2026-11-07T14:30:00Z", order_type: "dine_in", place: "Table 7", guest_name: "Asha", guest_phone: "+919876543210", delivery_address: null,
  subtotal: "967.00", discount: "0", tax: "48.00", delivery_charge: "0", total: "1015.00", payment_status: "unpaid",
  items: [
    { name: "Margherita Pizza", variant_name: "Medium (6 pcs)", qty: 2, unit_price: "275.00", addons: [{ name: "Cheese Burst (Medium)", price: "180" }] },
    { name: "Plain Naan", variant_name: null, qty: 1, unit_price: "57", addons: [] },
  ],
};

describe("bill", () => {
  it("prices a line as (size + extras) x qty, and the lines add up to the subtotal", () => {
    expect(lineAmount(order.items[0])).toBe(910);
    expect(lineAmount(order.items[1])).toBe(57);
    expect(lineAmount(order.items[0]) + lineAmount(order.items[1])).toBe(Number(order.subtotal));
    expect(gstSplit("48")).toEqual({ cgst: 24, sgst: 24 });
    // 11.85 does not split evenly: the halves still add back to the tax
    const odd = gstSplit("11.85");
    expect(odd).toEqual({ cgst: 5.92, sgst: 5.93 });
    expect(Math.round((odd.cgst + odd.sgst) * 100)).toBe(1185);
  });

  it("writes the bill text with GST halves, the total and the shop GSTIN", () => {
    const t = billText(order, shop);
    expect(t).toContain("GSTIN: 10AAOCB1451F1Z7");
    expect(t).toContain("2 x Margherita Pizza (Medium (6 pcs))  -  Rs 910.00");
    expect(t).toContain("CGST: Rs 24.00");
    expect(t).toContain("*Total: Rs 1015.00*");
    expect(t).toContain("Payment due.");
  });

  it("opens WhatsApp Web on the customer's number, and gives nothing for a bad number", () => {
    const href = whatsappBillHref("+919876543210", "Hi & bye");
    expect(href).toBe("https://web.whatsapp.com/send?phone=919876543210&text=Hi%20%26%20bye");
    expect(whatsappBillHref("12345", "x")).toBeNull();
    expect(whatsappBillHref(null, "x")).toBeNull();
  });
});
