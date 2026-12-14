import Link from "next/link";
import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { differenceLabel, type DayReport } from "@/lib/day-report";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CloseDayForm } from "./close-day-form";

export const instant = false;
export const metadata = { title: "Day close and GST" };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/** One day's money for the restaurant and the hotel, by how it was paid, with the cash count. Plus the monthly GST download. */
export default async function BillingPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  await requireStaff();
  const raw = (await searchParams).day;
  const day = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today() ? raw : today();
  const { data, error } = await (await createClient()).rpc("day_report", { p_day: day });
  if (error) throw new Error("Could not load the day's figures.");
  const r = data as DayReport;
  const rc = r.restaurant_collected;
  const hc = r.hotel_collected;
  const month = day.slice(0, 7);
  const row = (label: string, a: number, b: number, strong = false) => (
    <tr className={`border-t border-border ${strong ? "font-bold" : ""}`}><td className="py-2">{label}</td><td className="py-2 text-right tabular-nums">{formatMoney(a)}</td><td className="py-2 text-right tabular-nums">{formatMoney(b)}</td><td className="py-2 text-right tabular-nums">{formatMoney(a + b)}</td></tr>
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-4xl md:text-5xl">Day close and GST</h1>
          <p className="mt-1 text-sm text-muted">What came in, by cash, UPI and card, for the restaurant and the hotel. Count the cash drawer and record it.</p>
        </div>
        <form className="flex items-end gap-2">
          <label className="text-sm font-medium">Day<input type="date" name="day" defaultValue={day} max={today()} className="mt-1 block min-h-11 rounded-xl border border-border bg-surface px-3" /></label>
          <button className="min-h-11 rounded-full border border-border bg-surface px-4 text-sm font-medium">Show</button>
        </form>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        <p className={`${card} !p-3`}><span className="display block text-2xl tabular-nums">{formatMoney(r.expected_cash)}</span><span className="text-xs text-muted">cash expected in the drawer</span></p>
        <p className={`${card} !p-3`}><span className="display block text-2xl tabular-nums">{formatMoney(r.upi)}</span><span className="text-xs text-muted">UPI</span></p>
        <p className={`${card} !p-3`}><span className="display block text-2xl tabular-nums">{formatMoney(r.card)}</span><span className="text-xs text-muted">card</span></p>
      </div>

      <section className={`${card} mt-4 overflow-x-auto`}>
        <h2 className="display text-xl">Money received on {day}</h2>
        <table className="mt-2 w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="py-1">How</th><th className="py-1 text-right">Restaurant</th><th className="py-1 text-right">Hotel</th><th className="py-1 text-right">Total</th></tr></thead>
          <tbody>
            {row("Cash", rc.cash, hc.cash)}
            {row("UPI", rc.upi, hc.upi)}
            {row("Card", rc.card, hc.card)}
            {row("Bank transfer", 0, hc.bank)}
            {row("Received", rc.cash + rc.upi + rc.card, hc.cash + hc.upi + hc.card + hc.bank, true)}
          </tbody>
        </table>
        <ul className="mt-3 space-y-1 text-sm text-muted">
          {rc.room > 0 && <li>Restaurant bills sent to rooms: {formatMoney(rc.room)} (collected at check-out, in the hotel column then).</li>}
          {hc.company > 0 && <li>Hotel bills given on credit to companies: {formatMoney(hc.company)} (to be paid later).</li>}
          {rc.not_recorded > 0 && <li className="text-nonveg">Paid bills with no payment mode recorded: {formatMoney(rc.not_recorded)}. These were marked paid on an older screen.</li>}
          {r.restaurant_dues.unpaid_bills > 0 && <li className="text-nonveg">{r.restaurant_dues.unpaid_bills} bill{r.restaurant_dues.unpaid_bills > 1 ? "s" : ""} from this day still unpaid: {formatMoney(r.restaurant_dues.unpaid_total)}. Settle them on the kitchen screen.</li>}
          {r.restaurant_dues.cancelled_bills > 0 && <li>{r.restaurant_dues.cancelled_bills} cancelled order{r.restaurant_dues.cancelled_bills > 1 ? "s" : ""} ({formatMoney(r.restaurant_dues.cancelled_total)}).</li>}
        </ul>
      </section>

      <section className={`${card} mt-4 grid gap-4 md:grid-cols-2`}>
        <div>
          <h2 className="display text-xl">Restaurant sales</h2>
          <dl className="mt-2 grid gap-1 text-sm">
            <div className="flex justify-between"><dt>Bills</dt><dd>{r.restaurant_sales.bills}</dd></div>
            <div className="flex justify-between"><dt>Food and drinks</dt><dd>{formatMoney(r.restaurant_sales.subtotal)}</dd></div>
            <div className="flex justify-between"><dt>Discounts</dt><dd>−{formatMoney(r.restaurant_sales.discount)}</dd></div>
            <div className="flex justify-between"><dt>GST (CGST + SGST)</dt><dd>{formatMoney(r.restaurant_sales.tax)}</dd></div>
            {r.restaurant_sales.delivery > 0 && <div className="flex justify-between"><dt>Delivery charges</dt><dd>{formatMoney(r.restaurant_sales.delivery)}</dd></div>}
            <div className="flex justify-between font-bold"><dt>Total</dt><dd>{formatMoney(r.restaurant_sales.total)}</dd></div>
            <div className="flex justify-between text-muted"><dt>Of which company (B2B) bills</dt><dd>{r.restaurant_sales.b2b_bills} · {formatMoney(r.restaurant_sales.b2b_total)}</dd></div>
          </dl>
        </div>
        <div>
          <h2 className="display text-xl">Hotel invoices (check-outs)</h2>
          <dl className="mt-2 grid gap-1 text-sm">
            <div className="flex justify-between"><dt>Invoices</dt><dd>{r.hotel_sales.invoices}</dd></div>
            <div className="flex justify-between"><dt>Room rent (taxable)</dt><dd>{formatMoney(r.hotel_sales.room_taxable)}</dd></div>
            <div className="flex justify-between"><dt>GST on rooms</dt><dd>{formatMoney(r.hotel_sales.room_tax)}</dd></div>
            <div className="flex justify-between"><dt>Services (taxable)</dt><dd>{formatMoney(r.hotel_sales.service_taxable)}</dd></div>
            <div className="flex justify-between"><dt>GST on services</dt><dd>{formatMoney(r.hotel_sales.service_tax)}</dd></div>
            <div className="flex justify-between font-bold"><dt>Invoice total (with restaurant bills)</dt><dd>{formatMoney(r.hotel_sales.total)}</dd></div>
          </dl>
        </div>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Close the day</h2>
        {r.closing && (
          <p className="mt-1 text-sm">
            Closed: counted {formatMoney(r.closing.counted_cash)} against {formatMoney(r.closing.expected_cash)} expected, <b>{differenceLabel(r.closing.counted_cash, r.closing.expected_cash)}</b>
            {r.closing.note ? ` · ${r.closing.note}` : ""}. Expected now: {formatMoney(r.expected_cash)}.
          </p>
        )}
        <CloseDayForm day={day} expected={r.expected_cash} />
        <a href={`/bill/day/${day}`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">Print the day summary on the receipt printer</a>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">GST for your accountant</h2>
        <p className="mt-1 text-sm text-muted">Every tax invoice of the month (restaurant and hotel) in one spreadsheet: number, date, company GSTIN for B2B, taxable value, CGST, SGST and total. Give it to your CA for GSTR-1.</p>
        <form action="/admin/billing/export" className="mt-2 flex flex-wrap items-end gap-2">
          <label className="text-sm font-medium">Month<input type="month" name="month" defaultValue={month} className="mt-1 block min-h-11 rounded-xl border border-border bg-surface px-3" /></label>
          <button className="min-h-11 rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground">Download CSV</button>
        </form>
        <p className="mt-3 text-sm"><Link href="/admin/billing/company" prefetch={false} className="underline underline-offset-4">Company, GSTIN, bank details and terms</Link></p>
      </section>
    </>
  );
}
