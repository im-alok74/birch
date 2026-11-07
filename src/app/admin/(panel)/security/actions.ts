"use server";
import { updateTag } from "next/cache";
import { assertStaff } from "@/lib/admin/auth";
import { env } from "@/env";
import { createClient } from "@/lib/supabase/server";

type FormState = { error?: string; ok?: boolean };

const KINDS = ["dine_in", "takeaway", "delivery", "room", "banquet"] as const;

/** True when Google sign-in is switched on in the Supabase project (the public auth settings say so). */
export async function googleConfigured() {
  try {
    const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY }, cache: "no-store", signal: AbortSignal.timeout(5000) });
    return res.ok && Boolean(((await res.json()) as { external?: { google?: boolean } }).external?.google);
  } catch {
    return false;
  }
}

/** Owner only: Google sign-in on or off, and which kinds of request need it. */
export async function saveSecurity(_: FormState, form: FormData): Promise<FormState> {
  const staff = await assertStaff(["owner"]);
  const enabled = form.get("google_login") === "on";
  if (enabled && !(await googleConfigured())) {
    return { error: "Google sign-in is not switched on in Supabase yet, so turning this on would lock guests out. Finish the Google setup first (see the README), then try again." };
  }
  const require_google = Object.fromEntries(KINDS.map((k) => [k, enabled && form.get(`req_${k}`) === "on"]));
  const { error } = await (await createClient()).from("settings").upsert({ cafe_id: staff.cafeId, key: "security", value: { google_login: enabled, require_google } }, { onConflict: "cafe_id,key" });
  if (error) return { error: "Could not save. Please try again." };
  updateTag("settings");
  return { ok: true };
}
