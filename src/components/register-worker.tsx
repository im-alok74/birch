"use client";
import { useEffect } from "react";

/**
 * Installs the small background script (public/pos-sw.js) for guests. It keeps the site's scripts and styles on the phone, and
 * if the connection is slow it shows the last menu this phone saw instead of leaving the guest waiting. See that file.
 */
export function RegisterWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // After the page has finished loading, so it never competes with the menu itself.
    const t = setTimeout(() => void navigator.serviceWorker.register("/pos-sw.js").catch(() => {}), 3000);
    return () => clearTimeout(t);
  }, []);
  return null;
}
