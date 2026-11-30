import { requireStaff } from "@/lib/admin/auth";
import { parseCounter } from "@/lib/pos-config";
import { createClient } from "@/lib/supabase/server";
import { CounterForm } from "./counter-form";

export const instant = false;
export const metadata = { title: "Counter and billing" };

export default async function CounterPage() {
  await requireStaff();
  const db = await createClient();
  const [{ data }, pin] = await Promise.all([db.from("settings").select("value").eq("key", "private_counter").maybeSingle(), db.rpc("has_manager_pin")]);
  return (
    <>
      <h1 className="mb-1 display text-4xl">Counter and billing</h1>
      <p className="mb-4 text-sm text-muted">Options for the counter billing screen and the kitchen screen. Everything here is optional: leave a box at 0 or empty to switch it off.</p>
      <CounterForm config={parseCounter(data?.value, pin.data === true)} />
    </>
  );
}
