import Link from "next/link";
import { requireStaff } from "@/lib/admin/auth";
import { createClient } from "@/lib/supabase/server";
import { RoomsEditor } from "./rooms-editor";

export const instant = false;
export const metadata = { title: "Rooms and rates" };

export default async function RoomsPage() {
  await requireStaff();
  const { data, error } = await (await createClient()).from("hotel_rooms").select("id,number,kind,rate,active,sort").order("sort").order("number");
  if (error) throw new Error("Could not load the rooms.");
  return (
    <>
      <Link href="/admin/hotel/desk" prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">← Front desk</Link>
      <h1 className="display text-4xl">Rooms and rates</h1>
      <p className="mt-1 text-sm text-muted">The room numbers, type and usual price per night (before GST). A room switched off is not offered at check-in. The price can still be changed for one guest at check-in.</p>
      <RoomsEditor rooms={data.map((r) => ({ ...r, rate: Number(r.rate) }))} />
    </>
  );
}
