import { Suspense } from "react";
import { getGallery, getSettings, templateOf } from "@/lib/data/site";
import { JsonLd, pageMeta, restaurantLd, websiteLd } from "@/lib/seo";
import { HomeExpressive } from "./home-expressive";
import { HomeMinimal } from "./home-minimal";

export const metadata = pageMeta({
  title: "Birch Restaurant, Patna | Food, Banquet, Rooms & Table Ordering",
  absoluteTitle: true,
  description: "Birch Restaurant, Banquet and Rooms at Amhara, Patna. Kebabs, Indian mains, biryani, Chinese, pizza, coffee and desserts. Dine in, takeaway or delivery.",
  path: "/",
});

async function Schema() {
  const [s, g] = await Promise.all([getSettings(), getGallery()]);
  return (
    <>
      <JsonLd data={restaurantLd(s, g[0]?.url)} />
      <JsonLd data={websiteLd()} />
    </>
  );
}

/** Picks the look the owner chose in Admin > Design. */
async function Look() {
  return templateOf(await getSettings()) === "expressive" ? <HomeExpressive /> : <HomeMinimal />;
}

export default function Home() {
  return (
    <>
      <Suspense fallback={<div className="min-h-[90svh]" />}>
        <Look />
      </Suspense>
      <Suspense>
        <Schema />
      </Suspense>
    </>
  );
}
