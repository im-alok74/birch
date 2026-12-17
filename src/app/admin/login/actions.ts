"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/customer";
import { staffEmail } from "@/lib/staff-id";
import { TOO_MANY, authAllowed } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error?: string };

/** Staff sign in with an email (or a short staff ID such as kitchen1) and password. Anyone without a staff role is signed straight back out. */
export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = staffEmail(form.get("email"));
  const password = String(form.get("password") ?? "");
  const wrong = { error: "Wrong email, ID or password, or this is not a staff account." };
  if (!email || !password) return wrong;
  if (!(await authAllowed(email))) return { error: TOO_MANY };
  const db = await createClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) return wrong;
  const { data } = await db.auth.getUser();
  const { data: role } = data.user ? await db.from("staff_roles").select("role").eq("user_id", data.user.id).maybeSingle() : { data: null };
  if (!role) {
    await db.auth.signOut({ scope: "local" });
    return wrong;
  }
  // A kitchen login goes straight to the kitchen tickets unless it was sent somewhere else.
  redirect(await nextPath(form, role.role === "kitchen" ? "/kitchen/kots" : "/admin"));
}

/** Where to go after sign-in: a `next` form field, else ?next= on the login page (from the Referer), limited to staff pages. */
async function nextPath(form: FormData, fallback = "/admin") {
  let next = form.get("next");
  if (!next) {
    try {
      next = new URL((await headers()).get("referer") ?? "").searchParams.get("next");
    } catch {
      next = null;
    }
  }
  const path = safeNext(next);
  return /^\/(admin|kitchen)(\/|\?|$)/.test(path) && !path.startsWith("/admin/login") ? path : fallback;
}

export async function signOut() {
  const db = await createClient();
  // "local": only this device signs out. The default ("global") would sign out every other device using the same account,
  // such as the kitchen screen and the counter, which looks like being logged out by itself.
  await db.auth.signOut({ scope: "local" });
  redirect("/admin/login");
}
