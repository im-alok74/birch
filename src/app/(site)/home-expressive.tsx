import { openMinutes } from "@/lib/hours";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { StayTeaser } from "./stay-teaser";
import { SplitText, Wave } from "@/components/fx/fx";
import { CountUp, Magnetic } from "@/components/fx/fx-client";
import { ArrowIcon, BagIcon, QrIcon, ScooterIcon } from "@/components/icons";
import { Reveal } from "@/components/motion";
import { OpenBadge } from "@/components/open-badge";
import { OrderCta } from "@/components/order-cta";
import { getMenu } from "@/lib/data/menu";
import { getGallery, getSettings } from "@/lib/data/site";
import { BANQUET_PHOTO, FEAST_PHOTO, HERO_PHOTO, ROOM_PHOTO } from "@/lib/media";
import { formatPrice } from "@/lib/format";
import { Announcement, Catering, Faq, OffersTeaser, Picks, Visit, primary, wrap } from "./home-sections";

const ghostLight = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-brand px-7 text-base font-semibold text-brand transition hover:bg-brand/10 active:scale-95";

const doors = [
  { href: "/menu", label: "Dine", sub: "Order from your table", img: HERO_PHOTO, alt: "The Birch entrance lit up at night", offset: "md:mt-0" },
  { href: "/rooms", label: "Stay", sub: "15 rooms, from ₹2,500", img: ROOM_PHOTO, alt: "A Birch guest room", offset: "mt-8 md:mt-14" },
  { href: "/banquet", label: "Celebrate", sub: "Banquet hall", img: BANQUET_PHOTO, alt: "The Birch banquet hall", offset: "md:mt-6" },
];

async function HeroX() {
  const s = await getSettings();
  return (
    <>
      <Announcement open={s.hours.open} close={s.hours.close} />
      <section className="relative isolate overflow-hidden bg-background text-foreground">
        <div aria-hidden className="absolute inset-0 -z-10" style={{ background: "radial-gradient(60% 50% at 90% 10%, rgb(47 107 79 / 0.14), transparent 70%), radial-gradient(45% 45% at 4% 96%, rgb(201 162 91 / 0.22), transparent 70%), linear-gradient(180deg, #fcf8ee 0%, #f8f1de 100%)" }} />
        <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute -left-24 bottom-0 -z-10 h-[30rem] w-[30rem] -rotate-12 text-brand/[0.06]" fill="currentColor"><path d="M21 3C11 3 4 8.5 4 16c0 1.4.3 2.7.8 3.8C6.6 15.7 10 12.4 15 10.5c-3.3 2.3-6 5.5-7.6 9.7 1.2.5 2.4.8 3.6.8 6 0 10-6 10-18z" /></svg>
        <div className={`${wrap} pb-14 pt-12 md:pb-20 md:pt-16`}>
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-6">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold-text">Birch · Amhara, Patna</p>
            <h1 className="display mt-4 text-[clamp(3.2rem,9.5vw,7rem)] leading-[0.98] tracking-tight">
              <span className="block"><SplitText text="One roof," /></span>
              <span className="block text-brand italic"><SplitText text="every occasion." delay={260} /></span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted md:text-lg">
              Kebabs, biryani and Indian mains from our own kitchen. A banquet hall for the big day. Rooms for the family that travels in.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Magnetic><OrderCta hours={s.hours} className={primary} /></Magnetic>
              <Magnetic><Link href="/rooms" className={ghostLight}>Book a room</Link></Magnetic>
              <OpenBadge hours={s.hours} />
            </div>
            <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <div><dt className="text-muted">Rooms</dt><dd className="display text-2xl">15 · from ₹2,500</dd></div>
              <div><dt className="text-muted">Kitchen</dt><dd className="display text-2xl">Our own</dd></div>
              <div><dt className="text-muted">Banquet</dt><dd className="display text-2xl">Your own hall</dd></div>
            </dl>
          </div>
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div aria-hidden className="absolute -right-6 -top-6 h-40 w-40 rounded-full border-2 border-dashed border-gold/70 [animation:spin_40s_linear_infinite]" />
            <div className="relative aspect-[4/5] overflow-hidden rounded-t-[999px] rounded-b-[2rem] border-4 border-gold/70 bg-sand shadow-card">
              <Image src={FEAST_PHOTO} alt="Biryani, kebabs, naan and curries on a Birch table" fill priority sizes="(min-width: 1024px) 40vw, 90vw" className="object-cover" />
            </div>
            <div className="absolute -bottom-5 -left-4 w-32 overflow-hidden rounded-[1.4rem] border-4 border-background shadow-card md:-left-10 md:w-44">
              <Image src={ROOM_PHOTO} alt="A Birch guest room" width={352} height={470} sizes="176px" className="aspect-[3/4] h-auto w-full object-cover" />
            </div>
            <p className="absolute -right-2 bottom-10 rounded-full bg-espresso px-4 py-2 text-sm font-semibold text-[#fbf6ef] shadow-card md:-right-6 [animation:bob_5s_ease-in-out_infinite]">Biryani · Kebabs · Banquets</p>
          </div>
          </div>
          <ul className="mt-14 grid grid-cols-3 gap-3 md:mt-14 md:gap-6">
            {doors.map((d) => (
              <li key={d.label} className={d.offset}>
                <Link href={d.href} className="group relative block aspect-[3/5] overflow-hidden rounded-t-[999px] rounded-b-[1.5rem] border-2 border-gold/60 bg-sand shadow-card md:aspect-[4/5] md:border-4">
                  <Image src={d.img} alt={d.alt} fill priority sizes="(min-width: 1024px) 380px, 33vw" className="object-cover transition duration-700 group-hover:scale-105" />
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
                  <span className="absolute inset-x-0 bottom-0 p-3 text-white md:p-6">
                    <span className="display block text-[1.05rem] leading-none sm:text-2xl md:text-5xl">{d.label}</span>
                    <span className="mt-1 hidden text-sm opacity-90 md:block">{d.sub}</span>
                    <span className="mt-2 hidden items-center gap-1 text-sm font-semibold text-gold md:inline-flex">Open <ArrowIcon width={16} height={16} className="transition group-hover:translate-x-1" /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

const tiles = ["bg-brand text-brand-foreground", "bg-gold text-[#14352c]", "bg-espresso text-[#fbf6ef]", "bg-sand text-foreground"];

async function CategoriesX() {
  const menu = await getMenu();
  return (
    <section className={`${wrap} pt-20`}>
      <Reveal>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold-text">The menu</p>
        <h2 className="display mt-2 text-5xl leading-[0.95] md:text-7xl">What are you <em className="text-brand">craving?</em></h2>
      </Reveal>
      <ul className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {menu.slice(0, 12).map((c, i) => (
          <li key={c.id} className="tilt">
            <Link href={`/menu#${c.slug}`} className={`group relative flex min-h-36 flex-col justify-between gap-2 overflow-hidden rounded-[2rem] p-4 md:aspect-square md:p-5 ${c.image ? "bg-espresso text-white" : tiles[i % tiles.length]}`}>
              {c.image && (
                <>
                  <Image src={c.image.url} alt="" fill sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw" className="object-cover transition duration-500 group-hover:scale-110" />
                  <span aria-hidden className={`absolute inset-0 ${["bg-brand/35", "bg-gold/25", "bg-black/20", "bg-black/10"][i % 4]} mix-blend-multiply`} />
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                </>
              )}
              <span aria-hidden className={`display relative text-6xl leading-none md:text-8xl ${c.image ? "opacity-0" : "opacity-40"}`}>{c.name.charAt(0)}</span>
              <span className="relative">
                <span className="block text-lg font-semibold leading-tight">{c.name}</span>
                <span className="text-xs opacity-80">{c.items.length} items</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {menu.length > 12 && (
        <Link href="/menu" className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-foreground/25 px-6 text-base font-semibold transition hover:bg-foreground/5 active:scale-95">
          See all {menu.length} sections <ArrowIcon width={18} height={18} />
        </Link>
      )}
    </section>
  );
}

async function WaysX() {
  const s = await getSettings();
  const ways = [
    { Icon: QrIcon, n: "01", title: "Dine in", text: "Scan the QR on your table. Your name, your number, done. The kitchen gets it instantly.", cls: "bg-brand text-brand-foreground" },
    { Icon: BagIcon, n: "02", title: "Takeaway", text: "Order from your phone, walk in when it's ready. No queue, no waiting at the counter.", cls: "bg-gold text-[#14352c]" },
    ...(s.flags.delivery ? [{ Icon: ScooterIcon, n: "03", title: "Delivery", text: `${formatPrice(s.delivery.base_fare)} for the first ${s.delivery.base_km} km, ${formatPrice(s.delivery.per_km)} per km after. Priced by distance, like a ride app.`, cls: "bg-espresso text-[#fbf6ef]" }] : []),
  ];
  return (
    <section className={`${wrap} pt-20`}>
      <Reveal>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold-text">Order your way</p>
        <h2 className="display mt-2 text-5xl leading-[0.95] md:text-7xl">However you <em className="text-brand">like it.</em></h2>
      </Reveal>
      <ul className="stack mt-10 space-y-6">
        {ways.map(({ Icon, n, title, text, cls }, i) => (
          <li key={title} style={{ "--n": i } as React.CSSProperties}>
            <Link href="/menu" className={`group flex min-h-[20rem] flex-col justify-between rounded-[2.5rem] p-7 shadow-card md:min-h-[24rem] md:p-12 ${cls}`}>
              <span className="flex items-start justify-between">
                <span className="display text-7xl leading-none opacity-40 md:text-9xl">{n}</span>
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-current/10"><Icon width={28} height={28} /></span>
              </span>
              <span>
                <span className="display block text-6xl leading-none md:text-8xl">{title}</span>
                <span className="mt-4 block max-w-md text-base opacity-85 md:text-lg">{text}</span>
                <span className="mt-5 inline-flex items-center gap-2 font-semibold">Start an order <ArrowIcon width={20} height={20} className="transition group-hover:translate-x-2" /></span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function StatsX() {
  const [menu, s] = await Promise.all([getMenu(), getSettings()]);
  const dishes = menu.reduce((n, c) => n + c.items.length, 0);
  const open = openMinutes(s.hours.open, s.hours.close);
  const stats = [
    { n: dishes, label: "dishes on the menu" },
    { n: menu.length, label: "menu sections" },
    { n: s.flags.delivery ? 3 : 2, label: "ways to order" },
    { n: Math.floor(open / 60), suffix: open % 60 >= 30 ? "½" : "", label: "hours open, every day" },
  ];
  return (
    <section className="mt-24 bg-brand text-brand-foreground">
      <Wave className="-mb-px text-background" />
      <ul className={`${wrap} grid grid-cols-2 gap-8 py-14 md:grid-cols-4`}>
        {stats.map((x) => (
          <li key={x.label}>
            <CountUp to={x.n} suffix={x.suffix} className="display block text-7xl leading-none md:text-8xl" />
            <span className="mt-2 block text-sm font-medium opacity-90">{x.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ScanX() {
  const steps = [
    ["Scan", "Point your camera at the QR on your table. The menu opens with your table already attached."],
    ["Choose", "Pick dishes, add a note, give your name and number. That's all we need."],
    ["Enjoy", "Watch it go from received to ready, live. Pay at the counter when you're done."],
  ];
  return (
    <section className="bg-espresso py-20 text-[#fbf6ef]">
      <div className={`${wrap} grid items-center gap-12 lg:grid-cols-2`}>
        <Reveal className="mx-auto">
          <div className="scan flex h-64 w-64 items-center justify-center rounded-[2.5rem] bg-[#fbf6ef] text-[#14352c] md:h-80 md:w-80">
            <QrIcon width={170} height={170} strokeWidth={1.2} />
          </div>
        </Reveal>
        <div>
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">Table ordering</p>
            <h2 className="display mt-2 text-5xl leading-[0.95] md:text-7xl">Scan. Choose. <em className="text-gold">Enjoy.</em></h2>
          </Reveal>
          <ol className="mt-8 space-y-4">
            {steps.map(([t, d], i) => (
              <li key={t}>
                <Reveal delay={i * 0.1}>
                  <div className="flex items-start gap-4 rounded-3xl border border-white/10 bg-white/5 p-5">
                    <span className="display flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gold text-2xl text-[#14352c]">{i + 1}</span>
                    <div>
                      <h3 className="text-xl font-semibold">{t}</h3>
                      <p className="mt-1 text-[#d9cbbd]">{d}</p>
                    </div>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

async function ReelX() {
  const gallery = await getGallery();
  if (gallery.length < 4) return null;
  const shots = gallery.filter((_, i) => i !== 3 && i !== 5);
  const row = (rev: boolean) => (
    <div className="overflow-hidden">
      <div className={`marquee flex w-max gap-4 ${rev ? "marquee-rev" : ""}`} style={{ animationDuration: "70s" }}>
        {[...shots, ...shots, ...shots].map((g, i) => (
          <Image key={i} src={g.url} alt="" width={g.width} height={g.height} sizes="260px" placeholder="blur" blurDataURL={g.blur} className="tilt h-60 w-48 shrink-0 rounded-[2rem] object-cover md:h-80 md:w-60" />
        ))}
      </div>
    </div>
  );
  return (
    <section className="pt-20" aria-label="Photos of the restaurant">
      <div className={wrap}>
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold-text">Inside Birch</p>
          <h2 className="display mt-2 text-5xl leading-[0.95] md:text-7xl">Come sit <em className="text-brand">with us.</em></h2>
        </Reveal>
      </div>
      <div className="mt-10 space-y-4">{row(false)}{row(true)}</div>
      <div className={`${wrap} mt-6`}>
        <Link href="/gallery" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand">See all photos <ArrowIcon width={18} height={18} /></Link>
      </div>
    </section>
  );
}

async function ClosingX() {
  const s = await getSettings();
  return (
    <section className="relative mt-24 overflow-hidden bg-espresso text-[#fbf6ef]">
      <Wave className="-mb-px text-background" />
      <Image src={HERO_PHOTO} alt="" fill sizes="100vw" className="-z-0 object-cover opacity-25" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-espresso via-espresso/70 to-espresso" />
      <div className={`${wrap} relative flex min-h-[70svh] flex-col items-start justify-center gap-8 py-20`}>
        <h2 className="display text-[clamp(3.6rem,15vw,10rem)] leading-[0.88]">
          <span className="block"><SplitText text="See you" /></span>
          <span className="block text-gold italic"><SplitText text="at the table." delay={300} /></span>
        </h2>
        <Magnetic><OrderCta hours={s.hours} className={primary} /></Magnetic>
      </div>
    </section>
  );
}

export function HomeExpressive() {
  return (
    <main>
      <div className="scroll-bar" aria-hidden />
      <Suspense fallback={<div className="min-h-[80svh] bg-espresso" />}>
        <HeroX />
      </Suspense>
      <Suspense>
        <CategoriesX />
        <Picks />
        <StayTeaser />
        <WaysX />
        <StatsX />
      </Suspense>
      <ScanX />
      <Suspense>
        <ReelX />
        <Catering />
        <OffersTeaser />
        <Faq />
        <Visit />
      </Suspense>
      <ClosingX />
    </main>
  );
}
