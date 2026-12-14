import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireStaff } from "@/lib/admin/auth";
import { getCompany } from "@/lib/data/company";
import { cgstSgst, round2, rupeesInWords, stateOf } from "@/lib/gst";
import { createClient } from "@/lib/supabase/server";
import { DocHead } from "../../doc-head";
import { DocTools } from "../../doc-tools";
import "../../doc.css";
import "../../[id]/bill.css";

export const metadata = { title: "Hotel invoice", robots: { index: false, follow: false } };

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
const dateTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const m = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer", company: "Billed to company (credit)" };

type Charge = { kind: "room" | "service" | "food"; description: string; sac: string | null; qty: number; rate: number; gst_percent: number; amount: number; tax: number; voided_reason: string | null; order: { invoice_no: string | null } | null };

async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const [{ data: s }, { data: ch }, { data: pays }, c] = await Promise.all([
    db.from("hotel_stays").select("*,room:hotel_rooms(number,kind)").eq("id", id).maybeSingle(),
    db.from("folio_charges").select("kind,description,sac,qty,rate,gst_percent,amount,tax,voided_reason,order:orders(invoice_no)").eq("stay_id", id).order("created_at"),
    db.from("folio_payments").select("mode,amount,created_at").eq("stay_id", id).order("created_at"),
    getCompany(db),
  ]);
  if (!s) notFound();
  if (s.status !== "checked_out" || !s.invoice_no)
    return (
      <div className="mx-auto max-w-md p-6 text-center print:hidden">
        <h1 className="font-display text-3xl">Not checked out yet</h1>
        <p className="mt-2 text-muted">The tax invoice gets its number at check-out. Check the guest out first.</p>
        <Link href={`/admin/hotel/desk/${id}`} className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#2f6b4f] px-6 text-sm font-semibold text-white">← Back to the guest</Link>
      </div>
    );
  const charges = ((ch ?? []) as unknown as Charge[]).filter((x) => !x.voided_reason).map((x) => ({ ...x, qty: Number(x.qty), rate: Number(x.rate), gst_percent: Number(x.gst_percent), amount: Number(x.amount), tax: Number(x.tax) }));
  // Room rent first, then the services, whatever order they were added in (the room line is written at check-out).
  const taxed = charges.filter((x) => x.kind !== "food").sort((a, b) => Number(b.kind === "room") - Number(a.kind === "room"));
  const food = charges.filter((x) => x.kind === "food");
  const taxable = round2(taxed.reduce((a, x) => a + x.amount, 0));
  const tax = round2(taxed.reduce((a, x) => a + x.tax, 0));
  const foodTotal = round2(food.reduce((a, x) => a + x.amount, 0));
  const total = round2(taxable + tax + foodTotal);
  const { cgst, sgst } = cgstSgst(tax);
  const b2b = !!s.company_gstin;
  const discount = Number(s.discount);

  return (
    <>
      <DocTools target="doc">
        <Link href={`/admin/hotel/desk/${id}`} className="mr-auto inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">← Back to the guest</Link>
      </DocTools>
      <article id="doc" className="doc" data-paper="a4">
        <DocHead c={c} />
        <div className="doc-title">
          <h1>TAX INVOICE</h1>
          <div className="doc-meta">
            <p>Invoice no: <b>{s.invoice_no}</b></p>
            <p>Date: {date.format(new Date(s.checked_out_at))}</p>
            <p>Place of supply: {c.state}</p>
          </div>
        </div>
        <div className="doc-parties">
          <div className="doc-box">
            <h2>Billed to</h2>
            {b2b || s.company_name ? (
              <>
                <p><b>{s.company_name}</b></p>
                {s.company_gstin && <p>GSTIN: {s.company_gstin}{stateOf(s.company_gstin) ? ` · ${stateOf(s.company_gstin)}` : ""}</p>}
                {s.company_address && <p>{s.company_address}</p>}
                <p>Guest: {s.guest_name}</p>
              </>
            ) : (
              <>
                <p><b>{s.guest_name}</b></p>
                {s.guest_address && <p>{s.guest_address}</p>}
                {s.guest_phone && <p>{s.guest_phone}</p>}
              </>
            )}
          </div>
          <div className="doc-box">
            <h2>Stay</h2>
            <p>Room <b>{s.room?.number}</b> · {s.room?.kind} · {s.guests} guest{s.guests > 1 ? "s" : ""}</p>
            <p>Check-in: {dateTime.format(new Date(s.check_in_at))}</p>
            <p>Check-out: {dateTime.format(new Date(s.checked_out_at))}</p>
            <p>{s.nights} night{s.nights > 1 ? "s" : ""}</p>
          </div>
        </div>

        <table className="doc-table">
          <thead>
            <tr><th>#</th><th>Description</th><th className="wide">SAC</th><th className="r">Qty</th><th className="r wide">Rate</th><th className="r">Taxable</th><th className="r">GST</th><th className="r">Amount</th></tr>
          </thead>
          <tbody>
            {taxed.map((x, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{x.description}{x.kind === "room" && discount > 0 && <span className="sub">After discount of Rs {m(discount)}</span>}</td>
                <td className="wide">{x.sac ?? ""}</td>
                <td className="r">{x.qty}</td>
                <td className="r wide">{m(x.rate)}</td>
                <td className="r">{m(x.amount)}</td>
                <td className="r">{x.gst_percent}%<span className="sub">{m(x.tax)}</span></td>
                <td className="r">{m(x.amount + x.tax)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {food.length > 0 && (
          <div className="doc-section">
            <h3>Restaurant bills charged to the room (GST charged on each restaurant invoice)</h3>
            <table className="doc-table">
              <tbody>
                {food.map((x, i) => <tr key={i}><td>{x.order?.invoice_no ? `Invoice ${x.order.invoice_no}` : x.description}</td><td className="r">{m(x.amount)}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}

        <div className="doc-sums">
          <div>
            <p className="doc-words">{rupeesInWords(total)}</p>
            <div className="doc-section">
              <h3>Payments received</h3>
              {(pays ?? []).map((p, i) => <p key={i}>{MODE[p.mode]} · {date.format(new Date(p.created_at))}: Rs {m(Number(p.amount))}</p>)}
            </div>
          </div>
          <dl>
            <div><dt>Taxable value</dt><dd>{m(taxable)}</dd></div>
            <div><dt>CGST</dt><dd>{m(cgst)}</dd></div>
            <div><dt>SGST</dt><dd>{m(sgst)}</dd></div>
            {foodTotal > 0 && <div><dt>Restaurant bills</dt><dd>{m(foodTotal)}</dd></div>}
            <div className="doc-grand"><dt>Total</dt><dd>Rs {m(total)}</dd></div>
            <div><dt>Balance due</dt><dd>Rs {m(round2(total - (pays ?? []).filter((p) => p.mode !== "company").reduce((a, p) => a + Number(p.amount), 0)))}</dd></div>
          </dl>
        </div>

        {c.billing.invoice_note && <p className="doc-note doc-section">{c.billing.invoice_note}</p>}
        <div className="doc-sign">
          <p>Whether tax is payable on reverse charge: No</p>
          <p className="line">For {c.legalName}<br />Authorised signatory</p>
        </div>
        <p className="doc-foot">This is a computer-generated invoice.</p>
      </article>
    </>
  );
}

export default function HotelInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="min-h-svh bg-[#f4f1ea] text-black print:bg-white">
      <Suspense fallback={<p className="p-4">Preparing the invoice…</p>}>
        <Invoice params={params} />
      </Suspense>
    </main>
  );
}
