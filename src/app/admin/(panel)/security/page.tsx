import { requireStaff } from "@/lib/admin/auth";
import type { Security } from "@/lib/data/site";
import { createClient } from "@/lib/supabase/server";
import { googleConfigured } from "./actions";
import { SecurityForm } from "./security-form";

// Reads the signed-in session on every request, so this route is not an instant (prerendered) navigation.
export const instant = false;
export const metadata = { title: "Security" };

export default async function SecurityPage() {
  await requireStaff(["owner"]);
  const [{ data }, ready] = await Promise.all([(await createClient()).from("settings").select("value").eq("key", "security").maybeSingle(), googleConfigured()]);
  const security = (data?.value ?? { google_login: false, require_google: {} }) as Security;
  return (
    <>
      <h1 className="mb-1 display text-4xl">Security</h1>
      <p className="mb-4 text-sm text-muted">Stop prank orders and fake bookings by asking guests to sign in with Google first. Guests who browse the menu are never asked.</p>
      <SecurityForm security={security} ready={ready} />
    </>
  );
}
