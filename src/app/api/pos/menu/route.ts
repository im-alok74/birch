import { createHash } from "node:crypto";
import { assertStaff } from "@/lib/admin/auth";
import { parseCounter } from "@/lib/pos-config";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMenu } from "@/lib/data/menu";
import { getSettings } from "@/lib/data/site";
import type { PosMenu } from "@/lib/pos-menu";

/**
 * The counter billing menu: text only, no photos, no descriptions. The menu is already cached on the server, the
 * response carries an ETag, and the browser keeps its own copy, so the server does almost no work per counter.
 */
export async function GET(req: Request) {
  let staff;
  try {
    staff = await assertStaff(["owner", "manager", "kitchen"]);
  } catch {
    return new Response("Sign in as staff", { status: 401 });
  }
  // The counter options live in a staff-only setting; the cashier (kitchen role) cannot read it directly, so the server reads it for them.
  const [menu, s, cfg, pin, feat] = await Promise.all([
    getMenu(),
    getSettings(),
    createAdminClient().from("settings").select("value").eq("cafe_id", staff.cafeId).eq("key", "private_counter").maybeSingle(),
    (await createClient()).rpc("has_manager_pin"),
    // Card and round off need database update 0043; until it is run the counter keeps to cash, UPI and exact totals.
    (await createClient()).rpc("pos_features"),
  ]);
  const f = (feat.error ? {} : (feat.data ?? {})) as { card?: boolean; round_off?: boolean };
  const body: PosMenu = {
    counter: parseCounter(cfg.data?.value, pin.data === true),
    features: { card: f.card === true, round_off: f.round_off === true },
    tax: { gst_percent: s.tax.gst_percent, inclusive: Boolean((s.tax as { inclusive?: boolean }).inclusive) },
    categories: menu
      .map((c) => ({
        id: c.id,
        name: c.name,
        items: c.items.map((i) => ({
          id: i.id,
          name: i.name,
          veg: i.is_veg,
          price: i.price,
          mrp: i.price_on_request,
          out: i.sold_out,
          variants: i.variants.filter((v) => v.available).map((v) => ({ id: v.id, name: v.name, price: Number(v.price) })),
          addons: i.addons,
        })),
      }))
      .filter((c) => c.items.length > 0),
  };
  const json = JSON.stringify(body);
  const etag = `"${createHash("sha1").update(json).digest("hex").slice(0, 16)}"`;
  const headers = { ETag: etag, "Cache-Control": "private, no-cache", "Content-Type": "application/json" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(json, { headers });
}
