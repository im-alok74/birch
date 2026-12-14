"use client";
import { useRef, useState } from "react";
import { formatMoney } from "@/lib/format";
import { changeDue, gstinError, round2, settlementError } from "@/lib/gst";
import { createClient } from "@/lib/supabase/browser";
import { useFocusTrap } from "@/lib/use-focus-trap";

type Mode = "cash" | "upi" | "card" | "split" | "room";
type Room = { stay_id: string; room: string; guest: string };
export type SettleArgs = Record<string, string | number | boolean>;

/**
 * Settle a bill after the food is served: Cash, UPI, Card, a split of the three, or "To room" for a hotel guest (paid at
 * check-out). Optional company details print a GST (B2B) invoice. Works offline for cash, UPI, card and split: the press is
 * kept on the device and sent when the connection is back. Sending to a room needs the internet (the room list is live).
 */
export function SettleSheet({ order, onSettle, onClose }: { order: { id: string; order_no: number; total: number; place: string }; onSettle: (args: SettleArgs) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true, onClose);
  const [mode, setMode] = useState<Mode>("cash");
  const [cash, setCash] = useState("");
  const [upi, setUpi] = useState("");
  const [card, setCard] = useState("");
  const [handed, setHanded] = useState("");
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [stay, setStay] = useState("");
  const [b2b, setB2b] = useState(false);
  const [buyer, setBuyer] = useState({ name: "", gstin: "", address: "" });
  const [error, setError] = useState("");
  const total = Number(order.total);

  // The room list is loaded the first time "To room" is pressed (it needs the connection).
  function chooseMode(m: Mode) {
    setMode(m);
    setError("");
    if (m !== "room" || rooms) return;
    if (!navigator.onLine) return setError("No internet. Sending a bill to a room needs the connection; take cash or UPI, or try again when online.");
    createClient()
      .rpc("occupied_rooms")
      .then(({ data, error: e }) => {
        if (e) setError("Could not load the rooms. Check the connection.");
        else setRooms((data ?? []) as Room[]);
      });
  }

  const amounts = mode === "split" ? { cash: Number(cash) || 0, upi: Number(upi) || 0, card: Number(card) || 0 } : { cash: mode === "cash" ? total : 0, upi: mode === "upi" ? total : 0, card: mode === "card" ? total : 0 };
  const cashPart = amounts.cash;
  const change = handed ? changeDue(cashPart, Number(handed) || 0) : 0;

  function submit() {
    setError("");
    const gErr = b2b ? gstinError(buyer.gstin) : null;
    if (gErr) return setError(gErr);
    if (b2b && buyer.gstin.trim() && buyer.name.trim().length < 2) return setError("Enter the company name for the GST invoice.");
    const company: SettleArgs = b2b ? { p_buyer_name: buyer.name.trim(), p_buyer_gstin: buyer.gstin.trim().toUpperCase(), p_buyer_address: buyer.address.trim() } : {};
    if (mode === "room") {
      if (!stay) return setError("Choose the room.");
      return onSettle({ p_stay: stay, ...company });
    }
    const err = settlementError(total, amounts.cash, amounts.upi, amounts.card);
    if (err) return setError(err);
    onSettle({ p_cash: round2(amounts.cash), p_upi: round2(amounts.upi), p_card: round2(amounts.card), ...company });
  }

  const pick = (m: Mode, label: string) => (
    <button type="button" onClick={() => chooseMode(m)} aria-pressed={mode === m} className={`min-h-12 rounded-xl border px-3 text-base font-semibold transition active:scale-95 ${mode === m ? "border-brand bg-brand text-brand-foreground" : "border-border bg-background"}`}>
      {label}
    </button>
  );
  const field = "min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={`Settle bill #${order.order_no}`} className="max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-card sm:rounded-3xl">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="display text-2xl">Settle #{order.order_no} · {order.place}</h2>
          <button type="button" onClick={onClose} className="min-h-11 px-2 text-sm underline">Close</button>
        </div>
        <p className="mt-1 text-3xl font-bold tabular-nums">{formatMoney(total)}</p>

        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {pick("cash", "Cash")}
          {pick("upi", "UPI")}
          {pick("card", "Card")}
          {pick("split", "Split")}
          {pick("room", "To room")}
        </div>

        {mode === "split" && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {([["Cash", cash, setCash], ["UPI", upi, setUpi], ["Card", card, setCard]] as const).map(([l, v, set]) => (
              <label key={l} className="text-sm font-medium">
                {l}
                <input inputMode="decimal" type="number" min={0} step="0.01" value={v} onChange={(e) => set(e.target.value)} className={`${field} mt-1`} />
              </label>
            ))}
            <p className="col-span-3 text-sm text-muted">{settlementError(total, amounts.cash, amounts.upi, amounts.card) ?? "Adds up to the bill."}</p>
          </div>
        )}

        {cashPart > 0 && (
          <label className="mt-4 block text-sm font-medium">
            Cash handed over (optional, to work out the change)
            <input inputMode="decimal" type="number" min={0} step="1" value={handed} onChange={(e) => setHanded(e.target.value)} className={`${field} mt-1`} />
            {change > 0 && <span className="mt-1 block text-lg font-bold text-veg">Give back {formatMoney(change)}</span>}
          </label>
        )}

        {mode === "room" && (
          <div className="mt-4">
            {rooms === null && !error && <p className="text-sm text-muted">Loading rooms…</p>}
            {rooms?.length === 0 && <p className="text-sm text-muted">No room has a guest right now. Check guests in at Admin, Front desk.</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {rooms?.map((r) => (
                <button key={r.stay_id} type="button" onClick={() => setStay(r.stay_id)} aria-pressed={stay === r.stay_id} className={`min-h-12 rounded-xl border px-3 text-left text-sm transition active:scale-95 ${stay === r.stay_id ? "border-brand bg-brand/10" : "border-border bg-background"}`}>
                  <b className="block text-base">Room {r.room}</b>
                  {r.guest}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">The bill is added to the room and paid at check-out. Its restaurant invoice is still printed now.</p>
          </div>
        )}

        <label className="mt-5 flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={b2b} onChange={(e) => setB2b(e.target.checked)} className="h-5 w-5" />
          Company GST invoice (guest gives a GSTIN)
        </label>
        {b2b && (
          <div className="mt-2 grid gap-2">
            <input placeholder="Company name" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} maxLength={100} className={field} />
            <input placeholder="GSTIN, e.g. 10AAOCB1451F1Z7" value={buyer.gstin} onChange={(e) => setBuyer({ ...buyer, gstin: e.target.value.toUpperCase() })} maxLength={15} className={`${field} font-mono uppercase`} />
            {buyer.gstin.length === 15 && <span className={`text-xs ${gstinError(buyer.gstin) ? "text-nonveg" : "text-veg"}`}>{gstinError(buyer.gstin) ?? "GSTIN looks right."}</span>}
            <input placeholder="Company address (optional)" value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} maxLength={200} className={field} />
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-nonveg">{error}</p>}
        <button type="button" onClick={submit} className="mt-5 min-h-14 w-full rounded-xl bg-veg px-4 text-lg font-semibold text-white transition active:scale-95">
          {mode === "room" ? "Send to room" : `Payment received ${formatMoney(total)}`}
        </button>
      </div>
    </div>
  );
}
