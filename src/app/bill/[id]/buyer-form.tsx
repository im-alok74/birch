"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { gstinError } from "@/lib/gst";
import { createClient } from "@/lib/supabase/browser";

/** Owner or manager: put a company's name and GSTIN on a bill that is already paid, when the guest asks for a GST invoice later. */
export function BuyerForm({ id, name, gstin, address }: { id: string; name: string; gstin: string; address: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name, gstin, address });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = "min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-base";

  async function save() {
    const e = gstinError(v.gstin);
    if (e) return setError(e);
    if (v.gstin.trim() && v.name.trim().length < 2) return setError("Enter the company name.");
    setBusy(true);
    setError("");
    const { error: err } = await createClient().rpc("set_order_buyer", { p_id: id, p_name: v.name, p_gstin: v.gstin.toUpperCase(), p_address: v.address });
    setBusy(false);
    if (err) return setError(err.code === "P0001" ? err.message : "Could not save. Check the connection.");
    setOpen(false);
    router.refresh();
  }

  if (!open)
    return (
      <div className="mx-auto max-w-md px-4 pb-3 print:hidden">
        <button onClick={() => setOpen(true)} className="min-h-11 text-sm font-medium underline underline-offset-4">
          {name ? "Change the company GST details" : "Add company GST details (B2B invoice)"}
        </button>
      </div>
    );
  return (
    <div className="mx-auto grid max-w-md gap-2 px-4 pb-4 print:hidden">
      <input placeholder="Company name" value={v.name} maxLength={100} onChange={(e) => setV({ ...v, name: e.target.value })} className={field} />
      <input placeholder="GSTIN" value={v.gstin} maxLength={15} onChange={(e) => setV({ ...v, gstin: e.target.value.toUpperCase() })} className={`${field} font-mono`} />
      <input placeholder="Address (optional)" value={v.address} maxLength={200} onChange={(e) => setV({ ...v, address: e.target.value })} className={field} />
      {error && <p role="alert" className="text-sm text-nonveg">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy} onClick={save} className="min-h-11 rounded-full bg-[#2f6b4f] px-5 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        <button onClick={() => setOpen(false)} className="min-h-11 rounded-full border border-border px-5 text-sm">Cancel</button>
      </div>
    </div>
  );
}
