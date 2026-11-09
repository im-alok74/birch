import { card } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { getSettings } from "@/lib/data/site";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { StatusButtons } from "./status-buttons";

// Reads the signed-in session on every request, so this route is not an instant (prerendered) navigation.
export const instant = false;
export const metadata = { title: "Hotel and banquet" };

type Booking = {
  id: string; guest_name: string; guest_phone: string; check_in: string; check_out: string; rooms: number; guests: number; note: string | null;
  nights: number; total: number | string; discount: number | string; first_stay: boolean; status: "requested" | "confirmed" | "completed" | "cancelled"; created_at: string;
};
type Enquiry = { id: string; guest_name: string; guest_phone: string; event_type: string; event_date: string | null; guests: number | null; note: string | null; status: "new" | "contacted" | "booked" | "closed"; created_at: string };

const BOOKING_COLS = "id,guest_name,guest_phone,check_in,check_out,rooms,guests,note,nights,total,discount,first_stay,status,created_at";
const day = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const d = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
const chip: Record<string, string> = { requested: "bg-gold/25 text-gold-text", confirmed: "bg-veg/15 text-veg", completed: "bg-border text-muted", cancelled: "bg-nonveg/10 text-nonveg", new: "bg-gold/25 text-gold-text", contacted: "bg-info/15 text-info", booked: "bg-veg/15 text-veg", closed: "bg-border text-muted" };
const contact = (phone: string) => (
  <>
    <a className="text-brand underline" href={`tel:${phone}`}>{phone}</a>
    <span className="text-muted"> · </span>
    <a className="inline-flex min-h-11 items-center text-brand underline" href={`https://web.whatsapp.com/send?phone=${phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
  </>
);

export default async function HotelPage() {
  await requireStaff();
  const db = await createClient();
  const [open, past, enquiries, s] = await Promise.all([
    db.from("room_bookings").select(BOOKING_COLS).in("status", ["requested", "confirmed"]).order("check_in").limit(100),
    db.from("room_bookings").select(BOOKING_COLS).in("status", ["completed", "cancelled"]).order("created_at", { ascending: false }).limit(15),
    db.from("banquet_enquiries").select("id,guest_name,guest_phone,event_type,event_date,guests,note,status,created_at").in("status", ["new", "contacted", "booked"]).order("created_at", { ascending: false }).limit(50),
    getSettings(),
  ]);
  if (open.error || past.error || enquiries.error) throw new Error("Could not load the hotel bookings.");
  const bookings = open.data as unknown as Booking[];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const total = s.rooms?.count ?? 15;
  const tonight = bookings.filter((b) => b.status === "confirmed" && b.check_in <= today && b.check_out > today).reduce((n, b) => n + b.rooms, 0);
  const waiting = bookings.filter((b) => b.status === "requested").length;

  const bookingCard = (b: Booking, actions: boolean) => (
    <li key={b.id} className={`${card} !p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-semibold">{b.guest_name} <span className="text-sm font-normal text-muted">· {b.guests} guest{b.guests > 1 ? "s" : ""}</span></p>
          <p className="text-sm">{contact(b.guest_phone)}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${chip[b.status]}`}>{b.status}</span>
      </div>
      <p className="mt-2 text-base">
        <b>{d(b.check_in)} to {d(b.check_out)}</b> · {b.nights} night{b.nights > 1 ? "s" : ""} · {b.rooms} room{b.rooms > 1 ? "s" : ""}
      </p>
      <p className="mt-1 text-sm text-muted">
        Total {formatMoney(Number(b.total))} incl. GST{Number(b.discount) > 0 ? ` · first-stay discount ${formatMoney(Number(b.discount))}` : ""}{b.first_stay ? " · first stay" : ""} · requested {stamp.format(new Date(b.created_at))}
      </p>
      {b.note && <p className="mt-2 rounded-lg bg-sand p-2 text-sm">Note: {b.note}</p>}
      {actions && (
        <div className="mt-3">
          <StatusButtons
            kind="booking"
            id={b.id}
            options={b.status === "requested" ? [{ to: "confirmed", label: "Confirm" }, { to: "cancelled", label: "Cancel", danger: true }] : [{ to: "completed", label: "Checked out" }, { to: "cancelled", label: "Cancel", danger: true }]}
          />
        </div>
      )}
    </li>
  );

  return (
    <>
      <h1 className="display text-4xl md:text-5xl">Hotel and banquet</h1>
      <p className="mt-1 text-sm text-muted">Booking requests from the Rooms page and enquiries from the Banquet page. Call the guest to confirm; payment is taken at the hotel.</p>

      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        <p className={`${card} !p-3`}><span className="display block text-3xl tabular-nums">{tonight}<span className="text-lg text-muted"> / {total}</span></span><span className="text-xs text-muted">rooms booked tonight</span></p>
        <p className={`${card} !p-3`}><span className="display block text-3xl tabular-nums">{waiting}</span><span className="text-xs text-muted">waiting for you to confirm</span></p>
        <p className={`${card} !p-3`}><span className="display block text-3xl tabular-nums">{enquiries.data.filter((e) => e.status === "new").length}</span><span className="text-xs text-muted">new banquet enquiries</span></p>
      </div>

      <h2 className="mt-8 font-display text-2xl">Room bookings</h2>
      <ul className="mt-2 space-y-3">
        {bookings.map((b) => bookingCard(b, true))}
        {bookings.length === 0 && <li className={`${card} text-center text-muted`}>No open booking requests.</li>}
      </ul>

      <h2 className="mt-8 font-display text-2xl">Banquet enquiries</h2>
      <ul className="mt-2 space-y-3">
        {(enquiries.data as unknown as Enquiry[]).map((e) => (
          <li key={e.id} className={`${card} !p-4`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-lg font-semibold">{e.guest_name} <span className="text-sm font-normal text-muted">· {e.event_type}</span></p>
                <p className="text-sm">{contact(e.guest_phone)}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${chip[e.status]}`}>{e.status}</span>
            </div>
            <p className="mt-2 text-base">
              {e.event_date ? <b>{d(e.event_date)}</b> : "Date not fixed"}{e.guests ? ` · about ${e.guests} guests` : ""} <span className="text-sm text-muted">· sent {stamp.format(new Date(e.created_at))}</span>
            </p>
            {e.note && <p className="mt-2 rounded-lg bg-sand p-2 text-sm">Note: {e.note}</p>}
            <div className="mt-3">
              <StatusButtons
                kind="enquiry"
                id={e.id}
                options={e.status === "new" ? [{ to: "contacted", label: "I called them" }, { to: "closed", label: "Close", danger: true }] : e.status === "contacted" ? [{ to: "booked", label: "Booked" }, { to: "closed", label: "Close", danger: true }] : [{ to: "closed", label: "Close" }]}
              />
            </div>
          </li>
        ))}
        {enquiries.data.length === 0 && <li className={`${card} text-center text-muted`}>No open enquiries.</li>}
      </ul>

      {past.data.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-2xl">Recently closed bookings</h2>
          <ul className="mt-2 space-y-3 opacity-80">{(past.data as unknown as Booking[]).map((b) => bookingCard(b, false))}</ul>
        </>
      )}
    </>
  );
}
