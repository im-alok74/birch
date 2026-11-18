import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireStaff } from "@/lib/admin/auth";
import { billText, gstSplit, lineAmount, whatsappBillHref, type BillItem, type BillOrder } from "@/lib/bill";
import { getSettings } from "@/lib/data/site";
import { GOOGLE_REVIEW_URL } from "@/lib/reviews";
import { createClient } from "@/lib/supabase/server";
import { BillPrintButton } from "./print-button";
import "./bill.css";

export const metadata = { title: "Bill", robots: { index: false, follow: false } };

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const inr = (v: number | string) => Number(v).toFixed(2);
const TYPE = { dine_in: "Dine in", takeaway: "Takeaway", delivery: "Delivery" } as const;

type Row = Omit<BillOrder, "place" | "items"> & {
  table_hint: string | null; benches: { label: string } | null; order_items: BillItem[];
};

async function Bill({ params }: { params: Promise<{ id: string }> }) {
  // Waiters and managers collect payment and print the bill, so every staff role may open it.
  await requireStaff(["owner", "manager", "kitchen"]);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [{ data }, s] = await Promise.all([
    (await createClient())
      .from("orders")
      .select("order_no,invoice_no,placed_at,order_type,guest_name,guest_phone,delivery_address,table_hint,subtotal,discount,tax,delivery_charge,total,payment_status,benches(label),order_items(name,variant_name,qty,unit_price,addons)")
      .eq("id", id)
      .maybeSingle(),
    getSettings(),
  ]);
  if (!data) notFound();
  const row = data as unknown as Row;
  // The bill is printed after payment, never before: payment is taken offline (UPI QR or cash) and marked in the kitchen screen.
  if (row.payment_status !== "paid")
    return (
      <div className="mx-auto max-w-md p-6 text-center print:hidden">
        <h1 className="font-display text-3xl">Payment not received yet</h1>
        <p className="mt-2 text-muted">Take the payment, press <b>Payment received</b> on the kitchen screen, then print the bill.</p>
        <Link href="/kitchen" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#2f6b4f] px-6 text-sm font-semibold text-white">← Back to the kitchen</Link>
      </div>
    );
  const place = row.order_type === "dine_in" ? (row.benches?.label ?? (row.table_hint ? `Table ${row.table_hint}` : "Dine in")) : TYPE[row.order_type];
  const o: BillOrder = { ...row, place, items: row.order_items };
  const shop = {
    name: "Birch Restaurant",
    address: s.contact.address,
    phone: s.contact.phone,
    gstin: s.legal.gst_number,
    fssai: s.legal.fssai,
    reviewUrl: GOOGLE_REVIEW_URL,
  };
  const wa = whatsappBillHref(o.guest_phone, billText(o, shop));
  const { cgst, sgst } = gstSplit(o.tax);

  return (
    <>
      <div className="mx-auto flex max-w-md flex-wrap items-center justify-between gap-2 p-4 print:hidden">
        <Link href="/kitchen" className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">← Back to the kitchen</Link>
        <div className="flex flex-wrap gap-2">
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-[#1f7a4d] px-5 text-sm font-semibold text-white">Send bill on WhatsApp</a>
          ) : (
            <span className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm text-muted">No valid phone number for WhatsApp</span>
          )}
          <BillPrintButton />
        </div>
      </div>

      <article className="bill">
        <header className="bill-head">
          <p className="bill-brand">BIRCH</p>
          <p className="bill-sub">Rooms · Restaurant · Banquet</p>
          {shop.address && <p className="bill-small">{shop.address}</p>}
          {shop.phone && <p className="bill-small">Ph: {shop.phone}</p>}
          {shop.gstin && <p className="bill-small">GSTIN: {shop.gstin}</p>}
          {shop.fssai && <p className="bill-small">FSSAI: {shop.fssai}</p>}
        </header>

        <p className="bill-title">TAX INVOICE</p>
        <div className="bill-meta">
          <span>{o.invoice_no ? `Invoice ${o.invoice_no}` : `Bill #${o.order_no}`}</span>
          <span>{when.format(new Date(o.placed_at))}</span>
          <span>{o.place}</span>
          {o.guest_name && <span>{o.guest_name}</span>}
          {o.guest_phone && <span>{o.guest_phone}</span>}
        </div>
        {o.order_type === "delivery" && o.delivery_address && <p className="bill-small bill-addr">Deliver to: {o.delivery_address}</p>}

        <table className="bill-items">
          <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            {o.items.map((i, k) => (
              <tr key={k}>
                <td>
                  {i.name}{i.variant_name ? ` (${i.variant_name})` : ""}
                  {i.addons.map((a) => <span key={a.name} className="bill-addon">+ {a.name}</span>)}
                </td>
                <td>{i.qty}</td>
                <td>{inr(Number(i.unit_price) + i.addons.reduce((n, a) => n + Number(a.price), 0))}</td>
                <td>{inr(lineAmount(i))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="bill-sums">
          <div><dt>Subtotal</dt><dd>{inr(o.subtotal)}</dd></div>
          {Number(o.discount) > 0 && <div><dt>Discount</dt><dd>-{inr(o.discount)}</dd></div>}
          {Number(o.tax) > 0 && <div><dt>CGST</dt><dd>{inr(cgst)}</dd></div>}
          {Number(o.tax) > 0 && <div><dt>SGST</dt><dd>{inr(sgst)}</dd></div>}
          {Number(o.delivery_charge) > 0 && <div><dt>Delivery</dt><dd>{inr(o.delivery_charge)}</dd></div>}
          <div className="bill-total"><dt>TOTAL</dt><dd>Rs {inr(o.total)}</dd></div>
        </dl>
        <p className="bill-pay">{o.payment_status === "paid" ? "PAID" : "PAYMENT DUE"}</p>
        <p className="bill-foot">Thank you for choosing Birch.<br />Visit again!</p>
      </article>
    </>
  );
}

export default function BillPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="min-h-svh bg-[#f4f1ea] text-black print:bg-white">
      <Suspense fallback={<p className="p-4">Preparing the bill…</p>}>
        <Bill params={params} />
      </Suspense>
    </main>
  );
}
