"use client";
import Link from "next/link";
import { useState } from "react";
import { waHref } from "@/lib/format";
import { GoogleButton } from "@/components/google-button";
import { GOOGLE_REQUIRED, GOOGLE_REQUIRED_TEXT } from "@/lib/google";
import { createClient } from "@/lib/supabase/browser";

const input = "min-h-12 w-full rounded-xl border border-border bg-background px-4 text-base outline-none focus:border-brand";
const label = "block text-sm font-medium";
const EVENTS = ["Wedding", "Reception", "Engagement or ring ceremony", "Birthday", "Anniversary", "Corporate event", "Other"];
const todayIst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/** Banquet enquiry: stored for the staff, who call the person back with a quote. Nothing is paid online. */
export function BanquetForm({ whatsapp }: { whatsapp: string }) {
  const [event, setEvent] = useState(EVENTS[0]);
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needGoogle, setNeedGoogle] = useState(false);
  const [sent, setSent] = useState(false);

  const message = () =>
    `Hi Birch, I would like to book the banquet hall.\nEvent: ${event}${date ? `\nDate: ${date}` : ""}${guests ? `\nGuests: about ${guests}` : ""}\nName: ${name.trim()}\nMobile: ${phone.trim()}${note.trim() ? `\nNote: ${note.trim()}` : ""}`;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void send(false);
  }

  /** Saves the enquiry for the staff panel. With `viaWhatsApp`, the same tap also opens WhatsApp with the details filled in. */
  async function send(viaWhatsApp: boolean) {
    setError("");
    if (name.trim().length < 2) return setError("Please enter your name.");
    if (phone.replace(/\D/g, "").length < 10) return setError("Please enter your 10-digit mobile number.");
    // The tab is opened inside the tap so the browser allows it; it is pointed at WhatsApp once the enquiry is saved.
    const tab = viaWhatsApp ? window.open("about:blank", "_blank") : null;
    setBusy(true);
    const { error: err } = await createClient().rpc("request_banquet", {
      p_name: name,
      p_phone: phone.replace(/[\s-]/g, ""),
      p_event: event,
      p_date: date || null,
      p_guests: guests ? Number(guests) : null,
      p_note: note || null,
    });
    setBusy(false);
    if (err) {
      tab?.close();
      return err.message === GOOGLE_REQUIRED ? (setError(GOOGLE_REQUIRED_TEXT), setNeedGoogle(true)) : setError(err.code === "P0001" ? err.message : "Could not send your enquiry. Please call us.");
    }
    if (tab) tab.location.href = waHref(whatsapp, message());
    setSent(true);
  }

  if (sent) {
    const text = message();
    return (
      <div role="status" className="rounded-3xl border border-veg/40 bg-veg/10 p-6 text-center">
        <p className="font-display text-3xl">Thank you</p>
        <p className="mt-2">We will call you on <b>{phone}</b> with the details and a quote.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <a href={waHref(whatsapp, text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-[#1f7a4d] px-5 text-sm font-semibold text-white">Message us on WhatsApp</a>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-5 text-sm font-medium">Back to home</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-card md:sticky md:top-24 md:self-start md:p-6" aria-label="Banquet enquiry">
      <h2 className="font-display text-3xl">Plan your event</h2>
      <label className={label}>What are you celebrating?
        <select className={`${input} mt-1`} value={event} onChange={(e) => setEvent(e.target.value)}>
          {EVENTS.map((x) => <option key={x}>{x}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>Date (if fixed)<input type="date" className={`${input} mt-1`} value={date} min={todayIst()} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={label}>Guests (about)<input type="number" min={1} max={5000} className={`${input} mt-1`} value={guests} onChange={(e) => setGuests(e.target.value)} /></label>
      </div>
      <label className={label}>Your name<input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" required /></label>
      <label className={label}>Mobile number<input type="tel" inputMode="numeric" className={`${input} mt-1`} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} autoComplete="tel" placeholder="10-digit number" required /></label>
      <label className={label}>Anything else? (optional)<textarea className={`${input} mt-1 min-h-20 py-3`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} /></label>
      {error && <p role="alert" className="text-sm text-nonveg">{error}</p>}
      {needGoogle && <GoogleButton next="/banquet" />}
      <button disabled={busy} className="min-h-12 w-full rounded-full bg-brand text-base font-semibold text-brand-foreground transition active:scale-95 disabled:opacity-60">{busy ? "Sending…" : "Send enquiry"}</button>
      <button type="button" disabled={busy} onClick={() => void send(true)} className="min-h-12 w-full rounded-full bg-[#1f7a4d] text-base font-semibold text-white transition active:scale-95 disabled:opacity-60">Send on WhatsApp too</button>
      <p className="text-center text-xs text-muted">Either button saves your enquiry for our team. We call you back with the details and a quote. Nothing is paid online.</p>
    </form>
  );
}
