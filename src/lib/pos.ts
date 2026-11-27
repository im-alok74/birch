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
};
export type PosTax = { gst_percent: number; inclusive?: boolean };

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** What one line costs: (dish or size price + extras) x quantity. */
export const lineTotal = (l: Pick<PosLine, "unitPrice" | "addons" | "qty">) =>
  round2((l.unitPrice + l.addons.reduce((s, a) => s + a.price, 0)) * l.qty);

export function priceBill(lines: Pick<PosLine, "unitPrice" | "addons" | "qty">[], tax: PosTax) {
  const subtotal = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const pct = tax.gst_percent || 0;
  if (tax.inclusive) return { subtotal, tax: round2(subtotal - subtotal / (1 + pct / 100)), total: subtotal };
  const t = round2((subtotal * pct) / 100);
  return { subtotal, tax: t, total: round2(subtotal + t) };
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
  pay: "cash" | "upi";
  lines: PosLine[];
  subtotal: number;
  tax: number;
  total: number;
};
