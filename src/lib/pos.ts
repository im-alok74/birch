// Counter billing (POS) numbers. Pure functions, so the money can be tested and the browser works the same offline.
// The rounding and GST rule match place_order in the database: tax is rounded to the paisa, and an "inclusive" menu
// has the tax inside the price instead of on top.

export type PosAddon = { id: string; name: string; price: number };
export type PosLine = {
  key: string; // item + size + extras, so the same choice merges into one line
  itemId: string;
  name: string;
  variantId: string | null;
  variantName: string | null;
  unitPrice: number; // the dish or size price, without extras
  addons: PosAddon[];
  qty: number;
  custom?: boolean; // typed in by the cashier, not from the menu (a new item, or an MRP drink)
  was?: number; // the menu price, when the cashier changed it
  sent?: number; // how many were already sent to the kitchen on an open table
  charge?: boolean; // a service or packing charge added by the counter, not a dish (kept off the kitchen ticket)
};
export type PosTax = { gst_percent: number; inclusive?: boolean };

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** What one line costs: (dish or size price + extras) x quantity. */
export const lineTotal = (l: Pick<PosLine, "unitPrice" | "addons" | "qty">) =>
  round2((l.unitPrice + l.addons.reduce((s, a) => s + a.price, 0)) * l.qty);

/** A discount in rupees, from a typed value that is either rupees or a percentage of the subtotal. Never below 0 or above the subtotal. */
export function discountAmount(kind: "flat" | "pct", value: number, subtotal: number) {
  const raw = kind === "pct" ? (subtotal * Math.min(Math.max(value, 0), 100)) / 100 : value;
  return round2(Math.min(Math.max(raw || 0, 0), subtotal));
}

/**
 * GST is charged on what the guest actually pays for the food, so it is worked out after the discount. With roundOff, the
 * total goes to the nearest rupee (as on Petpooja) and the difference is its own "Round off" amount, between -0.50 and +0.50.
 */
export function priceBill(lines: Pick<PosLine, "unitPrice" | "addons" | "qty">[], tax: PosTax, discount = 0, roundOff = false) {
  const subtotal = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const disc = Math.min(Math.max(round2(discount), 0), subtotal);
  const net = round2(subtotal - disc);
  const pct = tax.gst_percent || 0;
  const t = tax.inclusive ? round2(net - net / (1 + pct / 100)) : round2((net * pct) / 100);
  const exact = tax.inclusive ? net : round2(net + t);
  const ro = roundOff ? round2(Math.round(exact) - exact) : 0;
  return { subtotal, discount: disc, tax: t, roundOff: ro, total: round2(exact + ro) };
}

/** India's financial year runs April to March: "26-27" for 1 Aug 2026. Uses India time whatever the device's clock zone. */
export function financialYear(at: Date) {
  const ist = new Date(at.getTime() + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth() + 1;
  const a = m >= 4 ? y : y - 1;
  return `${String(a % 100).padStart(2, "0")}-${String((a + 1) % 100).padStart(2, "0")}`;
}

/** The number printed on a counter bill: the counter's letter and a running number, e.g. A-000123. */
export const billNo = (counter: string, n: number) => `${counter}-${String(n).padStart(6, "0")}`;

export const validCounter = (c: string) => /^[A-Z]$/.test(c);

/** What is sent to the server for one finished counter bill. The server stores it exactly as printed. */
export type PosBill = {
  key: string; // idempotency key: sending the same bill twice never makes two orders
  billNo: string;
  placedAt: string; // ISO time on the device when the bill was made
  orderType: "dine_in" | "takeaway";
  table: string;
  name: string;
  pay: "cash" | "upi" | "card" | "split" | "later"; // split = part cash, part UPI; later = left to pay (a hotel guest, a tab)
  cashAmount?: number; // for a split bill
  upiAmount?: number;
  voided?: string; // the reason, when the bill was cancelled after it was made
  cashier?: string; // who made the bill, when the owner has listed cashier names
  lines: PosLine[];
  subtotal: number;
  discount?: number; // rupees off the subtotal (bills made before this existed have none)
  tax: number;
  roundOff?: number; // to the nearest rupee, already in total (bills made before this existed have none)
  total: number;
  note?: string; // for the kitchen, printed on the ticket
  edits?: string; // what the cashier changed from the menu, kept on the order for the owner
  buyer?: { name: string; gstin: string; address: string }; // a company GST (B2B) invoice
};
