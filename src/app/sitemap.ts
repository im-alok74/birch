import type { MetadataRoute } from "next";
import { getMenu } from "@/lib/data/menu";
import { abs } from "@/lib/seo";

// Google ignores priority and changefreq, and a made-up lastModified is worse than none, so only URLs are listed.
// ponytail: /blog is left out until it has posts; add it back with the post pages.
const PAGES = ["/", "/menu", "/rooms", "/restaurant-in-bihta", "/banquet", "/offers", "/gallery", "/about", "/contact", "/privacy", "/terms", "/refund"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const categories = await getMenu(); // no catch: a failed read must error, not serve a sitemap missing the category pages
  return [...PAGES, ...categories.filter((c) => c.items.length).map((c) => `/menu/${c.slug}`)].map((p) => ({ url: abs(p) }));
}
