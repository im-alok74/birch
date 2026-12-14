"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, input } from "@/components/admin/ui";
import { differenceLabel } from "@/lib/day-report";
import { createClient } from "@/lib/supabase/browser";

/** Type the cash counted in the drawer; the difference shows as you type. Saving records it against the day. */
export function CloseDayForm({ day, expected }: { day: string; expected: number }) {
  const router = useRouter();
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const n = Number(counted);

  async function save() {
    if (counted === "" || !(n >= 0)) return setError("Enter the cash you counted.");
    setBusy(true);
    setError("");
    const { error: e } = await createClient().rpc("close_day", { p_day: day, p_counted: n, p_note: note || null });
    setBusy(false);
    if (e) return setError(e.code === "P0001" ? e.message : "Could not save. Check the connection.");
    setCounted("");
    setNote("");
    router.refresh();
  }

  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-3">
      <label className="text-sm font-medium">
        Cash counted (₹)
        <input type="number" inputMode="decimal" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} className={`${input} mt-1`} />
        {counted !== "" && <span className={`mt-1 block text-sm font-semibold ${Math.abs(n - expected) < 0.01 ? "text-veg" : "text-nonveg"}`}>{differenceLabel(n, expected)}</span>}
      </label>
      <label className="text-sm font-medium sm:col-span-2">Note (who counted, why it differs)<input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={`${input} mt-1`} /></label>
      {error && <p role="alert" className="text-sm text-nonveg sm:col-span-3">{error}</p>}
      <button disabled={busy} onClick={save} className={`${btn.primary} sm:col-span-3`}>{busy ? "Saving…" : "Close the day"}</button>
    </div>
  );
}
