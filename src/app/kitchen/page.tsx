import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/admin/login/actions";
import { requireStaff } from "@/lib/admin/auth";
import { parseCounter } from "@/lib/pos-config";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { KitchenBoard } from "./kitchen-board";

export const metadata = { title: "Kitchen", robots: { index: false, follow: false } };

async function Gate() {
  const staff = await requireStaff(["owner", "manager", "kitchen"]);
  // The late-order alert minutes live in a staff-only setting the kitchen role cannot read itself, so the server reads it.
  const { data: cfg } = await createAdminClient().from("settings").select("value").eq("cafe_id", staff.cafeId).eq("key", "private_counter").maybeSingle();
  const { data } = await (await createClient()).from("items").select("id,name,sold_out,variants:item_variants(id,name,available,sort)").order("name");
  return (
    <KitchenBoard
      lateMinutes={parseCounter(cfg?.value).late_minutes}
      dishes={(data ?? []).map((d) => ({
        id: d.id as string,
        name: d.name as string,
        soldOut: Boolean(d.sold_out),
        sizes: [...((d.variants ?? []) as { id: string; name: string; available: boolean; sort: number }[])].sort((a, b) => a.sort - b.sort).map((v) => ({ id: v.id, name: v.name, available: v.available })),
      }))}
      actions={
        <>
          <Link href="/kitchen/kots" className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Table tickets</Link>
          <Link href="/kitchen/pos" className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Counter billing</Link>
          {staff.role !== "kitchen" && (
            <>
              <Link href="/admin/menu" className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Menu control</Link>
              <Link href="/admin" className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Admin</Link>
            </>
          )}
          {staff.role === "kitchen" && (
            <Link href="/admin" className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Dashboard</Link>
          )}
          <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Website</Link>
          <form action={signOut}>
            <button className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]">Sign out</button>
          </form>
        </>
      }
    />
  );
}

export default function KitchenPage() {
  return (
    <Suspense fallback={<div className="min-h-svh bg-background p-6"><div className="h-40 animate-pulse rounded-2xl bg-sand" /></div>}>
      <Gate />
    </Suspense>
  );
}
