// GST rules shared by the hotel bill, the quotation editor and the settlement screens. Pure functions, so they can be tested,
// and kept the same as the database functions (gstin_ok, price_quote_lines, room_gst_percent, settle_order).

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const CS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A GSTIN: 2-digit state code, PAN, entity number, Z, and a check character worked out from the other 14 (mod 36). */
export function gstinValid(raw: string): boolean {
  const g = raw.trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = CS.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CS[(36 - (sum % 36)) % 36] === g[14];
}

/** "That GSTIN is not valid" or null. An empty box is fine (the guest does not want a company invoice). */
export function gstinError(raw: string): string | null {
  if (!raw.trim()) return null;
  return gstinValid(raw) ? null : "That GSTIN is not valid. Check it on the company's GST certificate.";
}

export const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi",
  "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram",
  "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
  "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
/** "Bihar (10)" from a GSTIN, or "" when the code is unknown. */
export const stateOf = (gstin: string) => (STATES[gstin.slice(0, 2)] ? `${STATES[gstin.slice(0, 2)]} (${gstin.slice(0, 2)})` : "");

/** GST is one number on a bill; an intra-state invoice shows it as CGST and SGST halves. SGST takes the odd paisa. */
export function cgstSgst(tax: number) {
  const paise = Math.round(tax * 100);
  const c = Math.floor(paise / 2);
  return { cgst: c / 100, sgst: (paise - c) / 100 };
}

export type RoomGstRules = { gst_percent?: number; gst_percent_high?: number; gst_slab_limit?: number };
/** From 22 September 2025: a room up to Rs 7,500 a night is 5% (no input tax credit), above that 18%. Settings can change all three. */
export function roomGstPercent(perNight: number, r: RoomGstRules = {}) {
  return perNight <= (r.gst_slab_limit ?? 7500) ? (r.gst_percent ?? 5) : (r.gst_percent_high ?? 18);
}

export const GST_RATES = [0, 5, 18, 40] as const;

export type QuoteLine = { description: string; sac?: string | null; qty: number; unit?: string | null; rate: number; discount_pct?: number; gst_percent: number };
export type PricedQuote = {
  lines: (QuoteLine & { amount: number })[];
  subtotal: number; discount: number; taxable: number; tax: number; total: number;
  tax_breakup: { gst_percent: number; taxable: number; tax: number }[];
};

/** Prices quotation lines: each line is qty x rate less its discount, to the paisa; GST per rate on the total at that rate. */
export function priceQuote(lines: QuoteLine[]): PricedQuote {
  let subtotal = 0;
  let discount = 0;
  const priced = lines.map((l) => {
    const gross = round2(l.qty * l.rate);
    const amount = round2((l.qty * l.rate * (100 - (l.discount_pct ?? 0))) / 100);
    subtotal += gross;
    discount += gross - amount;
    return { ...l, amount };
  });
  const groups = new Map<number, number>();
  for (const l of priced) groups.set(l.gst_percent, round2((groups.get(l.gst_percent) ?? 0) + l.amount));
  const tax_breakup = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([gst_percent, taxable]) => ({ gst_percent, taxable, tax: round2((taxable * gst_percent) / 100) }));
  const taxable = round2(tax_breakup.reduce((s, b) => s + b.taxable, 0));
  const tax = round2(tax_breakup.reduce((s, b) => s + b.tax, 0));
  return { lines: priced, subtotal: round2(subtotal), discount: round2(discount), taxable, tax, total: round2(taxable + tax), tax_breakup };
}

/** What is wrong with a settlement, or null. Cash + UPI + card must equal the bill, unless the whole bill goes to a room. */
export function settlementError(total: number, cash: number, upi: number, card: number): string | null {
  if ([cash, upi, card].some((v) => !Number.isFinite(v) || v < 0)) return "Amounts cannot be negative.";
  const diff = round2(cash + upi + card - total);
  if (Math.abs(diff) > 0.01) return diff < 0 ? `Rs ${(-diff).toFixed(2)} still to collect.` : `Rs ${diff.toFixed(2)} more than the bill. Give change from cash, and enter only the bill amount.`;
  return null;
}

/** Change to give back when the guest hands over more cash than the cash part of the bill. */
export const changeDue = (cashPart: number, handedOver: number) => round2(Math.max(0, handedOver - cashPart));

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function upTo99(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}
function upTo999(n: number) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? upTo99(r) : ""].filter(Boolean).join(" ");
}
/** An amount in words the Indian way (lakh, crore), as printed on invoices: "Rupees Five Thousand Eight Hundred Forty Seven Only". */
export function rupeesInWords(amount: number): string {
  const paise = Math.round(amount * 100);
  let r = Math.floor(paise / 100);
  const p = paise % 100;
  if (r === 0 && p === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  const crore = Math.floor(r / 10_000_000); r %= 10_000_000;
  const lakh = Math.floor(r / 100_000); r %= 100_000;
  const thousand = Math.floor(r / 1000); r %= 1000;
  if (crore) parts.push(`${upTo999(crore)} Crore`);
  if (lakh) parts.push(`${upTo99(lakh)} Lakh`);
  if (thousand) parts.push(`${upTo99(thousand)} Thousand`);
  if (r) parts.push(upTo999(r));
  const rupees = parts.length ? `Rupees ${parts.join(" ")}` : "Rupees Zero";
  return `${rupees}${p ? ` and ${upTo99(p)} Paise` : ""} Only`;
}

/** Ready-made quotation lines. SAC codes and rates are suggestions: the person making the quotation can change any of them. */
export const QUOTE_PRESETS: { label: string; line: Omit<QuoteLine, "qty" | "rate"> & { rate?: number } }[] = [
  { label: "Room per night", line: { description: "Room (per night)", sac: "996311", unit: "night", gst_percent: 5 } },
  { label: "Banquet hall rent", line: { description: "Banquet hall rent", sac: "997212", unit: "day", gst_percent: 18 } },
  { label: "Veg buffet per plate", line: { description: "Veg buffet", sac: "996334", unit: "plate", gst_percent: 5 } },
  { label: "Non-veg buffet per plate", line: { description: "Non-veg buffet", sac: "996334", unit: "plate", gst_percent: 5 } },
  { label: "Decoration", line: { description: "Decoration", sac: "", unit: "lot", gst_percent: 18 } },
  { label: "DJ and sound", line: { description: "DJ and sound", sac: "", unit: "event", gst_percent: 18 } },
];

/** "4 nights", "250 plates", "1 day": the quantity with its unit, made plural when the unit is a plain word. */
export function qtyUnit(qty: number, unit?: string | null) {
  const u = (unit ?? "").trim();
  if (!u) return String(qty);
  const plural = qty !== 1 && /^[a-z]+$/i.test(u) && !/s$/i.test(u) && !["lot", "kg", "ltr", "pax"].includes(u.toLowerCase());
  return `${qty} ${plural ? `${u}s` : u}`;
}

/** The money lines of a quotation as plain text, for WhatsApp. */
export function quoteText(q: { number: string; client_name: string; subject?: string | null; event_date?: string | null; valid_until?: string | null } & PricedQuote, shop: { name: string; phone: string }) {
  const m = (n: number) => `Rs ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const L = [`*${shop.name}*`, `Quotation ${q.number}`, `For: ${q.client_name}`];
  if (q.subject) L.push(q.subject);
  if (q.event_date) L.push(`Date: ${q.event_date}`);
  L.push("");
  for (const l of q.lines) L.push(`${l.description}: ${qtyUnit(l.qty, l.unit)} x ${m(l.rate)}${l.discount_pct ? ` less ${l.discount_pct}%` : ""} = ${m(l.amount)}`);
  L.push("", `Taxable: ${m(q.taxable)}`);
  for (const b of q.tax_breakup) if (b.tax > 0) L.push(`GST ${b.gst_percent}%: ${m(b.tax)}`);
  L.push(`*Total: ${m(q.total)}*`);
  if (q.valid_until) L.push(`Valid until ${q.valid_until}`);
  if (shop.phone) L.push("", `Questions: ${shop.phone}`);
  return L.join("\n");
}
