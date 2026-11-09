import { breadcrumbLd, JsonLd, pageMeta } from "@/lib/seo";
import { PageHeader } from "@/components/page-header";
import Image from "next/image";
import { Suspense } from "react";
import { Reveal } from "@/components/motion";
import { getGallery } from "@/lib/data/site";

export const metadata = pageMeta({
  title: "Gallery: inside Birch, Patna",
  description: "Photos of Birch Restaurant, banquet hall and rooms at Amhara, Bihta, Patna.",
  path: "/gallery",
});

async function Grid() {
  const images = await getGallery();
  if (!images.length) return <p className="py-16 text-center text-muted">Photos are coming soon.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {images.map((g, i) => (
        <li key={g.id}>
          <Reveal delay={(i % 3) * 0.05}>
            <Image src={g.url} alt={`Inside Birch restaurant, photo ${i + 1}`} width={g.width} height={g.height} sizes="(min-width: 768px) 33vw, 50vw" placeholder="blur" blurDataURL={g.blur} className="aspect-[3/4] w-full rounded-[var(--radius-card)] object-cover" />
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

export default function GalleryPage() {
  return (
    <main>
      <JsonLd data={breadcrumbLd([["Gallery", "/gallery"]])} />
      <PageHeader eyebrow="Inside Birch" title="Gallery">A look around Birch: the restaurant, the banquet hall and our rooms.</PageHeader>
      <div className="mx-auto max-w-5xl px-4 py-8">
      <Suspense fallback={<div className="grid grid-cols-2 gap-3 md:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-[var(--radius-card)] bg-border" />)}</div>}>
        <Grid />
      </Suspense>
      </div>
    </main>
  );
}
