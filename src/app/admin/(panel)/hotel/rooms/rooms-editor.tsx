"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, card, input } from "@/components/admin/ui";
import { createClient } from "@/lib/supabase/browser";

type Room = { id?: string; number: string; kind: string; rate: number; active: boolean; sort: number };

/** Edit every room in one table and save once. New rows are added at the end. */
export function RoomsEditor({ rooms }: { rooms: Room[] }) {
  const router = useRouter();
  const [list, setList] = useState<Room[]>(rooms);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const set = (i: number, patch: Partial<Room>) => setList((l) => l.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  async function save() {
    setMsg({});
    const numbers = list.map((r) => r.number.trim());
    if (numbers.some((n) => !n)) return setMsg({ error: "Every room needs a number." });
    if (new Set(numbers).size !== numbers.length) return setMsg({ error: "Two rooms have the same number." });
    if (list.some((r) => !(r.rate >= 0))) return setMsg({ error: "Check the prices." });
    setBusy(true);
    const db = createClient();
    const { data: staff } = await db.from("staff_roles").select("cafe_id").limit(1).maybeSingle();
    const rows = list.map((r, i) => ({ ...(r.id ? { id: r.id } : {}), cafe_id: staff?.cafe_id, number: r.number.trim(), kind: r.kind.trim() || "Standard", rate: r.rate, active: r.active, sort: i + 1 }));
    const { error } = await db.from("hotel_rooms").upsert(rows, { onConflict: "id", defaultToNull: false });
    setBusy(false);
    if (error) return setMsg({ error: error.code === "23505" ? "Two rooms have the same number." : "Could not save. Check the connection." });
    setMsg({ ok: "Saved." });
    router.refresh();
  }

  return (
    <div className={`${card} mt-4`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="p-2">Room</th><th className="p-2">Type</th><th className="p-2">Price / night (₹)</th><th className="p-2">In use</th></tr></thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={r.id ?? `new-${i}`} className="border-t border-border">
                <td className="p-1"><input value={r.number} maxLength={12} onChange={(e) => set(i, { number: e.target.value })} className={input} aria-label="Room number" /></td>
                <td className="p-1"><input value={r.kind} maxLength={40} onChange={(e) => set(i, { kind: e.target.value })} className={input} aria-label="Room type" /></td>
                <td className="p-1"><input type="number" min={0} value={r.rate} onChange={(e) => set(i, { rate: Number(e.target.value) })} className={input} aria-label="Price per night" /></td>
                <td className="p-1 text-center"><input type="checkbox" checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} className="h-5 w-5" aria-label="In use" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => setList((l) => [...l, { number: "", kind: l.at(-1)?.kind ?? "Standard", rate: l.at(-1)?.rate ?? 0, active: true, sort: l.length + 1 }])} className={btn.ghost}>Add a room</button>
        <button disabled={busy} onClick={save} className={btn.primary}>{busy ? "Saving…" : "Save rooms"}</button>
      </div>
      {msg.error && <p role="alert" className="mt-2 text-sm text-nonveg">{msg.error}</p>}
      {msg.ok && <p role="status" className="mt-2 text-sm text-veg">{msg.ok}</p>}
      <p className="mt-3 text-xs text-muted">Rooms are not deleted, so old invoices keep their room number. Untick &quot;In use&quot; for a room you no longer let.</p>
    </div>
  );
}
