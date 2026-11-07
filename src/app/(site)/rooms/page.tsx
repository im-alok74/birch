import Image from "next/image";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/data/site";
import { formatPrice, telHref, waHref } from "@/lib/format";
import { ROOM_PHOTO } from "@/lib/media";
import { pageMeta } from "@/lib/seo";
import { RoomBooking } from "./room-booking";

export const metadata = pageMeta({
  title: "Rooms at Birch, Amhara Patna",
  description: "Comfortable rooms at Birch, Amhara, Patna, next to our restaurant and banquet hall. Send a booking request online, we confirm by phone, and first-time guests get a discount.",
  path: "/rooms",
});

async function Rooms() {
  const s = await getSettings();
  const r = s.rooms;
  if (!r)
    return (
      <p className="mx-auto max-w-2xl px-4 py-16 text-center text-muted">
        Room booking opens soon. Please call us on <a className="text-brand underline" href={telHref(s.contact.phone)}>{s.contact.phone}</a>.
      </p>
    );
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1fr_1.1fr] md:py-14">
      <div>
        <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] shadow-card">
          <Image src={ROOM_PHOTO} alt="A Birch guest room with a double bed, writing desk and warm lighting" fill priority sizes="(min-width: 768px) 40vw, 92vw" className="object-cover" />
        </div>
        <div className="mt-5 rounded-3xl border border-border bg-surface p-5 shadow-card">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="display text-5xl tabular-nums">{formatPrice(r.price)}</span>
            <span className="text-muted">+ GST per room, per night</span>
          </p>
          <p className="mt-3 inline-flex rounded-full bg-gold px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#1f2b25]">{r.first_stay_discount_percent}% off for a first-time guest</p>
          <ul className="mt-4 space-y-2 text-sm">
            <li>• {r.count} rooms, double bed, writing desk and chair</li>
            <li>• Our restaurant and banquet hall are right here</li>
            <li>• Amhara, Patna, near IDBI Bank</li>
          </ul>
        </div>
        <ol className="mt-5 space-y-2 text-sm text-muted">
          <li><b className="text-foreground">1.</b> Choose your dates and send a request.</li>
          <li><b className="text-foreground">2.</b> We call you to confirm.</li>
          <li><b className="text-foreground">3.</b> Pay at the hotel (cash or UPI). Nothing is paid online.</li>
        </ol>
        <p className="mt-4 text-sm">
          Prefer to talk? <a className="font-medium text-brand underline" href={telHref(s.contact.phone)}>Call {s.contact.phone.replace("+91", "+91 ")}</a> or{" "}
          <a className="font-medium text-brand underline" href={waHref(s.contact.whatsapp, "Hi Birch, I would like to book a room. ")} target="_blank" rel="noopener noreferrer">WhatsApp us</a>.
        </p>
      </div>
      <RoomBooking total={r.count} whatsapp={s.contact.whatsapp} discountPercent={r.first_stay_discount_percent} />
    </div>
  );
}

export default function RoomsPage() {
  return (
    <main>
      <PageHeader eyebrow="Stay with us" title="Rooms">Comfortable rooms next to the restaurant. Book in a minute, pay when you arrive.</PageHeader>
      <Suspense fallback={<div className="mx-auto max-w-5xl px-4 py-14"><div className="h-96 animate-pulse rounded-3xl bg-sand" /></div>}>
        <Rooms />
      </Suspense>
    </main>
  );
}
