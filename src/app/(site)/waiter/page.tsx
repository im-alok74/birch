import Link from "next/link";
import { Suspense } from "react";
import { requireStaff } from "@/lib/admin/auth";
import { getMenu } from "@/lib/data/menu";
import { PublicMenu } from "../menu/public-menu";
import { WaiterModeOn } from "./waiter-mode-on";

export const metadata = { title: "Waiter order", robots: { index: false, follow: false } };

async function WaiterMenu() {
  // Any signed-in staff member (owner, manager, kitchen) can take an order for a guest.
  await requireStaff(["owner", "manager", "kitchen"]);
  const categories = await getMenu();
  return (
    <>
      <WaiterModeOn />
      <div className="border-b border-border bg-brand/10">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <p className="text-sm font-medium">
            <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-brand-foreground">Waiter order</span>{" "}
            Add the dishes, then enter the guest&apos;s name, phone and table number. It goes straight to the kitchen.
          </p>
          <Link href="/kitchen" className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold">← Back to the kitchen</Link>
        </div>
      </div>
      <PublicMenu categories={categories} summary="Taking an order for a guest" />
    </>
  );
}

export default function WaiterPage() {
  return (
    <main>
      <Suspense fallback={<p className="p-6">Loading…</p>}>
        <WaiterMenu />
      </Suspense>
    </main>
  );
}
