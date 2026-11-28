import { createPublicClient } from "@/lib/supabase/admin";

/**
 * Runs once a day from Vercel (see vercel.json). A free Supabase project is paused after a week with no database activity, which
 * would take the whole restaurant offline until someone restores it by hand. One tiny read a day makes that impossible.
 * Set CRON_SECRET in Vercel and Vercel sends it along, so only Vercel can call this.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
  const { error } = await createPublicClient().from("settings").select("key").limit(1);
  return Response.json({ ok: !error }, { status: error ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
