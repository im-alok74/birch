import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStaff } from "@/lib/admin/auth";
import { differenceLabel, type DayReport } from "@/lib/day-report";
import { createClient } from "@/lib/supabase/server";
import { BillPrintButton } from "../../[id]/print-button";
import "../../[id]/bill.css";

export const metadata = { title: "Day summary", robots: { index: false, follow: false } };
const m = (n: number) => n.toFixed(2);

/** The day's money on the 80 mm receipt printer (a "Z report"): what came in, how, and the cash count. */
async function Summary({ params }: { params: Promise<{ day: string }> }) {
  await requireStaff();
  const { day } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) notFound();
  const { data, error } = await (await createClient()).rpc("day_report", { p_day: day });
  if (error) throw new Error("Could not load the day.");
  const r = data as DayReport;
  const rc = r.restaurant_collected;
  const hc = r.hotel_collected;
  const line = (k: string, v: number | string) => <div><dt>{k}</dt><dd>{typeof v === "number" ? m(v) : v}</dd></div>;
  return (
    <>
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 p-4 print:hidden">
        <Link href={`/admin/billing?day=${day}`} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">← Day close</Link>
        <BillPrintButton />
      </div>
      <article className="bill">
        <header className="bill-head"><p className="bill-brand">BIRCH</p><p className="bill-sub">Day summary</p><p className="bill-small">{day}</p></header>
        <p className="bill-title">RESTAURANT</p>
        <dl className="bill-sums">
          {line("Bills", String(r.restaurant_sales.bills))}
          {line("Sales (with GST)", r.restaurant_sales.total)}
          {line("GST", r.restaurant_sales.tax)}
          {line("Discounts", r.restaurant_sales.discount)}
          {line("Cash", rc.cash)}
          {line("UPI", rc.upi)}
          {line("Card", rc.card)}
          {line("To rooms", rc.room)}
          {rc.not_recorded > 0 && line("Mode not recorded", rc.not_recorded)}
          {r.restaurant_dues.unpaid_bills > 0 && line(`Unpaid (${r.restaurant_dues.unpaid_bills})`, r.restaurant_dues.unpaid_total)}
        </dl>
        <p className="bill-title">HOTEL</p>
        <dl className="bill-sums">
          {line("Check-outs", String(r.hotel_sales.invoices))}
          {line("Invoices total", r.hotel_sales.total)}
          {line("GST", r.hotel_sales.room_tax + r.hotel_sales.service_tax)}
          {line("Cash", hc.cash)}
          {line("UPI", hc.upi)}
          {line("Card", hc.card)}
          {line("Bank", hc.bank)}
          {hc.company > 0 && line("Company credit", hc.company)}
        </dl>
        <dl className="bill-sums">
          <div className="bill-total"><dt>CASH</dt><dd>{m(r.expected_cash)}</dd></div>
          {line("UPI total", r.upi)}
          {line("Card total", r.card)}
          {r.closing && line("Counted", r.closing.counted_cash)}
          {r.closing && line("Difference", differenceLabel(r.closing.counted_cash, r.closing.expected_cash))}
        </dl>
        <p className="bill-foot">Printed {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date())}</p>
      </article>
    </>
  );
}

export default function DaySummaryPage({ params }: { params: Promise<{ day: string }> }) {
  return (
    <main className="min-h-svh bg-[#f4f1ea] text-black print:bg-white">
      <Suspense fallback={<p className="p-4">Preparing…</p>}>
        <Summary params={params} />
      </Suspense>
    </main>
  );
}
