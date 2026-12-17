import { BackButton } from "@/components/back-button";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireStaff } from "@/lib/admin/auth";
import { getCompany } from "@/lib/data/company";
import { createClient } from "@/lib/supabase/server";
import { DocTools } from "../../doc-tools";
import { QuoteDoc, QuoteReceipt, type QuoteRow } from "../../quote-doc";

export const metadata = { title: "Quotation", robots: { index: false, follow: false } };

async function Quote({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const [{ data: q }, c] = await Promise.all([db.from("quotations").select("*").eq("id", id).maybeSingle(), getCompany(db)]);
  if (!q) notFound();
  return (
    <>
      <DocTools fileName={`Birch Quotation ${q.number}`}>
        <BackButton fallback={`/admin/quotations/${id}`} className="mr-auto" />
      </DocTools>
      <QuoteDoc c={c} q={q as QuoteRow} />
      <QuoteReceipt c={c} q={q as QuoteRow} />
    </>
  );
}

export default function QuotePrintPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="min-h-svh bg-[#f4f1ea] text-black print:bg-white">
      <Suspense fallback={<p className="p-4">Preparing the quotation…</p>}>
        <Quote params={params} />
      </Suspense>
    </main>
  );
}
