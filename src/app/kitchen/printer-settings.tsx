"use client";
import { useEffect, useRef, useState } from "react";
import { getPaper, setPaper, type Paper } from "@/lib/printer";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { Kot, type KotOrder } from "./kot";

const SAMPLE: KotOrder = {
  order_no: 12, order_type: "dine_in", placed_at: new Date().toISOString(), guest_name: "Test print", guest_phone: null, note: "Less spicy",
  table_hint: "4", bench: null, delivery_address: null, delivery_km: null, payment_status: "unpaid", payment_method: "counter",
  subtotal: 530, discount: 0, tax: 26.5, delivery_charge: 0, total: 556.5,
  items: [
    { id: "a", name: "Paneer Butter Masala", variant_name: "Full", qty: 2, unit_price: 220, addons: [], note: null },
    { id: "b", name: "Butter Naan", variant_name: null, qty: 1, unit_price: 45, addons: [{ name: "Extra butter", price: 15 }], note: "Well done" },
  ],
};

const OPTIONS: { id: Paper; title: string; hint: string }[] = [
  { id: "80", title: "80 mm roll", hint: "The usual kitchen printer. Prints about 64 mm wide." },
  { id: "58", title: "58 mm roll", hint: "The small printer. Same ticket, shrunk to 48 mm so nothing is cut off." },
];

/** A button for the screen's header: pick the paper roll, and print a sample ticket to check the fit. */
export function PrinterSettings({ className }: { className: string }) {
  const [paper, setP] = useState<Paper>("80");
  const [open, setOpen] = useState(false);
  const [test, setTest] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, open, () => setOpen(false));

  useEffect(() => {
    const t = setTimeout(() => setP(getPaper()), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (test === null) return;
    const done = () => setTest(null);
    window.addEventListener("afterprint", done, { once: true });
    window.print();
  }, [test]);

  return (
    <>
      <button onClick={() => setOpen(true)} className={className}>Printer: {paper} mm</button>
      {open && (
        <div ref={box} role="dialog" aria-modal="true" aria-label="Printer paper size" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 text-foreground sm:items-center print:hidden">
          <div className="w-full max-w-md rounded-t-3xl bg-background p-5 sm:rounded-3xl">
            <h2 className="display text-2xl">Printer paper</h2>
            <p className="mt-1 text-sm text-muted">Pick the roll in your receipt printer. This is remembered on this computer.</p>
            <div className="mt-3 grid gap-2">
              {OPTIONS.map((o) => (
                <button key={o.id} onClick={() => { setPaper(o.id); setP(o.id); }} aria-pressed={paper === o.id} className={`rounded-xl border p-3 text-left ${paper === o.id ? "border-brand bg-brand/10" : "border-border bg-surface"}`}>
                  <span className="block font-semibold">{o.title}{paper === o.id ? " ✓" : ""}</span>
                  <span className="block text-sm text-muted">{o.hint}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">In the browser&apos;s print window, choose your receipt printer, set margins to None and turn off Headers and footers. Leave the paper length on the printer&apos;s roll setting.</p>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setTest(Date.now())} className="min-h-11 flex-1 rounded-full bg-brand px-4 font-semibold text-brand-foreground">Test print</button>
              <button onClick={() => setOpen(false)} className="min-h-11 flex-1 rounded-full border border-border px-4 font-medium">Done</button>
            </div>
          </div>
        </div>
      )}
      {test !== null && <div className="hidden print:block"><Kot o={SAMPLE} printedAt={test} /></div>}
    </>
  );
}
