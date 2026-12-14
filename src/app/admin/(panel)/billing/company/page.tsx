import Link from "next/link";
import { requireStaff } from "@/lib/admin/auth";
import { getCompany } from "@/lib/data/company";
import { createClient } from "@/lib/supabase/server";
import { CompanyForm } from "./company-form";

export const instant = false;
export const metadata = { title: "Company and bank" };

export default async function CompanyPage() {
  const staff = await requireStaff();
  const c = await getCompany(await createClient());
  return (
    <>
      <Link href="/admin/billing" prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">← Day close and GST</Link>
      <h1 className="display text-4xl">Company and bank</h1>
      <p className="mt-1 text-sm text-muted">Printed on bills, hotel invoices and quotations. The bank details appear only on quotations and are never shown on the website.{staff.role !== "owner" ? " Only the owner can change these." : ""}</p>
      <CompanyForm c={c} readOnly={staff.role !== "owner"} />
    </>
  );
}
