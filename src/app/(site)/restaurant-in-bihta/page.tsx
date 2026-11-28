import Link from "next/link";
import { Suspense } from "react";
import { Faq } from "@/components/faq";
import { PageHeader } from "@/components/page-header";
import { getMenu } from "@/lib/data/menu";
import { getSettings } from "@/lib/data/site";
import { formatPrice, telHref } from "@/lib/format";
import { formatTime } from "@/lib/hours";
import { GOOGLE_REVIEW_URL } from "@/lib/reviews";
import { abs, breadcrumbLd, JsonLd, pageMeta } from "@/lib/seo";

// Landing page for people searching for a restaurant in Bihta. Facts only: no "best" or rating claims until real reviews exist.
export const metadata = pageMeta({
  title: "Restaurant in Bihta, Patna: dine in, banquet hall and rooms",
  description: "Birch is a restaurant with a banquet hall and rooms at Amhara, Bihta, Patna, near IDBI Bank. Kebabs, biryani, Indian mains, Chinese and pizza. Open every day.",
  path: "/restaurant-in-bihta",
});

const card = "rounded-[var(--radius-card)] border border-border bg-surface p-5";

async function Body() {
  const [s, menu] = await Promise.all([getSettings(), getMenu()]);
  const cats = menu.filter((c) => c.items.length);
  const all = cats.flatMap((c) => c.items);
  const min = Math.min(...all.filter((i) => i.price > 0).map((i) => i.price));
  const veg = all.filter((i) => i.is_veg).length;
  const hours = `${formatTime(s.hours.open)} to ${formatTime(s.hours.close)}`;
  const faq: [string, string][] = [
    ["Which is the best restaurant in Bihta?", `That is for our guests to say, and you can read their ratings on Google. Birch is a restaurant at ${s.contact.address}, open every day from ${hours}, with ${all.length} dishes from ${formatPrice(min)}, a banquet hall and rooms on the same premises.`],
    ["Where is Birch in Bihta?", `${s.contact.address}. Open it in Google Maps from the Contact page.`],
    ["What food does Birch serve?", `Tandoor kebabs, Indian mains, biryani, Chinese, pizzas, burgers, sandwiches, coffee, shakes and desserts. ${veg} dishes on the menu are vegetarian.`],
    ["Is there a banquet hall in Bihta?", "Yes. Birch has a banquet hall for weddings, receptions, engagements, birthdays and corporate events, with catering from our own kitchen."],
    ["Can I stay at Birch?", s.rooms ? `Yes. Birch has ${s.rooms.count} rooms with a double bed and a writing desk, from ${formatPrice(s.rooms.price)} plus ${s.rooms.gst_percent}% GST per night. You pay at the hotel.` : "Yes. Birch has guest rooms next to the restaurant. Call us to book."],
    ["What are the opening hours?", `Every day, ${hours}, with no weekly off.`],
  ];
  return (
    <>
      <JsonLd data={breadcrumbLd([["Restaurant in Bihta", "/restaurant-in-bihta"]])} />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", name: "Restaurant in Bihta, Patna", url: abs("/restaurant-in-bihta"), about: { "@id": abs("/#restaurant") }, inLanguage: "en-IN" }} />
      <p className="display text-2xl leading-snug text-foreground">
        Birch is a restaurant, banquet hall and guest rooms at Amhara, Bihta, Patna. We are open every day from {hours}, for dine in, takeaway and delivery.
      </p>
      <p className="mt-4 leading-relaxed text-muted">
        Find us at {s.contact.address}. Scan the QR code on your table to order, or order from the menu page for takeaway. Payment is made at the restaurant by cash or UPI.
      </p>

      <h2 className="mt-10 font-display text-3xl">What you can eat at Birch</h2>
      <p className="mt-2 text-muted">{all.length} dishes in {cats.length} sections, from {formatPrice(min)}. {veg} are vegetarian.</p>
      <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        {cats.map((c) => (
          <li key={c.id}>
            <Link href={`/menu/${c.slug}`} className="flex min-h-11 flex-col justify-center rounded-2xl border border-border bg-surface px-4 py-3 transition hover:border-brand">
              <span className="font-semibold">{c.name}</span>
              <span className="text-xs text-muted">{c.items.length} dishes from {formatPrice(Math.min(...c.items.filter((i) => i.price > 0).map((i) => i.price)))}</span>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 font-display text-3xl">More than a meal</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className={card}>
          <h3 className="font-semibold">Banquet hall</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">Weddings, receptions, engagements, birthdays and corporate events, with food from our own kitchen.</p>
          <Link href="/banquet" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand">Banquet details</Link>
        </section>
        <section className={card}>
          <h3 className="font-semibold">Rooms</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">{s.rooms ? `${s.rooms.count} rooms from ${formatPrice(s.rooms.price)} plus GST per night. Pay at the hotel.` : "Comfortable rooms next to the restaurant."}</p>
          <Link href="/rooms" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand">See the rooms</Link>
        </section>
      </div>

      <div className="mt-10">
        <Faq items={faq} />
      </div>

      <p className="mt-8 text-sm text-muted">
        Been to Birch? <a className="font-semibold text-brand underline-offset-4 hover:underline" href={GOOGLE_REVIEW_URL} target="_blank" rel="noopener noreferrer">Rate us on Google</a>. Questions? Call <a className="font-semibold text-brand" href={telHref(s.contact.phone)}>{s.contact.phone.replace("+91", "+91 ")}</a>.
      </p>
    </>
  );
}

export default function BihtaPage() {
  return (
    <main>
      <PageHeader narrow eyebrow="Dine in Bihta" title="Restaurant in Bihta" />
      <div className="mx-auto max-w-2xl px-4 py-8">
        <Suspense fallback={<div className="h-64 animate-pulse rounded bg-border" />}>
          <Body />
        </Suspense>
      </div>
    </main>
  );
}
