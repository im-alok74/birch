"use client";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import type { ReactNode } from "react";

/** Loads only the animation features we use, and turns motion into plain fades for reduced-motion users. */
export function MotionProvider({ children, full = false }: { children: ReactNode; full?: boolean }) {
  return (
    <LazyMotion features={full ? () => import("./motion-max").then((m) => m.default) : domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * Marketing sections are always visible. They used to start at opacity 0 and fade in once JavaScript ran, which left
 * the page blank on slow or older computers. The props stay so existing callers keep working.
 */
export function Reveal({ children, className }: { children: ReactNode; delay?: number; className?: string }) {
  return <div className={className}>{children}</div>;
}
