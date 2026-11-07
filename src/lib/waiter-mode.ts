"use client";
import { useSyncExternalStore } from "react";

// "Waiter mode": a signed-in staff member is typing in an order for a guest (from /waiter). The cart then starts empty of any
// remembered customer details, only offers dine in or takeaway, and sends the finished order to the kitchen screen.
// This only changes what the screen shows. The order is confirmed by the database because the person is signed-in staff.
let on = false;
const listeners = new Set<() => void>();

export function setWaiterMode(value: boolean) {
  if (on === value) return;
  on = value;
  listeners.forEach((l) => l());
}

export const useWaiterMode = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on,
    () => false,
  );
