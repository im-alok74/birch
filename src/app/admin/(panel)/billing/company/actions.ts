"use server";
import { updateTag } from "next/cache";
import { assertStaff } from "@/lib/admin/auth";
import { gstinValid } from "@/lib/gst";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: boolean };
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);

/** The company name and GSTIN (public, printed on every bill), and the bank details and terms (staff only, on quotations and invoices). */
export async function saveCompany(_: FormState, form: FormData): Promise<FormState> {
  const staff = await assertStaff(["owner"]);
  const gstin = str(form, "gst_number", 15).toUpperCase();
  if (gstin && !gstinValid(gstin)) return { error: "That GSTIN is not valid. Check it on the GST certificate." };
  const ifsc = str(form, "ifsc", 11).toUpperCase();
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { error: "The IFSC should look like SBIN0001234." };
  const account = str(form, "account_no", 20);
  if (account && !/^[0-9]{6,20}$/.test(account)) return { error: "The account number should be 6 to 20 digits." };
  const upi = str(form, "upi_id", 60);
  if (upi && !/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/.test(upi)) return { error: "The UPI ID should look like birch@okaxis." };
  const days = Math.min(90, Math.max(1, Math.floor(Number(form.get("quote_valid_days")) || 15)));
  const db = await createClient();
  const { data: legal } = await db.from("settings").select("value").eq("key", "legal").maybeSingle();
  const results = await Promise.all([
    db.from("settings").upsert({ cafe_id: staff.cafeId, key: "legal", value: { ...((legal?.value as object) ?? {}), entity: str(form, "entity", 100), gst_number: gstin } }, { onConflict: "cafe_id,key" }),
    db.from("settings").upsert({
      cafe_id: staff.cafeId, key: "private_billing",
      value: {
        bank_name: str(form, "bank_name", 60), account_name: str(form, "account_name", 100), account_no: account, ifsc, branch: str(form, "branch", 60), upi_id: upi,
        quote_valid_days: days, quote_terms: str(form, "quote_terms", 2000), invoice_note: str(form, "invoice_note", 300),
      },
    }, { onConflict: "cafe_id,key" }),
  ]);
  if (results.some((r) => r.error)) return { error: "Could not save. Please try again." };
  updateTag("settings");
  return { ok: true };
}
