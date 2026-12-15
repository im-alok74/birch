"use client";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { BackIcon } from "./icons";

// The installed app (Add to home screen, or Install in Brave and Chrome) has no browser back button, so every screen
// carries its own. It steps back through the pages opened in this app, and when there is none (the app was just
// opened on this page) it goes to the page's parent instead.

type NavigationLike = { canGoBack?: boolean; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
const nav = () => (typeof window === "undefined" ? undefined : (window as unknown as { navigation?: NavigationLike }).navigation);

function subscribe(onChange: () => void) {
  const n = nav();
  n?.addEventListener?.("currententrychange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    n?.removeEventListener?.("currententrychange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/** True when there is an earlier page of this site to go back to. The Navigation API (Chrome, Edge, Brave, Safari 26)
 * counts only this site's pages; older browsers fall back to the history length, which can include another site. */
function canGoBack() {
  const n = nav();
  if (n && typeof n.canGoBack === "boolean") return n.canGoBack;
  return window.history.length > 1;
}

/** The parent of a path: /admin/hotel/desk/abc → /admin/hotel/desk. Top-level pages have none. */
export function parentPath(path: string, roots: string[] = ["/", "/admin", "/kitchen"]): string | undefined {
  if (roots.includes(path)) return undefined;
  const cut = path.replace(/\/+$/, "").replace(/\/[^/]*$/, "");
  return cut || "/";
}

/** What a press does: step back through history, open the fallback page, or nothing (the button is then hidden). */
export function backAction(history: boolean, fallback?: string): { kind: "back" } | { kind: "push"; href: string } | null {
  if (history) return { kind: "back" };
  return fallback ? { kind: "push", href: fallback } : null;
}

type Props = { label?: string; tone?: "light" | "dark"; compact?: boolean; className?: string };

export function BackButton({ fallback, label = "Back", tone = "light", compact = false, className = "" }: Props & { fallback?: string }) {
  const router = useRouter();
  const history = useSyncExternalStore(subscribe, canGoBack, () => false);
  const action = backAction(history, fallback);
  if (!action) return null;
  const look = tone === "dark" ? "border-white/25 bg-white/10 text-[#fbf6ef] hover:bg-white/15" : "border-border bg-surface text-foreground hover:bg-background";
  return (
    <button
      type="button"
      onClick={() => (action.kind === "back" ? router.back() : router.push(action.href))}
      aria-label={label === "Back" ? "Go back" : label}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border text-sm font-medium transition active:scale-95 print:hidden ${compact ? "w-11" : "px-3"} ${look} ${className}`}
    >
      <BackIcon width={18} height={18} />
      <span className={compact ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}

/** A back button that works out its own fallback from the address. Hidden on the top-level pages when there is no history. */
export function AutoBackButton({ roots, fallbacks, ...rest }: Props & { roots?: string[]; fallbacks?: Record<string, string> }) {
  const path = usePathname();
  return <BackButton fallback={fallbacks?.[path] ?? parentPath(path, roots)} {...rest} />;
}
