import Image from "next/image";
import { Suspense } from "react";
import { Faq } from "@/components/faq";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/data/site";
import { telHref, waHref } from "@/lib/format";
import { BANQUET_PHOTO } from "@/lib/media";
import { banquetLd, breadcrumbLd, JsonLd, pageMeta } from "@/lib/seo";
import { BanquetForm } from "./banquet-form";

export const metadata = pageMeta({
  title: "Banquet hall in Bihta, Patna for weddings and events",
  description: "A banquet hall for weddings, receptions, engagements, birthdays and corporate events at Birch, Amhara, Bihta, Patna, with our own kitchen. Send an enquiry and we call you back with a quote.",
  path: "/banquet",
});

async function Banquet() {
  const s = await getSettings();
  const { contact } = s;
  return (
    <>
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1.1fr_1fr] md:py-14">
      <JsonLd data={banquetLd(s, BANQUET_PHOTO)} />
      <div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] shadow-card">
          <Image src={BANQUET_PHOTO} alt="The Birch banquet hall, set with white chair covers and a flower-framed stage" fill priority sizes="(min-width: 768px) 50vw, 92vw" className="object-cover" />
        </div>
        <div className="mt-5 rounded-3xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-display text-3xl">For every big day</h2>
          <p className="mt-2 leading-relaxed text-muted">
            Weddings and receptions, engagements and ring ceremonies, birthdays and anniversaries, and corporate events. The hall is next to our restaurant, so the food comes from the Birch kitchen, and guests from out of town can stay in our rooms.
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            <li>• Stage with floral backdrop and soft lighting</li>
            <li>• Catering from our own kitchen, menus planned with you</li>
            <li>• Rooms on the same premises for family and guests</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {["Weddings", "Receptions", "Engagements", "Birthdays", "Anniversaries", "Corporate"].map((t) => <span key={t} className="rounded-full bg-sand px-3 py-1 text-xs font-semibold">{t}</span>)}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-5 text-sm font-semibold" href={telHref(contact.phone)}>Call {contact.phone.replace("+91", "+91 ")}</a>
            <a className="inline-flex min-h-11 items-center rounded-full bg-[#1f7a4d] px-5 text-sm font-semibold text-white" href={waHref(contact.whatsapp, "Hi Birch, I would like to ask about the banquet hall. ")} target="_blank" rel="noopener noreferrer">WhatsApp us</a>
          </div>
        </div>
        <ol className="mt-5 grid grid-cols-3 gap-2 text-center text-sm">
          {["Send your date", "We call with a quote", "Confirm in writing"].map((t, i) => (
            <li key={t} className="rounded-2xl border border-border bg-surface px-2 py-3">
              <span className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-foreground">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
      </div>
      {/* The form reads today's date, so it renders in the browser. Its own Suspense keeps the rest of the page in the server HTML. */}
      <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sand" />}>
        <BanquetForm whatsapp={contact.whatsapp} />
      </Suspense>
    </div>
    <div className="mx-auto max-w-3xl px-4 pb-14">
      <Faq
        items={[
          ["What events can I hold at the Birch banquet hall?", "Weddings and receptions, engagements and ring ceremonies, birthdays, anniversaries and corporate events."],
          ["Who does the catering?", "The food comes from the Birch kitchen, and the menu is planned with you."],
          ["How do I get a quote?", `Send your date and occasion with the enquiry form on this page. We call you back with the details and a quote. You can also call ${contact.phone} or message us on WhatsApp.`],
          ["Can my guests stay nearby?", "Yes. Birch has rooms on the same premises for family and guests from out of town."],
          ["Where is the banquet hall?", `${contact.address}.`],
        ]}
      />
    </div>
    </>
  );
}

export default function BanquetPage() {
  return (
    <main>
      <JsonLd data={breadcrumbLd([["Banquet hall", "/banquet"]])} />
      <PageHeader eyebrow="Celebrate with us" title="Banquet hall">Tell us the occasion and the date. We will call you with the details and a quote.</PageHeader>
      <Suspense fallback={<div className="mx-auto max-w-5xl px-4 py-14"><div className="h-96 animate-pulse rounded-3xl bg-sand" /></div>}>
        <Banquet />
      </Suspense>
    </main>
  );
}
