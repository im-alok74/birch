import Image from "next/image";
import Link from "next/link";
import { ArrowIcon } from "@/components/icons";
import { BANQUET_PHOTO, ROOM_PHOTO } from "@/lib/media";
import { getSettings } from "@/lib/data/site";
import { formatPrice } from "@/lib/format";

/** The home page's door to the hotel and the banquet hall: two photo cards. Prices come from the database settings. */
export async function StayTeaser() {
  const { rooms } = await getSettings();
  const card = "group relative isolate flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-[2rem] p-6 text-white shadow-card md:min-h-[30rem] md:p-8";
  return (
    <section aria-labelledby="stay-title" className="mx-auto max-w-6xl px-4 pt-20">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold-text">Stay and celebrate</p>
      <h2 id="stay-title" className="display mt-2 text-5xl leading-[0.95] md:text-7xl">
        More than a <em className="text-brand">meal.</em>
      </h2>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Link href="/rooms" className={card}>
          <Image src={ROOM_PHOTO} alt="A Birch guest room" fill sizes="(min-width: 768px) 45vw, 92vw" className="-z-10 object-cover transition duration-700 group-hover:scale-105" />
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-[#14352c]/90 via-[#14352c]/35 to-transparent" />
          {rooms && (
            <span className="mb-3 inline-flex w-fit rounded-full bg-gold px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#1f2b25]">
              {rooms.first_stay_discount_percent}% off your first stay
            </span>
          )}
          <h3 className="display text-4xl md:text-5xl">Rooms</h3>
          <p className="mt-2 max-w-sm text-white/85">
            {rooms ? `${rooms.count} comfortable rooms from ${formatPrice(rooms.price)} + GST a night.` : "Comfortable rooms next to the restaurant."}
          </p>
          <span className="mt-4 inline-flex items-center gap-2 font-semibold">Book a room <ArrowIcon width={18} height={18} className="transition group-hover:translate-x-1" /></span>
        </Link>
        <Link href="/banquet" className={card}>
          <Image src={BANQUET_PHOTO} alt="The Birch banquet hall" fill sizes="(min-width: 768px) 45vw, 92vw" className="-z-10 object-cover transition duration-700 group-hover:scale-105" />
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-[#14352c]/90 via-[#14352c]/35 to-transparent" />
          <h3 className="display text-4xl md:text-5xl">Banquet hall</h3>
          <p className="mt-2 max-w-sm text-white/85">Weddings, receptions, birthdays and corporate events, with our own kitchen.</p>
          <span className="mt-4 inline-flex items-center gap-2 font-semibold">Plan your event <ArrowIcon width={18} height={18} className="transition group-hover:translate-x-1" /></span>
        </Link>
      </div>
    </section>
  );
}
