import Image from "next/image";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/data/site";
import { telHref, waHref } from "@/lib/format";
import { BANQUET_PHOTO } from "@/lib/media";
import { pageMeta } from "@/lib/seo";
import { BanquetForm } from "./banquet-form";

export const metadata = pageMeta({
  title: "Banquet hall at Birch, Amhara Patna",
  description: "A banquet hall for weddings, receptions, engagements, birthdays and corporate events at Birch, Amhara, Patna, with our own kitchen. Send an enquiry and we call you back with a quote.",
  path: "/banquet",
});

async function Banquet() {
  const { contact } = await getSettings();
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1.1fr_1fr] md:py-14">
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
          <p className="mt-4 text-sm">
            Prefer to talk? <a className="font-medium text-brand underline" href={telHref(contact.phone)}>Call {contact.phone.replace("+91", "+91 ")}</a> or{" "}
            <a className="font-medium text-brand underline" href={waHref(contact.whatsapp, "Hi Birch, I would like to ask about the banquet hall. ")} target="_blank" rel="noopener noreferrer">WhatsApp us</a>.
          </p>
        </div>
      </div>
      <BanquetForm whatsapp={contact.whatsapp} />
    </div>
  );
}

export default function BanquetPage() {
  return (
    <main>
      <PageHeader eyebrow="Celebrate with us" title="Banquet hall">Tell us the occasion and the date. We will call you with the details and a quote.</PageHeader>
      <Suspense fallback={<div className="mx-auto max-w-5xl px-4 py-14"><div className="h-96 animate-pulse rounded-3xl bg-sand" /></div>}>
        <Banquet />
      </Suspense>
    </main>
  );
}
