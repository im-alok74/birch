"use client";
import { startTransition, useActionState } from "react";
import { btn, card, input } from "@/components/admin/ui";
import { sectionsText, type CounterConfig } from "@/lib/pos-config";
import { saveCounter, type FormState } from "./actions";

export function CounterForm({ config }: { config: CounterConfig }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveCounter, {});
  const num = (name: string, label: string, hint: string, value: number, step = "1") => (
    <label className="block text-sm font-medium">
      {label}
      <input name={name} type="number" inputMode="decimal" min={0} step={step} defaultValue={value} className={`${input} mt-1`} />
      <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>
    </label>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="space-y-5">
      <section className={`${card} grid gap-4 md:grid-cols-2`}>
        <h2 className="display text-xl md:col-span-2">Discounts</h2>
        {num("discount_limit_pct", "Discount a cashier can give (%)", "Up to this much off the food. More than this needs the manager PIN below. 100 means no limit.", config.discount_limit_pct)}
        <div className="block text-sm font-medium">
          Manager PIN {config.has_pin ? <span className="ml-1 rounded-full bg-veg/15 px-2 py-0.5 text-xs text-veg">set</span> : <span className="ml-1 rounded-full bg-sand px-2 py-0.5 text-xs text-muted">not set</span>}
          <input name="pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} placeholder={config.has_pin ? "Type a new PIN to change it" : "4 to 8 digits"} className={`${input} mt-1`} />
          <span className="mt-1 block text-xs font-normal text-muted">Without a PIN, the limit is only a reminder. The PIN is stored scrambled and is never shown again.</span>
          {config.has_pin && <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-normal"><input type="checkbox" name="clear_pin" className="h-5 w-5" />Remove the PIN</label>}
        </div>
      </section>
      <section className={`${card} grid gap-4 md:grid-cols-2`}>
        <h2 className="display text-xl md:col-span-2">Charges</h2>
        {num("service_pct", "Service charge (%)", "Added to the food on dine-in bills. The counter can switch it off for one bill. 0 means none.", config.service_pct, "0.5")}
        {num("packing", "Packing charge for takeaway (₹)", "Added to a takeaway bill. 0 means none.", config.packing)}
      </section>
      <section className={`${card} grid gap-4 md:grid-cols-2`}>
        <h2 className="display text-xl md:col-span-2">Kitchen and staff</h2>
        {num("late_minutes", "Late order alert (minutes)", "An order waiting longer than this turns red on the kitchen screen.", config.late_minutes)}
        {num("tables", "Tables on the floor", "How many tables the counter's Tables screen shows (1 to 200).", config.tables)}
        <label className="block text-sm font-medium">
          Floor sections
          <input name="sections" defaultValue={sectionsText(config.sections)} placeholder="AC 1-12, Garden 13-24, Family 25-30" className={`${input} mt-1`} />
          <span className="mt-1 block text-xs font-normal text-muted">Optional. Groups the tables on the Tables screen, as on Petpooja. A name and a range of table numbers, separated by commas.</span>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="round_off" defaultChecked={config.round_off} className="h-5 w-5" />
          Round off bills to the nearest rupee
        </label>
        <label className="block text-sm font-medium">
          Cashier names
          <input name="cashiers" defaultValue={config.cashiers.join(", ")} placeholder="Ravi, Sunita, Imran" className={`${input} mt-1`} />
          <span className="mt-1 block text-xs font-normal text-muted">Separate with commas. If you add names, the counter lets the cashier pick theirs, and the order records who made the bill. Leave empty to skip.</span>
        </label>
      </section>
      {state.error && <p role="alert" className="text-sm text-nonveg">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-veg">Saved. Counter screens pick it up the next time they are online.</p>}
      <button disabled={saving} className={`${btn.primary} w-full`}>{saving ? "Saving…" : "Save"}</button>
    </form>
  );
}
