import { Suspense } from "react";
import { requireStaff } from "@/lib/admin/auth";
import { getSettings } from "@/lib/data/site";
import { Pos } from "./pos";

export const metadata = { title: "Counter billing", robots: { index: false, follow: false } };

async function Gate() {
  await requireStaff(["owner", "manager", "kitchen"]);
  const s = await getSettings();
  return <Pos shop={{ name: "Birch Restaurant", address: s.contact.address, phone: s.contact.phone, gstin: s.legal.gst_number, fssai: s.legal.fssai }} />;
}

export default function PosPage() {
  return (
    <main className="min-h-svh bg-background">
      <Suspense fallback={<p className="p-6">Loading…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}
