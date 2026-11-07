"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";

/** One or two buttons that move a booking or an enquiry to its next status, then refresh the page. */
export function StatusButtons({ kind, id, options }: { kind: "booking" | "enquiry"; id: string; options: { to: string; label: string; danger?: boolean }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(to: string, label: string) {
    if (to === "cancelled" && !confirm("Cancel this booking? The rooms become free again.")) return;
    setBusy(true);
    setError("");
    const { error: e } = await createClient().rpc(kind === "booking" ? "set_booking_status" : "set_enquiry_status", { p_id: id, p_status: to });
    setBusy(false);
    if (e) return setError(e.code === "P0001" ? e.message : `Could not ${label.toLowerCase()}. Check the connection.`);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map((o) => (
        <button key={o.to} disabled={busy} onClick={() => go(o.to, o.label)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition active:scale-95 disabled:opacity-60 ${o.danger ? "border-nonveg/40 text-nonveg" : "border-brand bg-brand text-brand-foreground"}`}>
          {o.label}
        </button>
      ))}
      {error && <span role="alert" className="text-sm text-nonveg">{error}</span>}
    </div>
  );
}
