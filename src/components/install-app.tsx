"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
const noopSubscribe = () => () => {};
const installed = () => window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
const platform = () => (/iPad|iPhone|iPod/.test(navigator.userAgent) ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "other");

/** "Get the app" button for Android and iOS. Birch is a web app (PWA), so this installs it to the home screen:
 *  Android/Chrome shows the native install prompt; iOS Safari has none, so it gets the Share → Add to Home Screen steps. Hidden once installed. */
export function InstallApp({ className = "", onDone }: { className?: string; onDone?: () => void }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [help, setHelp] = useState(false);
  const isInstalled = useSyncExternalStore(noopSubscribe, installed, () => true);
  const os = useSyncExternalStore(noopSubscribe, platform, () => "other");

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onDone = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onDone);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onDone);
    };
  }, []);

  if (isInstalled) return null;
  const steps =
    os === "ios"
      ? "iPhone / iPad: open this site in Safari, tap the Share button, then “Add to Home Screen”."
      : os === "android"
        ? "Android: open this site in Chrome, tap the ⋮ menu, then “Install app” (or “Add to Home screen”)."
        : "Android: Chrome menu ⋮ → “Install app”. iPhone: Safari Share button → “Add to Home Screen”.";
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => {
          if (prompt) {
            void prompt.prompt();
            setPrompt(null);
            onDone?.();
          } else setHelp((v) => !v);
        }}
        aria-expanded={help}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 text-sm font-semibold text-espresso transition hover:brightness-110 active:scale-95"
      >
        <span aria-hidden>↓</span> Get the Birch app
        <span className="text-xs font-normal opacity-70">Android &amp; iOS</span>
      </button>
      {help && !prompt && <p className="mt-2 max-w-xs text-xs leading-snug text-white/70">{steps}</p>}
    </div>
  );
}
