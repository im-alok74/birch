import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { createClient } from "@/lib/supabase/server";

// Reads the signed-in session on every request, so this route is not an instant (prerendered) navigation.
export const instant = false;
export const metadata = { title: "Data and backup" };

/** Supabase's free plan holds 500 MB of database. */
const LIMIT = 500 * 1024 * 1024;
type Usage = { bytes: number; orders: number; room_bookings: number; banquet_enquiries: number; audit_log: number };
const link = "inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-5 text-sm font-semibold transition active:scale-95";
const n = (v: number) => v.toLocaleString("en-IN");

export default async function DataPage() {
  await requireStaff(["owner"]);
  const { data, error } = await (await createClient()).rpc("db_usage");
  if (error || !data) throw new Error("Could not read the storage use.");
  const u = data as unknown as Usage;
  const pct = Math.min(100, (u.bytes / LIMIT) * 100);
  const tone = pct >= 85 ? "bg-nonveg" : pct >= 60 ? "bg-gold" : "bg-veg";

  return (
    <>
      <h1 className="display text-4xl md:text-5xl">Data and backup</h1>
      <p className="mt-1 text-sm text-muted">The free Supabase plan keeps 500 MB and takes no automatic backups. Download the files below once a month and keep them on your computer or Google Drive.</p>

      <section className={`${card} mt-4`} aria-label="Storage used">
        <p className="flex items-baseline justify-between"><span className="font-semibold">Database used</span><span className="tabular-nums">{(u.bytes / 1024 / 1024).toFixed(1)} MB of 500 MB</span></p>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Database used">
          <div className={`h-full ${tone}`} style={{ width: `${Math.max(pct, 1)}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {n(u.orders)} orders · {n(u.room_bookings)} room bookings · {n(u.banquet_enquiries)} banquet enquiries · {n(u.audit_log)} audit entries.
          {pct >= 60 ? " Getting full: download the files below, then ask for the older data to be cleared." : " Plenty of room."}
        </p>
      </section>

      <section className={`${card} mt-4`} aria-label="Downloads">
        <h2 className="font-display text-2xl">Download everything</h2>
        <p className="mt-1 text-sm text-muted">Spreadsheet (CSV) files that open in Excel or Google Sheets. Each one holds every row, not only the page you are on.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className={link} href="/admin/orders/export?range=all">All orders</a>
          <a className={link} href="/admin/customers/export">All customers</a>
          <a className={link} href="/admin/hotel/export?kind=bookings">Room bookings</a>
          <a className={link} href="/admin/hotel/export?kind=enquiries">Banquet enquiries</a>
        </div>
      </section>

      <section className={`${card} mt-4`} aria-label="How long data is kept">
        <h2 className="font-display text-2xl">What is kept, and for how long</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>Orders and totals: kept for good (a year of a busy kitchen is only a few MB).</li>
          <li>Guest name, phone and address on an order: removed after 12 months. Items of an order: removed after 24 months.</li>
          <li>Room bookings and banquet enquiries: removed after 2 years.</li>
          <li>Waiter calls: 30 days. Order history events: 90 days. Audit log: 180 days.</li>
          <li>Photos live on Cloudinary, not in the database, so they do not use these 500 MB.</li>
        </ul>
      </section>
    </>
  );
}
