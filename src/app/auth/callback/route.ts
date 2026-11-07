import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/customer";
import { createClient } from "@/lib/supabase/server";

/** Where Google sends the guest back to: swaps the one-time code for a session, then returns them to where they were. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  if (code) {
    const { error } = await (await createClient()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  return NextResponse.redirect(new URL("/login?error=google", origin));
}
