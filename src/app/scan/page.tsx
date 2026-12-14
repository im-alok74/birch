"use client";
import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/wordmark";
import { markDineIn } from "@/lib/bench";
import { createClient } from "@/lib/supabase/browser";

// The one QR code on every table points here. The guest either orders from the menu (and enters name, phone and table at checkout),
// or calls a waiter by typing their table number.
export default function Scan() {
  const [table, setTable] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    markDineIn();
  }, []);

  async function callWaiter(e: React.FormEvent) {
    e.preventDefault();
    if (!table.trim()) return setError("Type your table number first.");
    setError("");
    setState("sending");
    const { error: err } = await createClient().rpc("call_waiter", { p_table: table.trim() });
    if (err) {
      setState("error");
      setError(err.message || "Could not send that. Please wave to a waiter.");
    } else setState("sent");
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-4 py-10 text-center">
      <BackButton fallback="/" compact className="fixed left-4 top-4" />
      <div className="flex justify-center"><Wordmark className="text-7xl" /></div>
      <p className="mt-1 text-xs font-semibold uppercase tracking-[0.3em] text-gold-text">Rooms · Restaurant · Banquet</p>
      <h1 className="display mt-6 text-4xl">Welcome. How can we help?</h1>

      <Link href="/menu" className="mt-7 flex min-h-16 items-center justify-center rounded-3xl bg-brand px-6 text-lg font-semibold text-brand-foreground shadow-card transition active:scale-95">
        See the menu and order
      </Link>
      <p className="mt-2 text-sm text-muted">Pick your dishes, then add your name, phone and table number. A waiter confirms your order.</p>

      <form onSubmit={callWaiter} className="mt-8 rounded-3xl border border-border bg-surface p-5 text-left shadow-card">
        <h2 className="font-display text-2xl">Need a waiter?</h2>
        <p className="mt-1 text-sm text-muted">Not ordering on your phone? Tell us your table and a waiter will come to you.</p>
        {state === "sent" ? (
          <p role="status" className="mt-4 rounded-xl bg-veg/10 p-3 text-center font-medium text-veg">A waiter is on the way to table {table.trim()}.</p>
        ) : (
          <div className="mt-4 flex gap-2">
            <input
              value={table}
              onChange={(e) => setTable(e.target.value)}
              maxLength={20}
              inputMode="numeric"
              aria-label="Your table number"
              placeholder="Table number"
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-border bg-background px-4 text-base outline-none focus:border-brand"
            />
            <button disabled={state === "sending"} className="min-h-12 rounded-xl border-2 border-brand px-5 text-base font-semibold text-brand transition active:scale-95 disabled:opacity-60">
              {state === "sending" ? "Sending…" : "Call waiter"}
            </button>
          </div>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-nonveg">{error}</p>}
      </form>
    </main>
  );
}
