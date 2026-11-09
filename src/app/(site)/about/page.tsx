import { breadcrumbLd, JsonLd, pageMeta } from "@/lib/seo";
import { PageHeader } from "@/components/page-header";
import Link from "next/link";
import { Suspense } from "react";
import { getSettings } from "@/lib/data/site";

export const metadata = pageMeta({
  title: "About Birch, rooms, restaurant and banquet in Patna",
  description: "Birch is a restaurant, banquet and rooms at Amhara, Bihta, Patna. Food from the tandoor to pizza, banquet events and catering on request.",
  path: "/about",
});

// ponytail: copy limited to facts from the printed menu and cafe photos. Editable About text arrives in Phase 8.
async function Body() {
  const { legal, contact } = await getSettings();
  return (
    <div className="space-y-4 leading-relaxed text-muted">
      <p className="display text-2xl leading-snug text-foreground">
        Birch is a restaurant, banquet and guest rooms at Amhara, Bihta, Patna. {legal.tagline}.
      </p>
      <dl className="grid grid-cols-3 gap-3 text-sm">
        {[["Rooms", "Stay with us"], ["Banquet", "Weddings and events"], ["Catering", "On request"]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-border bg-surface p-3">
            <dt className="font-semibold text-foreground">{k}</dt>
            <dd className="mt-1 text-xs text-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        We serve tandoor kebabs, Indian mains, biryani, Chinese, pizzas, burgers, shakes and desserts, and you can order straight from your table by scanning the QR code on it.
      </p>
      <p>
        Come for a long dinner or a family celebration. Our dining room is warm and unhurried, and the banquet hall and rooms are right next door.
      </p>
      <p>
        Choice of cuisines, customised to your need. Catering is our other speciality: call {contact.phone.replace("+91", "+91 ")} or write to {contact.email}.
      </p>
      <p><Link href="/menu" className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground">See the menu</Link></p>
    </div>
  );
}

export default function AboutPage() {
  return (
    <main>
      <JsonLd data={breadcrumbLd([["About us", "/about"]])} />
      <PageHeader narrow eyebrow="Our story" title="About Birch" />
      <div className="mx-auto max-w-2xl px-4 py-8">
      <Suspense fallback={<div className="mt-4 h-40 animate-pulse rounded bg-border" />}>
        <Body />
      </Suspense>
      </div>
    </main>
  );
}
