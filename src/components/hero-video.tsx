"use client";
import { useEffect, useState } from "react";
import { HERO_VIDEO } from "@/lib/hero";

type Conn = { saveData?: boolean; effectiveType?: string };

/**
 * Looping background video for the home hero. It is only fetched on a good connection and when the visitor has not asked to save
 * data or reduce motion, so the free Cloudinary bandwidth is spent on people who will actually see it. Everyone else sees the poster
 * photo behind it (always there).
 */
export function HeroVideo() {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      const c = (navigator as Navigator & { connection?: Conn }).connection;
      const slow = c?.saveData === true || (c?.effectiveType !== undefined && c.effectiveType !== "4g");
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setPlay(!slow && !calm);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  if (!play) return null;
  return (
    <video aria-hidden autoPlay muted loop playsInline preload="metadata" className="absolute inset-0 -z-10 h-full w-full object-cover">
      <source src={HERO_VIDEO} />
    </video>
  );
}
