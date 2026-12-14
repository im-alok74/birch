import { assertStaff } from "@/lib/admin/auth";
import { csvResponse, fetchAll } from "@/lib/admin/fetch-all";
import { getSettings } from "@/lib/data/site";
import { cgstSgst, round2, stateOf } from "@/lib/gst";
import { createClient } from "@/lib/supabase/server";

const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" });

type Order = { invoice_no: string; placed_at: string; total: number | string; tax: number | string; delivery_charge: number | string; buyer_name: string | null; buyer_gstin: string | null; paid_cash: number | string; paid_upi: number | string; paid_card: number | string; paid_room: number | string };
type Stay = { invoice_no: string; checked_out_at: string; guest_name: string; company_name: string | null; company_gstin: string | null; charges: { kind: string; gst_percent: number | string; amount: number | string; tax: number | string; voided_reason: string | null }[] };

/** The GST register for one month: every restaurant and hotel tax invoice, one row per invoice and GST rate. Owner and manager only. */
export async function GET(request: Request) {
  try {
    await assertStaff();
  } catch {
    return new Response("Not allowed", { status: 403 });
  }
  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return new Response("Choose a month", { status: 400 });
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1) - 5.5 * 3600_000).toISOString();
  const to = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) - 5.5 * 3600_000).toISOString();
  const db = await createClient();
  const s = await getSettings();
  const pos = stateOf(s.legal.gst_number) || "Bihar (10)";
  const foodRate = s.tax?.gst_percent ?? 5;
  let orders: Order[];
  let stays: Stay[];
  try {
    [orders, stays] = await Promise.all([
      fetchAll<Order>((a, b) =>
        db.from("orders").select("invoice_no,placed_at,total,tax,delivery_charge,buyer_name,buyer_gstin,paid_cash,paid_upi,paid_card,paid_room")
          .eq("payment_status", "paid").neq("status", "cancelled").not("invoice_no", "is", null).gte("placed_at", from).lt("placed_at", to).order("placed_at").range(a, b)),
      fetchAll<Stay>((a, b) =>
        db.from("hotel_stays").select("invoice_no,checked_out_at,guest_name,company_name,company_gstin,charges:folio_charges(kind,gst_percent,amount,tax,voided_reason)")
          .eq("status", "checked_out").gte("checked_out_at", from).lt("checked_out_at", to).order("checked_out_at").range(a, b)),
    ]);
  } catch {
    return new Response("Could not load the invoices", { status: 500 });
  }

  const header = ["Invoice no", "Date", "Kind", "B2B or B2C", "Buyer", "Buyer GSTIN", "Place of supply", "SAC", "GST rate %", "Taxable value", "CGST", "SGST", "IGST", "Other (not taxed)", "Invoice total", "Paid by"];
  const rows: unknown[][] = [];
  for (const o of orders) {
    const tax = Number(o.tax);
    const other = Number(o.delivery_charge);
    const taxable = round2(Number(o.total) - tax - other);
    const { cgst, sgst } = cgstSgst(tax);
    const paid = [["Cash", o.paid_cash], ["UPI", o.paid_upi], ["Card", o.paid_card], ["Room", o.paid_room]].filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${Number(v).toFixed(2)}`).join("; ");
    rows.push([o.invoice_no, day.format(new Date(o.placed_at)), "Restaurant", o.buyer_gstin ? "B2B" : "B2C", o.buyer_name ?? "", o.buyer_gstin ?? "", pos, "996331", tax > 0 ? foodRate : 0, taxable.toFixed(2), cgst.toFixed(2), sgst.toFixed(2), "0.00", other.toFixed(2), Number(o.total).toFixed(2), paid || "Not recorded"]);
  }
  for (const st of stays) {
    const live = st.charges.filter((c) => !c.voided_reason && c.kind !== "food");
    const rates = [...new Set(live.map((c) => Number(c.gst_percent)))].sort((a, b) => a - b);
    // Restaurant bills sent to the room are left out: they are already in the list under their own restaurant invoice numbers.
    const invoiceTotal = round2(live.reduce((a, c) => a + Number(c.amount) + Number(c.tax), 0));
    for (const r of rates) {
      const at = live.filter((c) => Number(c.gst_percent) === r);
      const taxable = round2(at.reduce((a, c) => a + Number(c.amount), 0));
      const tax = round2(at.reduce((a, c) => a + Number(c.tax), 0));
      const { cgst, sgst } = cgstSgst(tax);
      const sac = at.some((c) => c.kind === "room") ? "996311" : "";
      rows.push([st.invoice_no, day.format(new Date(st.checked_out_at)), "Hotel", st.company_gstin ? "B2B" : "B2C", st.company_name ?? st.guest_name, st.company_gstin ?? "", pos, sac, r, taxable.toFixed(2), cgst.toFixed(2), sgst.toFixed(2), "0.00", "", invoiceTotal.toFixed(2), ""]);
    }
  }
  return csvResponse(`birch-gst-${month}.csv`, header, rows);
}
