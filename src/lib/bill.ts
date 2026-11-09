// The customer bill: the numbers, the WhatsApp message and the link that opens WhatsApp Web with the customer's number filled in.
// Pure functions so the money lines can be tested.

export type BillItem = { name: string; variant_name: string | null; qty: number; unit_price: number | string; addons: { name: string; price: number | string }[] };
export type BillOrder = {
  order_no: number; invoice_no?: string | null; placed_at: string; order_type: "dine_in" | "takeaway" | "delivery"; place: string;
  guest_name: string | null; guest_phone: string | null; delivery_address: string | null;
  subtotal: number | string; discount: number | string; tax: number | string; delivery_charge: number | string; total: number | string;
  payment_status: string; items: BillItem[];
};
export type BillShop = { name: string; address: string; phone: string; gstin: string; fssai: string; reviewUrl?: string };

const n = (v: number | string) => Number(v);
const money = (v: number | string) => `Rs ${n(v).toFixed(2)}`;

/** What one order line costs: (dish or size price + extras) x quantity. Same rule as place_order in the database. */
export const lineAmount = (i: BillItem) => (n(i.unit_price) + i.addons.reduce((s, a) => s + n(a.price), 0)) * i.qty;

/** GST is stored as one number on the order; the bill shows it as CGST and SGST halves. SGST takes the odd paisa so the two always add up to the tax. */
export function gstSplit(tax: number | string) {
  const paise = Math.round(n(tax) * 100);
  const cgst = Math.floor(paise / 2);
  return { cgst: cgst / 100, sgst: (paise - cgst) / 100 };
}

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** The bill as plain text, for WhatsApp. */
export function billText(o: BillOrder, shop: BillShop): string {
  const L: string[] = [];
  L.push(`*${shop.name}*`);
  if (shop.address) L.push(shop.address);
  if (shop.gstin) L.push(`GSTIN: ${shop.gstin}`);
  L.push("");
  L.push(`${o.invoice_no ? `Invoice ${o.invoice_no}` : `Bill #${o.order_no}`}  |  ${when(o.placed_at)}`);
  L.push(o.place);
  if (o.guest_name) L.push(`Name: ${o.guest_name}`);
  L.push("");
  for (const i of o.items) {
    L.push(`${i.qty} x ${i.name}${i.variant_name ? ` (${i.variant_name})` : ""}  -  ${money(lineAmount(i))}`);
    for (const a of i.addons) L.push(`    + ${a.name}`);
  }
  L.push("");
  L.push(`Subtotal: ${money(o.subtotal)}`);
  if (n(o.discount) > 0) L.push(`Discount: -${money(o.discount)}`);
  if (n(o.tax) > 0) {
    const { cgst, sgst } = gstSplit(o.tax);
    L.push(`CGST: ${money(cgst)}`, `SGST: ${money(sgst)}`);
  }
  if (n(o.delivery_charge) > 0) L.push(`Delivery: ${money(o.delivery_charge)}`);
  L.push(`*Total: ${money(o.total)}*`);
  L.push(o.payment_status === "paid" ? "Paid. Thank you!" : "Payment due.");
  L.push("");
  L.push(`Thank you for choosing ${shop.name}. Visit again!`);
  if (shop.phone) L.push(`For any query: ${shop.phone}`);
  if (shop.reviewUrl) L.push(`Enjoyed your visit? Please rate us on Google: ${shop.reviewUrl}`);
  return L.join("\n");
}

/** Opens WhatsApp Web (already signed in on the billing computer) with this customer's chat and the bill typed in. Staff press Send. */
export function whatsappBillHref(phone: string | null, text: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  const local = digits.slice(-10);
  if (local.length !== 10) return null;
  return `https://web.whatsapp.com/send?phone=91${local}&text=${encodeURIComponent(text)}`;
}
