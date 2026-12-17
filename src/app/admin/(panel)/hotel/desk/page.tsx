import Link from "next/link";
import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { getSettings } from "@/lib/data/site";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CheckInForm } from "./check-in-form";

export const instant = false;
export const metadata = { title: "Front desk" };

type Room = { id: string; number: string; kind: string; rate: number | string; active: boolean };
type Stay = { id: string; room_id: string; guest_name: string; guest_phone: string | null; guests: number; check_in_at: string; expected_out: string | null; company_name: string | null };
type Booking = { id: string; guest_name: string; guest_phone: string; check_in: string; check_out: string; rooms: number; guests: number; status: string };

const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });

/** The front desk: every room at a glance (free or with a guest), check a guest in, open a guest's bill. */
export default async function DeskPage() {
  await requireStaff();
  const db = await createClient();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [rooms, stays, bookings, settings] = await Promise.all([
    db.from("hotel_rooms").select("id,number,kind,rate,active").order("sort").order("number"),
    db.from("hotel_stays").select("id,room_id,guest_name,guest_phone,guests,check_in_at,expected_out,company_name").eq("status", "in_house"),
    db.from("room_bookings").select("id,guest_name,guest_phone,check_in,check_out,rooms,guests,status").in("status", ["requested", "confirmed"]).lte("check_in", today).gte("check_out", today).order("check_in").limit(30),
    getSettings(),
  ]);
  if (rooms.error || stays.error || bookings.error) throw new Error("Could not load the front desk.");
  const roomList = rooms.data as Room[];
  const byRoom = new Map((stays.data as Stay[]).map((s) => [s.room_id, s]));
  const active = roomList.filter((r) => r.active);
  const free = active.filter((r) => !byRoom.has(r.id));
  const dueOut = (stays.data as Stay[]).filter((s) => s.expected_out && s.expected_out <= today).length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-4xl md:text-5xl">Front desk</h1>
          <p className="mt-1 text-sm text-muted">Check guests in, add charges to their room, take payments and check them out with a GST invoice.</p>
        </div>
        <Link href="/admin/hotel/rooms" prefetch={false} className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium">Rooms and rates</Link>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        <p className={`${card} !p-3`}><span className="display block text-3xl tabular-nums">{active.length - free.length}<span className="text-lg text-muted"> / {active.length}</span></span><span className="text-xs text-muted">rooms with a guest</span></p>
        <p className={`${card} !p-3`}><span className="display block text-3xl tabular-nums">{free.length}</span><span className="text-xs text-muted">rooms free</span></p>
        <p className={`${card} !p-3`}><span className="display block text-3xl tabular-nums">{dueOut}</span><span className="text-xs text-muted">due to check out today</span></p>
      </div>

      <h2 className="mt-8 font-display text-2xl">Rooms</h2>
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {active.map((r) => {
          const s = byRoom.get(r.id);
          return (
            <li key={r.id}>
              {s ? (
                <Link href={`/admin/hotel/desk/${s.id}`} prefetch={false} className={`${card} block !p-3 border-l-4 !border-l-gold`}>
                  <span className="block text-lg font-bold">{r.number}</span>
                  <span className="block truncate text-sm font-medium">{s.guest_name}</span>
                  <span className="block text-xs text-muted">in {stamp.format(new Date(s.check_in_at))}{s.expected_out ? ` · out ${day.format(new Date(`${s.expected_out}T00:00:00Z`))}` : ""}</span>
                </Link>
              ) : (
                <div className={`${card} !p-3 border-l-4 !border-l-veg`}>
                  <span className="block text-lg font-bold">{r.number}</span>
                  <span className="block text-sm text-veg">Free</span>
                  <span className="block text-xs text-muted">{r.kind} · {formatMoney(Number(r.rate))}</span>
                </div>
              )}
            </li>
          );
        })}
        {active.length === 0 && <li className={`${card} col-span-full text-center text-muted`}>No rooms yet. Add them under Rooms and rates.</li>}
      </ul>

      <h2 className="mt-8 font-display text-2xl">Check a guest in</h2>
      <CheckInForm gst={settings.rooms ?? {}} rooms={free.map((r) => ({ id: r.id, label: `${r.number} · ${r.kind}`, rate: Number(r.rate) }))} bookings={(bookings.data as Booking[]).map((b) => ({ id: b.id, label: `${b.guest_name} · ${b.rooms} room${b.rooms > 1 ? "s" : ""} · ${b.check_in} to ${b.check_out}`, name: b.guest_name, phone: b.guest_phone, guests: b.guests, out: b.check_out }))} />
    </>
  );
}
