import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/admin/login/actions";
import { requireStaff } from "@/lib/admin/auth";
import { parseCounter } from "@/lib/pos-config";
import { createAdminClient } from "@/lib/supabase/admin";
import { KotBoard } from "./kot-board";

export const metadata = { title: "Kitchen tickets", robots: { index: false, follow: false } };

const pill = "inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-4 text-sm font-medium text-[#fbf6ef]";

async function Gate() {
  const staff = await requireStaff(["owner", "manager", "kitchen"]);
  const { data: cfg } = await createAdminClient().from("settings").select("value").eq("cafe_id", staff.cafeId).eq("key", "private_counter").maybeSingle();
  return (
    <KotBoard
      lateMinutes={parseCounter(cfg?.value).late_minutes}
      actions={
        <>
          <Link href="/kitchen" className={pill}>Online orders</Link>
          {staff.role !== "kitchen" && <Link href="/kitchen/pos" className={pill}>Counter</Link>}
          <form action={signOut}>
            <button className={pill}>Sign out</button>
          </form>
        </>
      }
    />
  );
}

export default function KotsPage() {
  return (
    <Suspense fallback={<div className="min-h-svh bg-background p-6"><div className="h-40 animate-pulse rounded-2xl bg-sand" /></div>}>
      <Gate />
    </Suspense>
  );
}
