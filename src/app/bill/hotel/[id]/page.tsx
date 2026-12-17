import { BackButton } from "@/components/back-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireStaff } from "@/lib/admin/auth";
import { getCompany } from "@/lib/data/company";
import { createClient } from "@/lib/supabase/server";
import { DocTools } from "../../doc-tools";
import { HotelInvoiceDoc, HotelInvoiceReceipt, type InvoiceCharge, type InvoiceStay } from "../../hotel-invoice-doc";

export const metadata = { title: "Hotel invoice", robots: { index: false, follow: false } };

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
  const props = { c, s: s as InvoiceStay, charges: (ch ?? []) as unknown as InvoiceCharge[], pays: pays ?? [] };
  return (
    <>
      <DocTools fileName={`Birch Invoice ${s.invoice_no}`}>
        <BackButton fallback={`/admin/hotel/desk/${id}`} className="mr-auto" />
      </DocTools>
      <HotelInvoiceDoc {...props} />
      <HotelInvoiceReceipt {...props} />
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
