"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, card, input } from "@/components/admin/ui";
import { gstinError, roomGstPercent, type RoomGstRules } from "@/lib/gst";
import { formatMoney } from "@/lib/format";
import { fromIndiaInput, stayNights, stayTimesError } from "@/lib/stay-time";
import { createClient } from "@/lib/supabase/browser";

type RoomOpt = { id: string; label: string; rate: number };
type BookingOpt = { id: string; label: string; name: string; phone: string; guests: number; out: string };

const blank = { room_id: "", booking_id: "", guest_name: "", guest_phone: "", guests: "1", id_proof: "", guest_address: "", company_name: "", company_gstin: "", company_address: "", expected_out: "", rate: "", note: "", check_in_at: "", out_at: "" };

/**
 * Check a guest in to a free room. Filling from a booking copies the name, phone, guests and check-out date.
 * Choosing a room fills in its price, which the desk can change. "Guest already left" bills a past stay: it takes any
 * room (the stay does not hold the room now) and the invoice is dated when the guest left.
 */
export function CheckInForm({ rooms, allRooms, bookings, gst, backDays }: { rooms: RoomOpt[]; allRooms: RoomOpt[]; bookings: BookingOpt[]; gst: RoomGstRules; backDays: number }) {
  const router = useRouter();
  const [v, setV] = useState(blank);
  const [past, setPast] = useState(false);
  const [company, setCompany] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const choices = past ? allRooms : rooms;
  const room = choices.find((r) => r.id === v.room_id);
  const rate = v.rate ? Number(v.rate) : room?.rate ?? 0;
  const inAt = v.check_in_at ? fromIndiaInput(v.check_in_at) : null;
  const outAt = past ? fromIndiaInput(v.out_at) : null;
  const nights = past && inAt && outAt && Date.parse(outAt) > Date.parse(inAt) ? stayNights(inAt, outAt) : 0;

  function chooseRoom(id: string) {
    const r = choices.find((x) => x.id === id);
    setV((x) => ({ ...x, room_id: id, rate: r ? String(r.rate) : "" }));
  }

  function switchPast(on: boolean) {
    setPast(on);
    if (on) setV((x) => ({ ...x, booking_id: "" }));
    // A busy room cannot take a guest now, so leaving past mode clears a room that is not free.
    setV((x) => (!on && x.room_id && !rooms.some((r) => r.id === x.room_id) ? { ...x, room_id: "", rate: "" } : x));
  }

  function fromBooking(id: string) {
    const b = bookings.find((x) => x.id === id);
    setV((x) => (b ? { ...x, booking_id: id, guest_name: b.name, guest_phone: b.phone, guests: String(Math.min(b.guests, 12)), expected_out: b.out } : { ...x, booking_id: "" }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!v.room_id) return setError(past ? "Choose the room the guest stayed in." : "Choose a free room.");
    if (v.rate === "" || Number(v.rate) < 0) return setError("Enter the price per night.");
    if (past || v.check_in_at) {
      if (v.check_in_at && !inAt) return setError("Enter the check-in date and time.");
      if (past && !outAt) return setError("Enter when the guest left.");
      const t = stayTimesError(inAt ?? new Date().toISOString(), outAt, new Date(), backDays);
      if (t) return setError(t);
    }
    const g = company ? gstinError(v.company_gstin) : null;
    if (g) return setError(g);
    setBusy(true);
    const payload = company ? v : { ...v, company_name: "", company_gstin: "", company_address: "" };
    const { data, error: err } = await createClient().rpc("check_in_guest", {
      p: { ...payload, company_gstin: payload.company_gstin.toUpperCase(), check_in_at: inAt ?? "", out_at: past ? outAt : "", expected_out: past ? "" : payload.expected_out },
    });
    setBusy(false);
    if (err) return setError(err.code === "P0001" || err.code === "23514" ? err.message : "Could not check the guest in. Check the connection.");
    router.push(`/admin/hotel/desk/${data}`);
  }

  return (
    <form onSubmit={submit} className={`${card} mt-2 grid gap-3 md:grid-cols-2`}>
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium md:col-span-2">
        <input type="checkbox" checked={past} onChange={(e) => switchPast(e.target.checked)} className="h-5 w-5" />
        Guest already left (make the bill and invoice for past days)
      </label>
      {!past && rooms.length === 0 && <p className="text-sm text-muted md:col-span-2">Every room has a guest now. Check someone out first, or tick the box above to bill a past stay.</p>}
      {!past && bookings.length > 0 && (
        <label className="text-sm font-medium md:col-span-2">
          From a booking (optional)
          <select value={v.booking_id} onChange={(e) => fromBooking(e.target.value)} className={`${input} mt-1`}>
            <option value="">Walk-in guest</option>
            {bookings.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </label>
      )}
      <label className="text-sm font-medium">
        Room
        <select required value={v.room_id} onChange={(e) => chooseRoom(e.target.value)} className={`${input} mt-1`}>
          <option value="">{past ? "Room the guest stayed in" : "Choose a free room"}</option>
          {choices.map((r) => <option key={r.id} value={r.id}>{r.label} · {formatMoney(r.rate)}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">
        Price per night (₹)
        <input type="number" inputMode="decimal" min={0} step="1" placeholder="Choose a room first" value={v.rate} onChange={set("rate")} className={`${input} mt-1`} />
        <span className="mt-1 block text-xs font-normal text-muted">
          {room && v.rate !== "" && Number(v.rate) !== room.rate ? `Changed from the room's ${formatMoney(room.rate)}. ` : room ? "The room's price. Change it if you agreed another. " : ""}
          {rate > 0 && `GST ${roomGstPercent(rate, gst)}% on ${formatMoney(rate)} a night${nights ? `, ${nights} night${nights > 1 ? "s" : ""}` : ""}.`}
        </span>
      </label>
      <label className="text-sm font-medium">
        Check-in date and time
        <input type="datetime-local" required={past} value={v.check_in_at} onChange={set("check_in_at")} className={`${input} mt-1`} />
        {!past && <span className="mt-1 block text-xs font-normal text-muted">Leave empty for now. Fill it in if the guest came earlier.</span>}
      </label>
      {past ? (
        <label className="text-sm font-medium">
          Check-out date and time
          <input type="datetime-local" required value={v.out_at} onChange={set("out_at")} className={`${input} mt-1`} />
          <span className="mt-1 block text-xs font-normal text-muted">The invoice is dated on this day (at most {backDays} days back).</span>
        </label>
      ) : (
        <label className="text-sm font-medium">Expected check-out<input type="date" value={v.expected_out} onChange={set("expected_out")} className={`${input} mt-1`} /></label>
      )}
      <label className="text-sm font-medium">Guest name<input required minLength={2} maxLength={80} value={v.guest_name} onChange={set("guest_name")} className={`${input} mt-1`} /></label>
      <label className="text-sm font-medium">Mobile<input inputMode="tel" maxLength={16} value={v.guest_phone} onChange={set("guest_phone")} className={`${input} mt-1`} /></label>
      <label className="text-sm font-medium">Guests<input type="number" min={1} max={12} value={v.guests} onChange={set("guests")} className={`${input} mt-1`} /></label>
      <label className="text-sm font-medium">
        ID shown
        <input maxLength={60} placeholder="Aadhaar ending 1234" value={v.id_proof} onChange={set("id_proof")} className={`${input} mt-1`} />
        <span className="mt-1 block text-xs font-normal text-muted">Write the type and last 4 digits only. Keep the photocopy in the register, not here.</span>
      </label>
      <label className="text-sm font-medium">Guest address<input maxLength={200} value={v.guest_address} onChange={set("guest_address")} className={`${input} mt-1`} /></label>
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium md:col-span-2">
        <input type="checkbox" checked={company} onChange={(e) => setCompany(e.target.checked)} className="h-5 w-5" />
        Bill to a company (GST invoice with their GSTIN)
      </label>
      {company && (
        <>
          <label className="text-sm font-medium">Company name<input maxLength={100} value={v.company_name} onChange={set("company_name")} className={`${input} mt-1`} /></label>
          <label className="text-sm font-medium">
            Company GSTIN
            <input maxLength={15} value={v.company_gstin} onChange={(e) => setV((x) => ({ ...x, company_gstin: e.target.value.toUpperCase() }))} className={`${input} mt-1 font-mono`} />
            {v.company_gstin.length === 15 && <span className={`mt-1 block text-xs ${gstinError(v.company_gstin) ? "text-nonveg" : "text-veg"}`}>{gstinError(v.company_gstin) ?? "GSTIN looks right."}</span>}
          </label>
          <label className="text-sm font-medium md:col-span-2">Company address<input maxLength={200} value={v.company_address} onChange={set("company_address")} className={`${input} mt-1`} /></label>
        </>
      )}
      <label className="text-sm font-medium md:col-span-2">Note<input maxLength={300} value={v.note} onChange={set("note")} className={`${input} mt-1`} /></label>
      {error && <p role="alert" className="text-sm text-nonveg md:col-span-2">{error}</p>}
      <button disabled={busy || (!past && rooms.length === 0)} className={`${btn.primary} md:col-span-2`}>{busy ? "Saving…" : past ? "Save the past stay, then add charges and check out" : "Check in"}</button>
    </form>
  );
}
