"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markDineIn } from "@/lib/bench";

// The one QR code on every table points here. It remembers "this guest is dining in" and opens the menu;
// the guest adds dishes, then enters their name, phone and table number when they order.
export default function Scan() {
  const router = useRouter();
  useEffect(() => {
    markDineIn();
    router.replace("/menu");
  }, [router]);
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="font-display text-3xl">Welcome to Birch</p>
      <p className="mt-2 text-muted">Opening the menu…</p>
      <Link href="/menu" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-brand px-6 text-sm font-semibold text-brand-foreground">Open the menu</Link>
    </main>
  );
}
