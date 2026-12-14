import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSettings } from "@/lib/data/site";
import { stateOf } from "@/lib/gst";

export type Billing = {
  bank_name: string; account_name: string; account_no: string; ifsc: string; branch: string; upi_id: string;
  quote_valid_days: number; quote_terms: string; invoice_note: string;
};
export type Company = { brand: string; legalName: string; gstin: string; state: string; address: string; phone: string; email: string; fssai: string; billing: Billing };

const EMPTY: Billing = { bank_name: "", account_name: "", account_no: "", ifsc: "", branch: "", upi_id: "", quote_valid_days: 15, quote_terms: "", invoice_note: "" };

/** The business on invoices and quotations: public settings plus the staff-only bank details and terms. Call with a signed-in staff client. */
export async function getCompany(db: SupabaseClient): Promise<Company> {
  const [s, { data }] = await Promise.all([getSettings(), db.from("settings").select("value").eq("key", "private_billing").maybeSingle()]);
  return {
    brand: "BIRCH",
    legalName: s.legal.entity || "Birch Multibiz Private Limited",
    gstin: s.legal.gst_number,
    state: stateOf(s.legal.gst_number) || "Bihar (10)",
    address: s.contact.address,
    phone: s.contact.phone,
    email: s.contact.email,
    fssai: s.legal.fssai,
    billing: { ...EMPTY, ...((data?.value as Partial<Billing> | null) ?? {}) },
  };
}
