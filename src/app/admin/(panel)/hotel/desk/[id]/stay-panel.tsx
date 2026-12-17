"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, card, input } from "@/components/admin/ui";
import { formatMoney } from "@/lib/format";
import { GST_RATES, gstinError, round2, roomGstPercent, type RoomGstRules } from "@/lib/gst";
import { fromIndiaInput, stayTimesError, toIndiaInput } from "@/lib/stay-time";
import { createClient } from "@/lib/supabase/browser";

export type StayBill = {
  nights: number; rate: number; room_amount: number; discount: number; room_taxable: number; room_gst_percent: number; room_tax: number;
  service_amount: number; service_tax: number; food: number; taxable: number; tax: number; total: number; paid: number; balance: number;
};
type StayFields = Record<"guest_name" | "guest_phone" | "guests" | "id_proof" | "guest_address" | "company_name" | "company_gstin" | "company_address" | "expected_out" | "rate" | "discount" | "note", string>;
type Mode = "cash" | "upi" | "card" | "bank" | "company";
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const MODES: [Mode, string][] = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"], ["bank", "Bank transfer"], ["company", "Bill to company"]];

/**
 * Everything the desk does for a guest who is in (or a past stay being billed): change the rate or the dates, add a
 * charge, take a payment, edit details, check out.
 */
export function StayPanel({ id, bill, stay, charges, hasCharges, gst, backDays, times }: {
  id: string; bill: StayBill; stay: StayFields; charges: { id: string; label: string }[]; hasCharges: boolean;
  gst: RoomGstRules; backDays: number; times: { check_in_at: string; out_at: string | null };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [charge, setCharge] = useState({ description: "", qty: "1", rate: "", gst: "18", sac: "" });
  const [pay, setPay] = useState<{ mode: Mode; amount: string; note: string }>({ mode: "cash", amount: "", note: "" });
  const [out, setOut] = useState<{ mode: Mode; amount: string }>({ mode: "cash", amount: "" });
  const [edit, setEdit] = useState(stay);
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState({ rate: String(bill.rate), discount: String(bill.discount) });
  const [dates, setDates] = useState({ in: toIndiaInput(times.check_in_at), left: !!times.out_at, out: times.out_at ? toIndiaInput(times.out_at) : "" });
  const db = createClient();

  async function call(label: string, fn: string, args: Record<string, unknown>, after?: () => void) {
    setBusy(label);
    setError("");
    const { error: e } = await db.rpc(fn, args);
    setBusy("");
    if (e) return setError(e.code === "P0001" || e.code === "23514" ? e.message : "Could not save. Check the connection.");
    after?.();
    router.refresh();
  }

  const balance = round2(bill.balance);
  const newRate = Number(price.rate) || 0;
  const newRoom = Math.max(round2(newRate * bill.nights - (Number(price.discount) || 0)), 0);
  const newPct = roomGstPercent(bill.nights ? newRoom / bill.nights : 0, gst);
  const rateChanged = newRate !== Number(bill.rate) || (Number(price.discount) || 0) !== Number(bill.discount);

  function saveDates() {
    const pin = fromIndiaInput(dates.in);
    const pout = dates.left ? fromIndiaInput(dates.out) : null;
    if (dates.left && !pout) return setError("Enter when the guest left.");
    const t = stayTimesError(pin, pout, new Date(), backDays);
    if (t) return setError(t);
    void call("dates", "set_stay_times", { p_stay: id, p_in: pin, p_out: pout });
  }
  const setC = (k: keyof typeof charge) => (e: { target: { value: string } }) => setCharge((x) => ({ ...x, [k]: e.target.value }));
  const setE = (k: keyof StayFields) => (e: { target: { value: string } }) => setEdit((x) => ({ ...x, [k]: e.target.value }));

  return (
    <>
      {error && <p role="alert" className="mt-4 rounded-xl bg-nonveg/10 p-3 text-sm text-nonveg">{error}</p>}

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Room rate</h2>
        <p className="text-xs text-muted">Change the price per night if you agreed another price. The GST slab follows the new price, after the discount.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-sm font-medium">Price per night (₹)<input type="number" inputMode="decimal" min={0} step="1" value={price.rate} onChange={(e) => setPrice({ ...price, rate: e.target.value })} className={`${input} mt-1`} /></label>
          <label className="text-sm font-medium">Discount on the room nights (₹, before GST)<input type="number" inputMode="decimal" min={0} step="1" value={price.discount} onChange={(e) => setPrice({ ...price, discount: e.target.value })} className={`${input} mt-1`} /></label>
        </div>
        <p className="mt-2 text-sm">
          {bill.nights} night{bill.nights > 1 ? "s" : ""} × {formatMoney(newRate)}{Number(price.discount) > 0 ? ` − ${formatMoney(Number(price.discount))}` : ""} = {formatMoney(newRoom)} + GST {newPct}% {formatMoney(round2((newRoom * newPct) / 100))}
        </p>
        <button
          disabled={!!busy || !rateChanged || price.rate === ""}
          onClick={() => call("rate", "set_stay_rate", { p_stay: id, p_rate: newRate, p_discount: Number(price.discount) || 0 })}
          className={`${btn.primary} mt-2`}
        >
          {busy === "rate" ? "Saving…" : rateChanged ? `Change to ${formatMoney(newRate)} a night` : "Rate saved"}
        </button>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Dates</h2>
        <p className="text-xs text-muted">For a guest who came earlier than this entry, or who has already left. The invoice is dated when the guest left (at most {backDays} days back).</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-sm font-medium">Check-in date and time<input type="datetime-local" value={dates.in} onChange={(e) => setDates({ ...dates, in: e.target.value })} className={`${input} mt-1`} /></label>
          <div className="text-sm font-medium">
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={dates.left} onChange={(e) => setDates({ ...dates, left: e.target.checked })} className="h-5 w-5" />
              The guest has already left
            </label>
            {dates.left && <input type="datetime-local" aria-label="Check-out date and time" value={dates.out} onChange={(e) => setDates({ ...dates, out: e.target.value })} className={input} />}
          </div>
        </div>
        <button disabled={!!busy} onClick={saveDates} className={`${btn.ghost} mt-2`}>{busy === "dates" ? "Saving…" : "Save dates"}</button>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Add a charge</h2>
        <p className="text-xs text-muted">Laundry, extra bed, late check-out, minibar. Restaurant bills come here from the kitchen screen with &quot;To room&quot;.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-6">
          <input placeholder="What for" maxLength={120} value={charge.description} onChange={setC("description")} className={`${input} sm:col-span-2`} />
          <input type="number" min={0.01} step="0.5" placeholder="Qty" value={charge.qty} onChange={setC("qty")} className={input} aria-label="Quantity" />
          <input type="number" min={0} step="1" placeholder="Rate ₹" value={charge.rate} onChange={setC("rate")} className={input} aria-label="Rate" />
          <select value={charge.gst} onChange={setC("gst")} className={input} aria-label="GST percent">
            {GST_RATES.map((r) => <option key={r} value={r}>GST {r}%</option>)}
          </select>
          <input placeholder="SAC (optional)" inputMode="numeric" maxLength={8} value={charge.sac} onChange={setC("sac")} className={input} />
        </div>
        <button
          disabled={!!busy}
          onClick={() => call("charge", "add_folio_charge", { p_stay: id, p_description: charge.description, p_qty: Number(charge.qty), p_rate: Number(charge.rate), p_gst: Number(charge.gst), p_sac: charge.sac || null }, () => setCharge({ description: "", qty: "1", rate: "", gst: "18", sac: "" }))}
          className={`${btn.primary} mt-2`}
        >
          {busy === "charge" ? "Adding…" : "Add charge"}
        </button>
        {charges.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="min-h-11 cursor-pointer py-2">Remove a charge</summary>
            <ul className="space-y-2">
              {charges.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span>{c.label}</span>
                  <button disabled={!!busy} onClick={() => { const r = prompt(`Why remove "${c.label}"?`); if (r) void call("void", "void_folio_charge", { p_charge: c.id, p_reason: r }); }} className={btn.danger}>Remove</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="display text-xl">Take a payment or advance</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-4">
          <select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value as Mode })} className={input} aria-label="Paid by">
            {MODES.filter(([m]) => m !== "company").map(([m, l]) => <option key={m} value={m}>{l}</option>)}
          </select>
          <input type="number" step="1" placeholder="Amount ₹ (minus for a refund)" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} className={input} aria-label="Amount" />
          <input placeholder="Note (UPI ref, receipt no.)" maxLength={120} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} className={`${input} sm:col-span-2`} />
        </div>
        <button disabled={!!busy} onClick={() => call("pay", "add_folio_payment", { p_stay: id, p_mode: pay.mode, p_amount: Number(pay.amount), p_note: pay.note || null }, () => setPay({ mode: pay.mode, amount: "", note: "" }))} className={`${btn.primary} mt-2`}>
          {busy === "pay" ? "Saving…" : "Record payment"}
        </button>
      </section>

      <section className={`${card} mt-4`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="display text-xl">Guest and company details</h2>
          <button onClick={() => setEditing((x) => !x)} className={btn.ghost}>{editing ? "Close" : "Edit"}</button>
        </div>
        {!editing ? (
          <p className="mt-1 text-sm text-muted">
            {stay.company_name ? `Invoice to ${stay.company_name}${stay.company_gstin ? `, GSTIN ${stay.company_gstin}` : ""}.` : "Invoice to the guest (no company GSTIN)."}
            {Number(stay.discount) > 0 ? ` Room discount ${formatMoney(Number(stay.discount))}.` : ""}
          </p>
        ) : (
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <label className="text-sm font-medium">Guest name<input value={edit.guest_name} onChange={setE("guest_name")} maxLength={80} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">Mobile<input value={edit.guest_phone} onChange={setE("guest_phone")} maxLength={16} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">Guests<input type="number" min={1} max={12} value={edit.guests} onChange={setE("guests")} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">Expected check-out<input type="date" value={edit.expected_out} onChange={setE("expected_out")} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">ID shown<input value={edit.id_proof} onChange={setE("id_proof")} maxLength={60} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">Guest address<input value={edit.guest_address} onChange={setE("guest_address")} maxLength={200} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">Company name<input value={edit.company_name} onChange={setE("company_name")} maxLength={100} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium">
              Company GSTIN
              <input value={edit.company_gstin} onChange={(e) => setEdit((x) => ({ ...x, company_gstin: e.target.value.toUpperCase() }))} maxLength={15} className={`${input} mt-1 font-mono`} />
              {edit.company_gstin.length === 15 && <span className={`mt-1 block text-xs ${gstinError(edit.company_gstin) ? "text-nonveg" : "text-veg"}`}>{gstinError(edit.company_gstin) ?? "GSTIN looks right."}</span>}
            </label>
            <label className="text-sm font-medium md:col-span-2">Company address<input value={edit.company_address} onChange={setE("company_address")} maxLength={200} className={`${input} mt-1`} /></label>
            <label className="text-sm font-medium md:col-span-2">Note<input value={edit.note} onChange={setE("note")} maxLength={300} className={`${input} mt-1`} /></label>
            <button disabled={!!busy} onClick={() => { const g = gstinError(edit.company_gstin); if (g) return setError(g); void call("edit", "update_stay", { p_stay: id, p: { ...edit, rate: stay.rate, discount: stay.discount } }, () => setEditing(false)); }} className={`${btn.primary} md:col-span-2`}>
              {busy === "edit" ? "Saving…" : "Save details"}
            </button>
          </div>
        )}
      </section>

      <section className={`${card} mt-4 border-2 !border-brand`}>
        <h2 className="display text-xl">Check out</h2>
        <p className="mt-1 text-sm">
          {times.out_at ? <>The room nights are counted to when the guest left ({bill.nights}). The invoice will be dated {when.format(new Date(times.out_at))}. </> : <>The room nights are counted to today ({bill.nights}). </>}{balance > 0.009 ? <>Take the balance of <b>{formatMoney(balance)}</b> now.</> : balance < -0.009 ? <>The guest paid {formatMoney(-balance)} too much: record a refund (minus amount) above first.</> : "Nothing is due."}
        </p>
        {balance > 0.009 && (
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <select value={out.mode} onChange={(e) => setOut({ ...out, mode: e.target.value as Mode })} className={input} aria-label="Paid by">
              {MODES.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
            </select>
            <input type="number" step="1" placeholder={String(balance)} value={out.amount} onChange={(e) => setOut({ ...out, amount: e.target.value })} className={input} aria-label="Amount" />
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            disabled={!!busy || balance < -0.009}
            onClick={() => {
              if (!confirm(`Check ${stay.guest_name} out and issue the tax invoice${times.out_at ? ` dated ${when.format(new Date(times.out_at))}` : ""}?`)) return;
              const payments = balance > 0.009 ? [{ mode: out.mode, amount: out.amount ? Number(out.amount) : balance }] : [];
              void call("out", "check_out_guest", { p_stay: id, p_payments: payments });
            }}
            className={btn.primary}
          >
            {busy === "out" ? "Checking out…" : balance > 0.009 ? `Take ${formatMoney(out.amount ? Number(out.amount) : balance)} and check out` : "Check out"}
          </button>
          {!hasCharges && <button disabled={!!busy} onClick={() => confirm("Cancel this check-in? Use this only for a mistake: the room becomes free.") && call("cancel", "cancel_stay", { p_stay: id }, () => router.push("/admin/hotel/desk"))} className={btn.danger}>Cancel check-in</button>}
        </div>
      </section>
    </>
  );
}
