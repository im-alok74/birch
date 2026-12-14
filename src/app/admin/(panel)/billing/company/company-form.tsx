"use client";
import { startTransition, useActionState } from "react";
import { btn, card, input } from "@/components/admin/ui";
import type { Company } from "@/lib/data/company";
import { saveCompany, type FormState } from "./actions";

export function CompanyForm({ c, readOnly }: { c: Company; readOnly: boolean }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveCompany, {});
  const b = c.billing;
  const text = (name: string, label: string, value: string, max: number, hint?: string, mono = false) => (
    <label className="block text-sm font-medium">
      {label}
      <input name={name} defaultValue={value} maxLength={max} disabled={readOnly} className={`${input} mt-1 ${mono ? "font-mono uppercase" : ""}`} />
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="mt-4 space-y-5">
      <section className={`${card} grid gap-4 md:grid-cols-2`}>
        <h2 className="display text-xl md:col-span-2">Company</h2>
        {text("entity", "Registered name", c.legalName, 100, "As on the GST certificate.")}
        {text("gst_number", "GSTIN", c.gstin, 15, "15 characters. The state code (10 = Bihar) decides CGST + SGST on the bills.", true)}
        <p className="text-xs text-muted md:col-span-2">Address and phone on the bills come from the restaurant&apos;s contact details: {c.address || "not set"} · {c.phone || "no phone"}.</p>
      </section>
      <section className={`${card} grid gap-4 md:grid-cols-2`}>
        <h2 className="display text-xl md:col-span-2">Bank and UPI (on quotations)</h2>
        {text("account_name", "Account name", b.account_name, 100)}
        {text("bank_name", "Bank", b.bank_name, 60)}
        {text("account_no", "Account number", b.account_no, 20)}
        {text("ifsc", "IFSC", b.ifsc, 11, undefined, true)}
        {text("branch", "Branch", b.branch, 60)}
        {text("upi_id", "UPI ID", b.upi_id, 60)}
      </section>
      <section className={`${card} grid gap-4`}>
        <h2 className="display text-xl">Quotations and invoices</h2>
        <label className="block text-sm font-medium">
          Quotation valid for (days)
          <input name="quote_valid_days" type="number" min={1} max={90} defaultValue={b.quote_valid_days} disabled={readOnly} className={`${input} mt-1 max-w-40`} />
        </label>
        <label className="block text-sm font-medium">
          Default terms on a new quotation
          <textarea name="quote_terms" defaultValue={b.quote_terms} maxLength={2000} rows={6} disabled={readOnly} className={`${input} mt-1 py-2`} />
        </label>
        {text("invoice_note", "Line at the foot of the hotel invoice", b.invoice_note, 300)}
      </section>
      {state.error && <p role="alert" className="text-sm text-nonveg">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-veg">Saved.</p>}
      {!readOnly && <button disabled={saving} className={`${btn.primary} w-full`}>{saving ? "Saving…" : "Save"}</button>}
    </form>
  );
}
