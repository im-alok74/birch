import Link from "next/link";
import { Pager } from "@/components/pager";
import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { formatMoney } from "@/lib/format";
import { pageCount, pageOf } from "@/lib/paginate";
import { createClient } from "@/lib/supabase/server";

// Reads the signed-in session on every request, so this route is not an instant (prerendered) navigation.
export const instant = false;
export const metadata = { title: "Customers" };

const SIZE = 25;
const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

type Customer = { phone: string; name: string | null; orders: number; spent: number | string; first_order: string; last_order: string };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  // Commas, brackets and wildcards are PostgREST filter syntax; a name or phone search never needs them.
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[,()*%\\"]/g, "");
  const { page, from, to } = pageOf(sp.page, SIZE);

  // One request: this page of customers and the total count together.
  let query = (await createClient()).from("customer_summary").select("phone,name,orders,spent,first_order,last_order", { count: "exact" }).order("last_order", { ascending: false }).range(from, to);
  if (q) {
    const digits = q.replace(/\D/g, "");
    query = digits.length >= 3 && /^[\d\s+-]+$/.test(q) ? query.ilike("phone", `%${digits}%`) : query.ilike("name", `%${q}%`);
  }
  const { data, error, count } = await query;
  if (error) throw new Error("Could not load the customers.");
  const total = count ?? 0;
  const rows = (data ?? []) as unknown as Customer[];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="display text-4xl md:text-5xl">Customers</h1>
        <a href={`/admin/customers/export${q ? `?q=${encodeURIComponent(q)}` : ""}`} className="inline-flex min-h-10 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold">Download CSV</a>
      </div>
      <p className="mt-1 text-sm text-muted">Everyone who has ordered, by phone number, with how often and how much. Saved automatically from each order.</p>

      <form action="/admin/customers" className="mt-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Name or phone" aria-label="Search customers by name or phone" className="min-h-11 w-full rounded-full border border-border bg-surface px-4 text-base sm:w-72" />
        <button className="min-h-11 rounded-full bg-espresso px-5 text-sm font-semibold text-[#fbf6ef] transition active:scale-95">Search</button>
        {q && <Link href="/admin/customers" prefetch={false} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand">Clear</Link>}
      </form>

      <p className="mt-3 text-sm text-muted" role="status">
        {total} {total === 1 ? "customer" : "customers"}{total > SIZE ? ` · showing ${from + 1}–${Math.min(total, from + SIZE)}` : ""}
      </p>
      <ul className={`${card} mt-2 divide-y divide-border !p-0`}>
        {rows.length === 0 && <li className="p-8 text-center text-muted">No customers yet. They appear here after their first order.</li>}
        {rows.map((c) => (
          <li key={c.phone} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.name ?? "No name"}</span>
              <a className="inline-flex min-h-11 items-center text-brand underline" href={`tel:+91${c.phone}`}>+91 {c.phone}</a>
              <span className="text-muted"> · </span>
              <a className="inline-flex min-h-11 items-center text-brand underline" href={`https://web.whatsapp.com/send?phone=91${c.phone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            </span>
            <span className="text-right tabular-nums">
              <span className="block font-medium">{formatMoney(Number(c.spent))}</span>
              <span className="block text-xs text-muted">{c.orders} {c.orders === 1 ? "order" : "orders"} · last {day.format(new Date(c.last_order))}</span>
            </span>
          </li>
        ))}
      </ul>
      <Pager page={page} pages={pageCount(total, SIZE)} path="/admin/customers" params={{ q }} />
    </>
  );
}
