"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, card, input } from "@/components/admin/ui";
import { formatMoney } from "@/lib/format";
import { GST_RATES, gstinError, priceQuote, QUOTE_PRESETS, quoteText } from "@/lib/gst";
import { createClient } from "@/lib/supabase/browser";

type Line = { description: string; sac: string; qty: number; unit: string; rate: number; discount_pct: number; gst_percent: number };
export type QuoteForm = {
  id: string; client_name: string; client_company: string; client_gstin: string; client_phone: string; client_email: string; client_address: string;
  subject: string; event_date: string; valid_until: string; notes: string; terms: string; lines: Line[];
};
const STATUSES = [["draft", "Draft"], ["sent", "Sent"], ["accepted", "Accepted"], ["declined", "Declined"]] as const;

/** The quotation editor: client, lines with live GST totals, terms. Saving numbers it (BIRCH/QT/2026/001) on the server. */
export function QuoteEditor({ initial, status, number, shop }: { initial: QuoteForm; status: string | null; number: string; shop: { name: string; phone: string } }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const priced = priceQuote(f.lines.map((l) => ({ ...l, qty: Number(l.qty) || 0, rate: Number(l.rate) || 0, discount_pct: Number(l.discount_pct) || 0 })));
  const set = (k: keyof Omit<QuoteForm, "lines">) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setLine = (i: number, patch: Partial<Line>) => setF((x) => ({ ...x, lines: x.lines.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));
  const addLine = (l?: Partial<Line>) => setF((x) => ({ ...x, lines: [...x.lines, { description: "", sac: "", qty: 1, unit: "", rate: 0, discount_pct: 0, gst_percent: 18, ...l }] }));
  const move = (i: number, d: -1 | 1) => setF((x) => { const l = [...x.lines]; const j = i + d; if (j < 0 || j >= l.length) return x; [l[i], l[j]] = [l[j], l[i]]; return { ...x, lines: l }; });

  async function save() {
    setError("");
    setSaved("");
    if (f.client_name.trim().length < 2) return setError("Enter the client's name.");
    const g = gstinError(f.client_gstin);
    if (g) return setError(g);
    if (f.lines.length === 0) return setError("Add at least one line.");
    if (f.lines.some((l) => !l.description.trim() || !(Number(l.qty) > 0))) return setError("Every line needs a description and a quantity.");
    setBusy(true);
    const { data, error: e } = await createClient().rpc("save_quotation", { p: { ...f, client_gstin: f.client_gstin.toUpperCase() } });
    setBusy(false);
    if (e) return setError(e.code === "P0001" || e.code === "23514" ? e.message : "Could not save. Check the connection.");
    const r = data as { id: string; number: string };
    setSaved(`Saved as ${r.number}.`);
    if (!f.id) router.replace(`/admin/quotations/${r.id}`);
    else router.refresh();
  }

  async function setStatus(s: string) {
    const { error: e } = await createClient().rpc("set_quotation_status", { p_id: f.id, p_status: s });
    if (e) return setError("Could not change the status.");
    router.refresh();
  }

  const wa = (() => {
    const digits = f.client_phone.replace(/\D/g, "").slice(-10);
    if (!f.id || digits.length !== 10) return null;
    const text = quoteText({ number, client_name: f.client_name, subject: f.subject, event_date: f.event_date, valid_until: f.valid_until, ...priced }, shop);
    return `https://web.whatsapp.com/send?phone=91${digits}&text=${encodeURIComponent(text)}`;
  })();

  return (
    <div className="mt-4 space-y-4">
      {f.id && (
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/bill/quote/${f.id}`} target="_blank" rel="noopener noreferrer" className={btn.primary}>Print or save as PDF</a>
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={btn.ghost}>Send summary on WhatsApp</a>}
          <span className="ml-auto text-sm text-muted">Status:</span>
          {STATUSES.map(([s, l]) => (
            <button key={s} onClick={() => setStatus(s)} aria-pressed={status === s} className={`min-h-11 rounded-full border px-4 text-sm font-medium ${status === s ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface"}`}>{l}</button>
          ))}
        </div>
      )}

      <section className={`${card} grid gap-3 md:grid-cols-2`}>
        <h2 className="display text-xl md:col-span-2">Client</h2>
        <label className="text-sm font-medium">Name<input value={f.client_name} onChange={set("client_name")} maxLength={100} className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium">Company (optional)<input value={f.client_company} onChange={set("client_company")} maxLength={100} className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium">
          GSTIN (optional)
          <input value={f.client_gstin} onChange={(e) => setF((x) => ({ ...x, client_gstin: e.target.value.toUpperCase() }))} maxLength={15} className={`${input} mt-1 font-mono`} />
          {f.client_gstin.length === 15 && <span className={`mt-1 block text-xs ${gstinError(f.client_gstin) ? "text-nonveg" : "text-veg"}`}>{gstinError(f.client_gstin) ?? "GSTIN looks right."}</span>}
        </label>
        <label className="text-sm font-medium">Mobile<input value={f.client_phone} onChange={set("client_phone")} maxLength={16} inputMode="tel" className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium">Email<input type="email" value={f.client_email} onChange={set("client_email")} maxLength={120} className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium">Address<input value={f.client_address} onChange={set("client_address")} maxLength={200} className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium md:col-span-2">Subject<input value={f.subject} onChange={set("subject")} maxLength={120} placeholder="Wedding reception, 250 guests" className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium">Event or stay date<input type="date" value={f.event_date} onChange={set("event_date")} className={`${input} mt-1`} /></label>
        <label className="text-sm font-medium">Valid until<input type="date" value={f.valid_until} onChange={set("valid_until")} className={`${input} mt-1`} /><span className="mt-1 block text-xs font-normal text-muted">Empty: the number of days set under Company and bank.</span></label>
      </section>

      <section className={card}>
        <h2 className="display text-xl">Lines</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUOTE_PRESETS.map((p) => <button key={p.label} onClick={() => addLine({ ...p.line, sac: p.line.sac ?? "", unit: p.line.unit ?? "" })} className="min-h-11 rounded-full border border-border bg-surface px-3 text-sm">+ {p.label}</button>)}
          <button onClick={() => addLine()} className="min-h-11 rounded-full border border-brand px-3 text-sm font-semibold text-brand">+ Blank line</button>
        </div>
        <ul className="mt-3 space-y-3">
          {f.lines.map((l, i) => (
            <li key={i} className="rounded-xl border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-12">
                <input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} maxLength={160} placeholder="Description" className={`${input} sm:col-span-5`} aria-label="Description" />
                <input value={l.sac} onChange={(e) => setLine(i, { sac: e.target.value.replace(/\D/g, "") })} maxLength={8} placeholder="SAC" inputMode="numeric" className={`${input} sm:col-span-2`} aria-label="SAC or HSN code" />
                <input type="number" min={0} step="1" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} className={`${input} sm:col-span-1`} aria-label="Quantity" />
                <input value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} maxLength={20} placeholder="unit" className={`${input} sm:col-span-2`} aria-label="Unit" />
                <input type="number" min={0} step="1" value={l.rate} onChange={(e) => setLine(i, { rate: Number(e.target.value) })} className={`${input} sm:col-span-2`} aria-label="Rate" />
                <label className="flex items-center gap-2 text-sm sm:col-span-3">Discount %<input type="number" min={0} max={100} value={l.discount_pct} onChange={(e) => setLine(i, { discount_pct: Number(e.target.value) })} className={input} /></label>
                <select value={l.gst_percent} onChange={(e) => setLine(i, { gst_percent: Number(e.target.value) })} className={`${input} sm:col-span-3`} aria-label="GST">
                  {GST_RATES.map((r) => <option key={r} value={r}>GST {r}%</option>)}
                </select>
                <p className="self-center text-right font-semibold tabular-nums sm:col-span-3">{formatMoney(priced.lines[i]?.amount ?? 0)}</p>
                <div className="flex justify-end gap-1 sm:col-span-3">
                  <button onClick={() => move(i, -1)} className="min-h-11 min-w-11 rounded-full border border-border" aria-label="Move up">↑</button>
                  <button onClick={() => move(i, 1)} className="min-h-11 min-w-11 rounded-full border border-border" aria-label="Move down">↓</button>
                  <button onClick={() => setF((x) => ({ ...x, lines: x.lines.filter((_, k) => k !== i) }))} className="min-h-11 rounded-full border border-nonveg/40 px-3 text-sm text-nonveg">Remove</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <dl className="mt-4 ml-auto grid max-w-sm gap-1 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(priced.subtotal)}</dd></div>
          {priced.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatMoney(priced.discount)}</dd></div>}
          {priced.tax_breakup.map((b) => <div key={b.gst_percent} className="flex justify-between text-muted"><dt>GST {b.gst_percent}% on {formatMoney(b.taxable)}</dt><dd>{formatMoney(b.tax)}</dd></div>)}
          <div className="flex justify-between border-t border-border pt-1 text-base font-bold"><dt>Total</dt><dd>{formatMoney(priced.total)}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-muted">The SAC codes and GST rates on the ready-made lines are suggestions. Check them with your accountant for each kind of service.</p>
      </section>

      <section className={`${card} grid gap-3`}>
        <label className="text-sm font-medium">Notes for the client (menu, timings, inclusions)<textarea value={f.notes} onChange={set("notes")} maxLength={1000} rows={4} className={`${input} mt-1 py-2`} /></label>
        <label className="text-sm font-medium">Terms<textarea value={f.terms} onChange={set("terms")} maxLength={2000} rows={5} className={`${input} mt-1 py-2`} /></label>
      </section>

      {error && <p role="alert" className="text-sm text-nonveg">{error}</p>}
      {saved && <p role="status" className="text-sm text-veg">{saved}</p>}
      <button disabled={busy} onClick={save} className={`${btn.primary} w-full`}>{busy ? "Saving…" : f.id ? "Save changes" : "Save and number it"}</button>
    </div>
  );
}
