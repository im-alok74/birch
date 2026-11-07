"use client";
import { useEffect } from "react";
import { setWaiterMode } from "@/lib/waiter-mode";

/** Switches the cart into waiter mode while this page is open, and back when the waiter leaves. */
export function WaiterModeOn() {
  useEffect(() => {
    setWaiterMode(true);
    return () => setWaiterMode(false);
  }, []);
  return null;
}
