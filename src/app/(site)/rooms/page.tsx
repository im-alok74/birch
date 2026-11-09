import Image from "next/image";
import { Suspense } from "react";
import { Faq } from "@/components/faq";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/data/site";
import { formatPrice, telHref, waHref } from "@/lib/format";
import { ROOM_PHOTO } from "@/lib/media";
import { breadcrumbLd, hotelLd, JsonLd, pageMeta } from "@/lib/seo";
import { RoomBooking } from "./room-booking";

export const metadata = pageMeta({
  title: "Rooms in Bihta, Patna",
  description: "Comfortable rooms at Birch, Amhara, Bihta, Patna, next to our restaurant and banquet hall. Send a booking request online, we confirm by phone, and first-time guests get a discount.",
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
    <>
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1fr_1.1fr] md:py-14">
      <JsonLd data={hotelLd(s, r.price, ROOM_PHOTO)} />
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
            <li>• Amhara, Bihta, Patna, near IDBI Bank</li>
          </ul>
        </div>
        <ol className="mt-5 grid grid-cols-3 gap-2 text-center text-sm">
          {["Pick your dates", "We call to confirm", "Pay at the hotel"].map((t, i) => (
            <li key={t} className="rounded-2xl border border-border bg-surface px-2 py-3">
              <span className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-foreground">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        <p className="mt-2 text-center text-xs text-muted">Nothing is paid online. Cash or UPI at the hotel.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-5 text-sm font-semibold" href={telHref(s.contact.phone)}>Call {s.contact.phone.replace("+91", "+91 ")}</a>
          <a className="inline-flex min-h-11 items-center rounded-full bg-[#1f7a4d] px-5 text-sm font-semibold text-white" href={waHref(s.contact.whatsapp, "Hi Birch, I would like to book a room. ")} target="_blank" rel="noopener noreferrer">WhatsApp us</a>
        </div>
      </div>
      {/* The form reads today's date, so it renders in the browser. Its own Suspense keeps the rest of the page in the server HTML. */}
      <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sand" />}>
        <RoomBooking total={r.count} whatsapp={s.contact.whatsapp} discountPercent={r.first_stay_discount_percent} />
      </Suspense>
    </div>
    <div className="mx-auto max-w-3xl px-4 pb-14">
      <Faq
        items={[
          ["How much is a room at Birch?", `A room costs ${formatPrice(r.price)} plus ${r.gst_percent}% GST per night. First-time guests get ${r.first_stay_discount_percent}% off.`],
          ["How do I book a room?", `Send a booking request on this page with your dates. We call you to confirm. You can also call ${s.contact.phone} or message us on WhatsApp.`],
          ["Do I pay online?", "No. Nothing is paid online. You pay at the hotel by cash or UPI."],
          ["How many rooms does Birch have?", `${r.count} rooms, each with a double bed and a writing desk.`],
          ["Is there a restaurant on the premises?", "Yes. The Birch restaurant and banquet hall are next to the rooms, at Amhara, Bihta, Patna, near IDBI Bank."],
        ]}
      />
    </div>
    </>
  );
}

export default function RoomsPage() {
  return (
    <main>
      <JsonLd data={breadcrumbLd([["Rooms", "/rooms"]])} />
      <PageHeader eyebrow="Stay with us" title="Rooms">Comfortable rooms next to the restaurant. Book in a minute, pay when you arrive.</PageHeader>
      <Suspense fallback={<div className="mx-auto max-w-5xl px-4 py-14"><div className="h-96 animate-pulse rounded-3xl bg-sand" /></div>}>
        <Rooms />
      </Suspense>
    </main>
  );
}
