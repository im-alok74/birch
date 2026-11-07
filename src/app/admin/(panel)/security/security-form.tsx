"use client";
import { startTransition, useActionState } from "react";
import { btn, card } from "@/components/admin/ui";
import type { Security } from "@/lib/data/site";
import { saveSecurity } from "./actions";

type FormState = { error?: string; ok?: boolean };

const LABELS = [
  ["dine_in", "Dine-in orders", "Not needed: a waiter confirms every table order."],
  ["takeaway", "Takeaway orders", "Stops prank takeaway orders."],
  ["delivery", "Delivery orders", "Stops prank deliveries."],
  ["room", "Room requests", "Stops fake room bookings."],
  ["banquet", "Banquet enquiries", "Stops fake enquiries."],
] as const;

export function SecurityForm({ security, ready }: { security: Security; ready: boolean }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveSecurity, {});
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="space-y-5">
      <p className={`${card} text-sm ${ready ? "text-veg" : "text-gold-text"}`}>
        {ready ? "Google sign-in is switched on in Supabase. You can use the switches below." : "Google sign-in is not switched on in Supabase yet. Follow the Google setup steps in the README first; this page will not let you turn it on until it is ready."}
      </p>
      <label className={`${card} flex min-h-11 items-center gap-3 font-medium`}>
        <input type="checkbox" name="google_login" defaultChecked={security.google_login} className="h-5 w-5 accent-[var(--brand)]" />
        Offer Continue with Google to guests
      </label>
      <section className={`${card} space-y-2`}>
        <h2 className="display text-xl">Require Google sign-in for</h2>
        <p className="text-sm text-muted">Only works while the switch above is on. Staff typing an order for a guest are never asked.</p>
        {LABELS.map(([k, label, hint]) => (
          <label key={k} className="flex min-h-11 items-start gap-3 py-1">
            <input type="checkbox" name={`req_${k}`} defaultChecked={Boolean(security.require_google?.[k])} className="mt-1 h-5 w-5 accent-[var(--brand)]" />
            <span><span className="font-medium">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
          </label>
        ))}
      </section>
      {state.error && <p role="alert" className="text-sm text-nonveg">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-veg">Saved.</p>}
      <button disabled={saving} className={`${btn.primary} w-full`}>{saving ? "Saving…" : "Save"}</button>
    </form>
  );
}
