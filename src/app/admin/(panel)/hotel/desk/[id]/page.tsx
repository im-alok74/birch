import { notFound } from "next/navigation";
import { z } from "zod";
import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { getSettings } from "@/lib/data/site";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { StayPanel, type StayBill } from "./stay-panel";

export const instant = false;
export const metadata = { title: "Guest bill" };

const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer", company: "Billed to company" };

export default async function StayPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const [stay, charges, payments, bill, settings] = await Promise.all([
    db.from("hotel_stays").select("*,room:hotel_rooms(number,kind)").eq("id", id).maybeSingle(),
    db.from("folio_charges").select("id,kind,description,qty,rate,gst_percent,amount,tax,voided_reason,created_at,order_id").eq("stay_id", id).order("created_at"),
    db.from("folio_payments").select("id,mode,amount,note,created_at").eq("stay_id", id).order("created_at"),
    db.rpc("stay_bill", { p_stay: id }),
    getSettings(),
  ]);
  if (!stay.data) notFound();
  if (charges.error || payments.error || bill.error) throw new Error("Could not load the guest's bill.");
  const s = stay.data as Record<string, string | number | null> & { room: { number: string; kind: string } };
  const b = bill.data as StayBill;
  const inHouse = s.status === "in_house";
  const leftAt = s.checked_out_at ?? s.out_at; // a guest who already left: out_at until the invoice is made

  return (
    <>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-4xl">Room {s.room.number} · {s.guest_name}</h1>
          <p className="mt-1 text-sm text-muted">
            {s.room.kind} · in {stamp.format(new Date(String(s.check_in_at)))}
            {leftAt ? ` · out ${stamp.format(new Date(String(leftAt)))}` : ""} · {formatMoney(Number(s.rate))} a night
            {s.guest_phone ? <> · <a className="text-brand underline" href={`tel:${s.guest_phone}`}>{s.guest_phone}</a></> : null}
          </p>
        </div>
        {s.invoice_no && (
          <a href={`/bill/hotel/${id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground">Print invoice {s.invoice_no}</a>
        )}
      </div>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">{inHouse ? "Bill so far" : "Final bill"}</h2>
        <dl className="mt-2 grid gap-1 text-sm">
          <div className="flex justify-between"><dt>Room: {b.nights} night{b.nights > 1 ? "s" : ""} × {formatMoney(b.rate)}{inHouse ? (s.out_at ? ` (to ${stamp.format(new Date(String(s.out_at)))}, when the guest left)` : " (counted to today)") : ""}</dt><dd>{formatMoney(b.room_amount)}</dd></div>
          {b.discount > 0 && <div className="flex justify-between"><dt>Discount on room</dt><dd>−{formatMoney(b.discount)}</dd></div>}
          <div className="flex justify-between"><dt>GST on room ({b.room_gst_percent}%)</dt><dd>{formatMoney(b.room_tax)}</dd></div>
          {b.service_amount > 0 && <div className="flex justify-between"><dt>Services + GST</dt><dd>{formatMoney(b.service_amount + b.service_tax)}</dd></div>}
          {b.food > 0 && <div className="flex justify-between"><dt>Restaurant bills (GST already on their invoices)</dt><dd>{formatMoney(b.food)}</dd></div>}
          <div className="mt-1 flex justify-between border-t border-border pt-1 text-base font-bold"><dt>Total</dt><dd>{formatMoney(b.total)}</dd></div>
          <div className="flex justify-between"><dt>Paid</dt><dd>{formatMoney(b.paid)}</dd></div>
          <div className={`flex justify-between text-base font-bold ${b.balance > 0.009 ? "text-nonveg" : "text-veg"}`}><dt>{b.balance >= 0 ? "Balance due" : "Paid too much (refund)"}</dt><dd>{formatMoney(Math.abs(b.balance))}</dd></div>
        </dl>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Charges</h2>
        <ul className="mt-2 divide-y divide-border text-sm">
          {charges.data.map((c) => (
            <li key={c.id} className={`flex flex-wrap justify-between gap-2 py-2 ${c.voided_reason ? "text-muted line-through" : ""}`}>
              <span>{c.description} {c.kind === "service" && <span className="text-muted">· {Number(c.qty)} × {formatMoney(Number(c.rate))} · GST {Number(c.gst_percent)}%</span>}{c.voided_reason && <span className="no-underline"> · removed: {c.voided_reason}</span>}</span>
              <span className="tabular-nums">{formatMoney(Number(c.amount) + Number(c.tax))}</span>
            </li>
          ))}
          {charges.data.length === 0 && <li className="py-2 text-muted">No extra charges yet. Room nights are added at check-out.</li>}
        </ul>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Payments</h2>
        <ul className="mt-2 divide-y divide-border text-sm">
          {payments.data.map((p) => (
            <li key={p.id} className="flex justify-between gap-2 py-2">
              <span>{MODE[p.mode]} · {stamp.format(new Date(p.created_at))}{p.note ? ` · ${p.note}` : ""}</span>
              <span className="tabular-nums">{formatMoney(Number(p.amount))}</span>
            </li>
          ))}
          {payments.data.length === 0 && <li className="py-2 text-muted">No payments yet.</li>}
        </ul>
      </section>

      {inHouse && (
        <StayPanel
          id={id}
          bill={b}
          gst={settings.rooms ?? {}}
          backDays={settings.rooms?.back_days ?? 30}
          times={{ check_in_at: String(s.check_in_at), out_at: s.out_at ? String(s.out_at) : null }}
          hasCharges={charges.data.some((c) => !c.voided_reason) || payments.data.length > 0}
          charges={charges.data.filter((c) => c.kind === "service" && !c.voided_reason).map((c) => ({ id: c.id, label: c.description }))}
          stay={{ guest_name: String(s.guest_name ?? ""), guest_phone: String(s.guest_phone ?? ""), guests: String(s.guests ?? 1), id_proof: String(s.id_proof ?? ""), guest_address: String(s.guest_address ?? ""), company_name: String(s.company_name ?? ""), company_gstin: String(s.company_gstin ?? ""), company_address: String(s.company_address ?? ""), expected_out: String(s.expected_out ?? ""), rate: String(s.rate ?? ""), discount: String(s.discount ?? "0"), note: String(s.note ?? "") }}
        />
      )}
    </>
  );
}
