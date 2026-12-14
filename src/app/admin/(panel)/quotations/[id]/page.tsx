import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/admin/auth";
import { getCompany } from "@/lib/data/company";
import { createClient } from "@/lib/supabase/server";
import { QuoteEditor, type QuoteForm } from "./quote-editor";

export const instant = false;
export const metadata = { title: "Quotation" };

/** /admin/quotations/new makes one; /admin/quotations/<id> edits it. */
export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const db = await createClient();
  const company = await getCompany(db);
  let form: QuoteForm;
  let meta: { number: string; status: string } | null = null;
  if (id === "new") {
    form = { id: "", client_name: "", client_company: "", client_gstin: "", client_phone: "", client_email: "", client_address: "", subject: "", event_date: "", valid_until: "", notes: "", terms: company.billing.quote_terms, lines: [] };
  } else {
    if (!z.uuid().safeParse(id).success) notFound();
    const { data } = await db.from("quotations").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    meta = { number: data.number, status: data.status };
    form = {
      id: data.id, client_name: data.client_name, client_company: data.client_company ?? "", client_gstin: data.client_gstin ?? "", client_phone: data.client_phone ?? "",
      client_email: data.client_email ?? "", client_address: data.client_address ?? "", subject: data.subject ?? "", event_date: data.event_date ?? "", valid_until: data.valid_until ?? "",
      notes: data.notes ?? "", terms: data.terms ?? "",
      lines: (data.lines as QuoteForm["lines"]).map((l) => ({ ...l, sac: l.sac ?? "", unit: l.unit ?? "", discount_pct: l.discount_pct ?? 0 })),
    };
  }
  return (
    <>
      <Link href="/admin/quotations" prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">← Quotations</Link>
      <h1 className="display text-4xl">{meta ? `Quotation ${meta.number}` : "New quotation"}</h1>
      <QuoteEditor initial={form} status={meta?.status ?? null} number={meta?.number ?? ""} shop={{ name: "Birch", phone: company.phone }} />
    </>
  );
}
