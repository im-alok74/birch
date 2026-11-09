import type { Metadata } from "next";
import { env } from "@/env";
import type { SiteSettings } from "@/lib/data/site";

export const SITE_NAME = "Birch Restaurant";
const SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: "Birch Restaurant, Amhara, Bihta, Patna" };
export const abs = (path: string) => new URL(path, env.NEXT_PUBLIC_SITE_URL).toString();

/** Renders a schema.org JSON-LD script. Data is our own, serialised with `<` escaped. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** Title, description, canonical, Open Graph and Twitter tags in one place so no page forgets one. */
export function pageMeta({ title, description, path, absoluteTitle = false }: { title: string; description: string; path: string; absoluteTitle?: boolean }): Metadata {
  const full = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN", title: full, description, url: path, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title: full, description, images: ["/twitter-image"] },
  };
}

export function breadcrumbLd(trail: [name: string, path: string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [["Home", "/"], ...trail].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })),
  };
}

export function websiteLd() {
  return { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: abs("/"), inLanguage: "en-IN" };
}

const ADDRESS = {
  "@type": "PostalAddress",
  streetAddress: "19, Near IDBI Bank, Amhara",
  addressLocality: "Patna",
  addressRegion: "Bihar",
  postalCode: "801103",
  addressCountry: "IN",
};

/** Google asks for 1:1, 4:3 and 16:9 crops of the same photo. Cloudinary makes them from one upload. */
export function imageSet(url: string): string[] {
  return [[1200, 1200], [1200, 900], [1200, 675]].map(([w, h]) => url.replace("/upload/", `/upload/c_fill,g_auto,w_${w},h_${h},q_auto,f_jpg/`));
}

/** Facts shared by the restaurant, hotel and banquet entries, so name, address and phone never differ between them. */
function placeBase(s: SiteSettings, image?: string) {
  return {
    "@context": "https://schema.org",
    url: abs("/"),
    image: image ? imageSet(image) : undefined,
    telephone: s.contact.phone,
    email: s.contact.email,
    address: ADDRESS,
    geo: { "@type": "GeoCoordinates", latitude: s.delivery.lat, longitude: s.delivery.lng },
    hasMap: s.contact.maps_url,
    sameAs: [s.contact.instagram],
  };
}

/** Rooms page: a Hotel on the same premises as the restaurant. Only facts shown on the page. */
export function hotelLd(s: SiteSettings, price: number, image?: string) {
  return {
    ...placeBase(s, image),
    "@type": "Hotel",
    "@id": abs("/rooms#hotel"),
    name: `${SITE_NAME} Rooms`,
    url: abs("/rooms"),
    description: "Guest rooms with a double bed and writing desk at Birch, Amhara, Bihta, Patna, next to the restaurant and banquet hall. Pay at the hotel.",
    numberOfRooms: s.rooms?.count,
    paymentAccepted: "Cash, UPI",
    containedInPlace: { "@id": abs("/#restaurant") },
    makesOffer: {
      "@type": "Offer",
      name: "Guest room, per night",
      price,
      priceCurrency: "INR",
      priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: "INR", unitText: "night" },
      itemOffered: { "@type": "HotelRoom", name: "Birch guest room", bed: { "@type": "BedDetails", typeOfBed: "Double bed", numberOfBeds: 1 } },
    },
  };
}

/** Banquet page: an event venue on the same premises. Capacity and prices are left out until they are published on the page. */
export function banquetLd(s: SiteSettings, image?: string) {
  return {
    ...placeBase(s, image),
    "@type": "EventVenue",
    "@id": abs("/banquet#venue"),
    name: `${SITE_NAME} Banquet Hall`,
    url: abs("/banquet"),
    description: "Banquet hall for weddings, receptions, engagements, birthdays and corporate events at Birch, Amhara, Bihta, Patna, with catering from our own kitchen.",
    containedInPlace: { "@id": abs("/#restaurant") },
  };
}

export function restaurantLd(s: SiteSettings, images: string[] = []) {
  return {
    ...placeBase(s, undefined),
    image: images.flatMap(imageSet),
    "@type": "Restaurant",
    "@id": abs("/#restaurant"),
    name: SITE_NAME,
    description: "Restaurant, banquet and rooms at Amhara, Bihta, Patna. Kebabs, Indian mains, biryani, Chinese, pizza, coffee and desserts. Dine in, takeaway and delivery.",
    logo: abs("/icon/512"),
    servesCuisine: ["Indian", "Mughlai", "Chinese", "Italian"],
    priceRange: "₹₹",
    hasMenu: abs("/menu"),
    paymentAccepted: "Cash, UPI",
    areaServed: [{ "@type": "City", name: "Patna" }, { "@type": "Place", name: "Bihta" }],
    containsPlace: [{ "@id": abs("/rooms#hotel") }, { "@id": abs("/banquet#venue") }],
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      opens: s.hours.open,
      closes: s.hours.close === "00:00" ? "23:59" : s.hours.close,
    },
    potentialAction: {
      "@type": "OrderAction",
      target: { "@type": "EntryPoint", urlTemplate: abs("/menu"), actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
      deliveryMethod: ["http://purl.org/goodrelations/v1#DeliveryModePickUp", ...(s.flags.delivery ? ["http://purl.org/goodrelations/v1#DeliveryModeOwnFleet"] : [])],
    },
  };
}
