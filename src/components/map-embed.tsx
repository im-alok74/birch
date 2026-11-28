"use client";
import { useEffect, useRef, useState } from "react";

/**
 * The Google map is about 1.5 MB of someone else's scripts, so it is not fetched with the page. It starts loading by itself when
 * you scroll within a screen or so of it, and fades in once it is ready. Nobody has to tap anything.
 */
export function MapEmbed({ className = "" }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Very old browsers have no IntersectionObserver: load the map straight away rather than never.
    if (!("IntersectionObserver" in window)) {
      const t = setTimeout(() => setNear(true), 0);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} className={`${className} relative overflow-hidden bg-sand`}>
      {!ready && (
        <div aria-hidden className="absolute inset-0 flex animate-pulse items-center justify-center text-brand/40">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
        </div>
      )}
      {near && (
        <iframe
          title="Birch on Google Maps"
          referrerPolicy="no-referrer-when-downgrade"
          onLoad={() => setReady(true)}
          className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
          src={`https://www.google.com/maps?q=${encodeURIComponent("Birch Restaurant & Events, Amhara, Patna")}&output=embed`}
        />
      )}
    </div>
  );
}
