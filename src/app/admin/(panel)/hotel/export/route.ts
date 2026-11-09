import { assertStaff } from "@/lib/admin/auth";
import { csvResponse, fetchAll } from "@/lib/admin/fetch-all";
import { createClient } from "@/lib/supabase/server";

type Booking = { guest_name: string; guest_phone: string; check_in: string; check_out: string; rooms: number; guests: number; nights: number; total: number | string; discount: number | string; status: string; note: string | null; created_at: string };
type Enquiry = { guest_name: string; guest_phone: string; event_type: string; event_date: string | null; guests: number | null; status: string; note: string | null; created_at: string };
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

/** Every room booking or banquet enquiry as a CSV file (`?kind=bookings` or `?kind=enquiries`). Owner and manager only. */
export async function GET(request: Request) {
  try {
    await assertStaff();
  } catch {
    return new Response("Not allowed", { status: 403 });
  }
  const db = await createClient();
  try {
    if (new URL(request.url).searchParams.get("kind") === "enquiries") {
      const rows = await fetchAll<Enquiry>((a, b) => db.from("banquet_enquiries").select("guest_name,guest_phone,event_type,event_date,guests,status,note,created_at").order("created_at", { ascending: false }).order("id").range(a, b));
      return csvResponse("birch-banquet-enquiries.csv", ["Name", "Phone", "Event", "Event date", "Guests", "Status", "Note", "Sent (IST)"], rows.map((e) => [e.guest_name, e.guest_phone, e.event_type, e.event_date ?? "", e.guests ?? "", e.status, e.note ?? "", when.format(new Date(e.created_at))]));
    }
    const rows = await fetchAll<Booking>((a, b) => db.from("room_bookings").select("guest_name,guest_phone,check_in,check_out,rooms,guests,nights,total,discount,status,note,created_at").order("created_at", { ascending: false }).order("id").range(a, b));
    return csvResponse("birch-room-bookings.csv", ["Name", "Phone", "Check in", "Check out", "Rooms", "Guests", "Nights", "Total (INR, incl. GST)", "Discount", "Status", "Note", "Requested (IST)"], rows.map((r) => [r.guest_name, r.guest_phone, r.check_in, r.check_out, r.rooms, r.guests, r.nights, Number(r.total).toFixed(2), Number(r.discount).toFixed(2), r.status, r.note ?? "", when.format(new Date(r.created_at))]));
  } catch {
    return new Response("Could not load the data.", { status: 500 });
  }
}
