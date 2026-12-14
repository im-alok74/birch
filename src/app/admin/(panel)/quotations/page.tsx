import Link from "next/link";
import { Pager } from "@/components/pager";
import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { formatMoney } from "@/lib/format";
import { pageCount, pageOf } from "@/lib/paginate";
import { createClient } from "@/lib/supabase/server";

export const instant = false;
export const metadata = { title: "Quotations" };

const SIZE = 20;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const chip: Record<string, string> = { draft: "bg-border text-muted", sent: "bg-info/15 text-info", accepted: "bg-veg/15 text-veg", declined: "bg-nonveg/10 text-nonveg" };

export default async function QuotationsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireStaff();
  const pg = pageOf((await searchParams).p, SIZE);
  const { data, count, error } = await (await createClient())
    .from("quotations")
    .select("id,number,status,client_name,client_company,subject,event_date,total,created_at,valid_until", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(pg.from, pg.to);
  if (error) throw new Error("Could not load the quotations.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-4xl md:text-5xl">Quotations</h1>
          <p className="mt-1 text-sm text-muted">Price rooms, the banquet hall and food packages with GST, then print, save as PDF or send on WhatsApp.</p>
        </div>
        <Link href="/admin/quotations/new" prefetch={false} className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground">New quotation</Link>
      </div>
      <ul className="mt-4 space-y-3">
        {data.map((q) => (
          <li key={q.id}>
            <Link href={`/admin/quotations/${q.id}`} prefetch={false} className={`${card} flex flex-wrap items-center justify-between gap-2 !p-4`}>
              <span>
                <b>{q.number}</b> · {q.client_company ? `${q.client_company} (${q.client_name})` : q.client_name}
                <span className="block text-sm text-muted">{q.subject ?? "No subject"}{q.event_date ? ` · ${q.event_date}` : ""} · made {date.format(new Date(q.created_at))}{q.valid_until && q.valid_until < today && q.status !== "accepted" ? " · expired" : ""}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">{formatMoney(Number(q.total))}</span>
                <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${chip[q.status]}`}>{q.status}</span>
              </span>
            </Link>
          </li>
        ))}
        {data.length === 0 && <li className={`${card} text-center text-muted`}>No quotations yet.</li>}
      </ul>
      <Pager page={pg.page} pages={pageCount(count ?? 0, SIZE)} path="/admin/quotations" pageKey="p" />
    </>
  );
}
