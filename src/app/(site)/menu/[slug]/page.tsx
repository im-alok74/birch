import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getMenu } from "@/lib/data/menu";
import { formatPrice, priceOrMrp } from "@/lib/format";
import { abs, breadcrumbLd, JsonLd, pageMeta } from "@/lib/seo";

const find = async (slug: string) => (await getMenu()).find((c) => c.slug === slug);
// MRP dishes (price 0) are left out of price ranges and structured data.
const range = (prices: number[]) => ({ min: Math.min(...prices.filter((p) => p > 0)), max: Math.max(...prices) });

// One page per menu category, so a search like "biryani in Patna" has a page that is about biryani.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const c = await find((await params).slug);
  if (!c || !c.items.length) return { title: "Menu", robots: { index: false } };
  const { min, max } = range(c.items.map((i) => i.price));
  const names = c.items.slice(0, 3).map((i) => i.name).join(", ");
  return pageMeta({
    title: `${c.name} in Bihta, Patna`,
    description: `${c.name} at Birch, Amhara, Bihta, Patna: ${c.items.length} dishes from ${formatPrice(min)} to ${formatPrice(max)}, including ${names}. Order online for dine in, takeaway or delivery.`,
    path: `/menu/${c.slug}`,
  });
}

async function Category({ params }: { params: Promise<{ slug: string }> }) {
  const c = await find((await params).slug);
  if (!c || !c.items.length) notFound();
  const { min, max } = range(c.items.map((i) => i.price));
  const veg = c.items.filter((i) => i.is_veg).length;
  const ld = {
    "@context": "https://schema.org",
    "@type": "MenuSection",
    name: c.name,
    url: abs(`/menu/${c.slug}`),
    hasMenuItem: c.items.map((i) => ({
      "@type": "MenuItem",
      name: i.name,
      description: i.description ?? undefined,
      offers: i.price > 0 ? { "@type": "Offer", price: i.price, priceCurrency: "INR" } : undefined,
      suitableForDiet: i.is_veg ? "https://schema.org/VegetarianDiet" : undefined,
    })),
  };
  return (
    <>
      <JsonLd data={breadcrumbLd([["Menu", "/menu"], [c.name, `/menu/${c.slug}`]])} />
      <JsonLd data={ld} />
      <PageHeader narrow eyebrow="Birch menu" title={c.name}>
        {c.items.length} dishes at Birch, Amhara, Bihta, Patna, from {formatPrice(min)} to {formatPrice(max)}
        {veg ? `. ${veg} vegetarian.` : "."}
      </PageHeader>
      <div className="mx-auto max-w-2xl px-4 py-8">
        <ul className="divide-y divide-border">
          {c.items.map((i) => (
            <li key={i.id} className="flex items-start justify-between gap-4 py-4">
              <div>
                <h2 className="font-semibold">
                  {i.name} <span className="text-xs font-normal text-muted">{i.is_veg ? "Veg" : "Non-veg"}</span>
                </h2>
                {i.description && <p className="mt-1 text-sm leading-relaxed text-muted">{i.description}</p>}
                {i.sold_out && <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted">Sold out today</p>}
              </div>
              <p className="shrink-0 font-semibold tabular-nums">{priceOrMrp(i.price)}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-muted">Prices in rupees, taxes as applicable.</p>
        <Link href="/menu" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand px-6 text-sm font-semibold text-brand-foreground">Order from the full menu</Link>
      </div>
    </>
  );
}

export default function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <main>
      <Suspense fallback={<div className="mx-auto max-w-2xl px-4 py-14"><div className="h-64 animate-pulse rounded bg-border" /></div>}>
        <Category params={params} />
      </Suspense>
    </main>
  );
}
