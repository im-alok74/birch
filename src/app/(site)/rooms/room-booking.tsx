"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatPrice, waHref } from "@/lib/format";
import { GoogleButton } from "@/components/google-button";
import { GOOGLE_REQUIRED, GOOGLE_REQUIRED_TEXT } from "@/lib/google";
import { createClient } from "@/lib/supabase/browser";

type Quote =
  | { ok: false; error: string; available?: number }
  | { ok: true; nights: number; rooms: number; rate: number; subtotal: number; discount: number; gst_percent: number; gst: number; total: number; first_stay: boolean | null; first_stay_discount_percent: number; available: number };

const input = "min-h-12 w-full rounded-xl border border-border bg-background px-4 text-base outline-none focus:border-brand";
const label = "block text-sm font-medium";
const todayIst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const nextDay = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
const nice = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Room booking request. The price and availability come from the database as the guest types (room_quote), and the same
 * function prices the final request, so what is shown is what is saved. Nothing is paid online: staff call to confirm.
 */
export function RoomBooking({ total, whatsapp, discountPercent }: { total: number; whatsapp: string; discountPercent: number }) {
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [rooms, setRooms] = useState(1);
  const [guests, setGuests] = useState(2);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needGoogle, setNeedGoogle] = useState(false);
  const [done, setDone] = useState<(Extract<Quote, { ok: true }> & { id: string }) | null>(null);

  // Live price and availability, a moment after the guest stops typing.
  useEffect(() => {
    if (!checkIn || !checkOut) return;
    let stale = false;
    const t = setTimeout(async () => {
      const { data, error: e } = await createClient().rpc("room_quote", { p_check_in: checkIn, p_check_out: checkOut, p_rooms: rooms, p_phone: phone.replace(/\D/g, "").length >= 10 ? phone : null });
      if (!stale) setQuote(e ? { ok: false, error: "Could not check the dates. Please try again." } : (data as Quote));
    }, 350);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [checkIn, checkOut, rooms, phone]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!checkIn || !checkOut) return setError("Choose your check-in and check-out dates.");
    if (name.trim().length < 2) return setError("Please enter your name.");
    if (phone.replace(/\D/g, "").length < 10) return setError("Please enter your 10-digit mobile number.");
    setBusy(true);
    const { data, error: err } = await createClient().rpc("request_room_booking", { p_name: name, p_phone: phone.replace(/[\s-]/g, ""), p_check_in: checkIn, p_check_out: checkOut, p_rooms: rooms, p_guests: guests, p_note: note || null });
    setBusy(false);
    if (err) return err.message === GOOGLE_REQUIRED ? (setError(GOOGLE_REQUIRED_TEXT), setNeedGoogle(true)) : setError(err.code === "P0001" ? err.message : "Could not send your request. Please call us.");
    setDone(data as Extract<Quote, { ok: true }> & { id: string });
  }

  if (done) {
    const text = `Hi Birch, I just sent a room request: ${nice(checkIn)} to ${nice(checkOut)}, ${done.rooms} room(s), ${guests} guest(s). Name: ${name.trim()}.`;
    return (
      <div role="status" className="rounded-3xl border border-veg/40 bg-veg/10 p-6 text-center">
        <p className="font-display text-3xl">Request received</p>
        <p className="mt-2">We will call you on <b>{phone}</b> to confirm your stay.</p>
        <p className="mt-3 rounded-xl bg-surface p-3 text-left text-sm">
          {nice(checkIn)} to {nice(checkOut)} · {done.nights} night{done.nights > 1 ? "s" : ""} · {done.rooms} room{done.rooms > 1 ? "s" : ""}
          <br />
          Total {formatPrice(done.total)} including GST{done.discount > 0 ? ` (${formatPrice(done.discount)} first-stay discount applied)` : ""}. Pay at the hotel by cash or UPI.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <a href={waHref(whatsapp, text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-[#1f7a4d] px-5 text-sm font-semibold text-white">Message us on WhatsApp</a>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-5 text-sm font-medium">Back to home</Link>
        </div>
      </div>
    );
  }

  const q = quote && quote.ok ? quote : null;
  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-card md:sticky md:top-24 md:self-start md:p-6" aria-label="Room booking request">
      <h2 className="font-display text-3xl">Request a room</h2>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>Check-in<input type="date" className={`${input} mt-1`} value={checkIn} min={todayIst()} onChange={(e) => { setCheckIn(e.target.value); if (checkOut && checkOut <= e.target.value) setCheckOut(""); }} required /></label>
        <label className={label}>Check-out<input type="date" className={`${input} mt-1`} value={checkOut} min={checkIn ? nextDay(checkIn) : todayIst()} onChange={(e) => setCheckOut(e.target.value)} required /></label>
        <label className={label}>Rooms
          <select className={`${input} mt-1`} value={rooms} onChange={(e) => setRooms(Number(e.target.value))}>
            {Array.from({ length: total }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className={label}>Guests<input type="number" min={1} max={200} className={`${input} mt-1`} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))} /></label>
      </div>

      {quote && !quote.ok && <p role="alert" className="rounded-xl bg-nonveg/10 p-3 text-sm text-nonveg">{quote.error}</p>}
      {q && (
        <div role="status" className="rounded-2xl bg-sand p-4 text-sm">
          <p className="flex justify-between"><span className="text-muted">{q.nights} night{q.nights > 1 ? "s" : ""} × {q.rooms} room{q.rooms > 1 ? "s" : ""} × {formatPrice(q.rate)}</span><span className="tabular-nums">{formatPrice(q.subtotal)}</span></p>
          {q.discount > 0 && <p className="mt-1 flex justify-between font-medium text-veg"><span>First-stay discount ({q.first_stay_discount_percent}%)</span><span className="tabular-nums">−{formatPrice(q.discount)}</span></p>}
          <p className="mt-1 flex justify-between"><span className="text-muted">GST {q.gst_percent}%</span><span className="tabular-nums">{formatPrice(q.gst)}</span></p>
          <p className="mt-2 flex justify-between border-t border-border pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatPrice(q.total)}</span></p>
          {q.first_stay === null && <p className="mt-2 text-xs text-muted">First time with us? Enter your mobile number below and we take {discountPercent}% off.</p>}
          {q.first_stay === false && <p className="mt-2 text-xs text-muted">The first-stay discount is for a guest&apos;s first booking only.</p>}
          {q.available <= 5 && <p className="mt-2 text-xs font-medium text-nonveg">Only {q.available} room{q.available > 1 ? "s" : ""} left for these dates.</p>}
        </div>
      )}

      <label className={label}>Your name<input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" required /></label>
      <label className={label}>Mobile number<input type="tel" inputMode="numeric" className={`${input} mt-1`} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} autoComplete="tel" placeholder="10-digit number" required /></label>
      <label className={label}>Anything we should know? (optional)<textarea className={`${input} mt-1 min-h-20 py-3`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>

      {error && <p role="alert" className="text-sm text-nonveg">{error}</p>}
      {needGoogle && <GoogleButton next="/rooms" />}
      <button disabled={busy || (quote !== null && !quote.ok)} className="min-h-12 w-full rounded-full bg-brand text-base font-semibold text-brand-foreground transition active:scale-95 disabled:opacity-60">
        {busy ? "Sending…" : "Send booking request"}
      </button>
      <p className="text-center text-xs text-muted">No payment now. We call you to confirm, and you pay at the hotel.</p>
    </form>
  );
}
