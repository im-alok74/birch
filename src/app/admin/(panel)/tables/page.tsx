import QRCode from "qrcode";
import { env } from "@/env";
import { requireStaff } from "@/lib/admin/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { TableList, type AdminTable } from "./table-list";

// Reads the signed-in session on every request, so this route is not an instant (prerendered) navigation.
export const instant = false;
export const metadata = { title: "Tables and QR codes" };

export default async function AdminTables() {
  await requireStaff();
  const { data, error } = await (await createClient()).from("benches").select("id,number,label,code,active").order("number");
  if (error) throw new Error("Could not load tables.");
  const tables: AdminTable[] = await Promise.all(
    data.map(async (t) => ({ ...t, qr: await QRCode.toDataURL(`${env.NEXT_PUBLIC_SITE_URL}/t/${t.code}`, { margin: 1, width: 192, errorCorrectionLevel: "M" }) })),
  );
  const scanUrl = `${env.NEXT_PUBLIC_SITE_URL}/scan`;
  const oneQr = await QRCode.toDataURL(scanUrl, { margin: 1, width: 256, errorCorrectionLevel: "M" });
  return (
    <>
      <h1 className="mb-1 display text-4xl">Tables</h1>
      <section className="mb-6 flex flex-wrap items-center gap-5 rounded-3xl border border-border bg-surface p-5 shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={oneQr} alt="QR code for the whole restaurant" width={160} height={160} className="h-40 w-40 rounded-xl bg-white p-1" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl">One QR for every table</h2>
          <p className="mt-1 text-sm text-muted">Put the same QR on all tables. Guests scan it, open the menu, add dishes, then enter their name, phone and table number when they order. Their details are saved for you under Customers.</p>
          <p className="mt-2 break-all text-xs text-muted">{scanUrl}</p>
          <Link href="/admin/print?single=1" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground">Print the restaurant QR</Link>
        </div>
      </section>
      <h2 className="mb-1 font-display text-2xl">Table-specific QR codes (optional)</h2>
      <p className="mb-4 text-sm text-muted">If you ever want a code that already knows the table, each table has its own. Print them, or make a new one if a code leaks.</p>
      {/localhost|127\.0\.0\.1/.test(env.NEXT_PUBLIC_SITE_URL) && (
        <p role="alert" className="mb-4 rounded-xl bg-nonveg/10 p-3 text-sm text-nonveg">
          These QR codes point to {env.NEXT_PUBLIC_SITE_URL}, which only works on this computer. Set NEXT_PUBLIC_SITE_URL to the real website address before printing.
        </p>
      )}
      <TableList tables={tables} siteUrl={env.NEXT_PUBLIC_SITE_URL} />
    </>
  );
}
