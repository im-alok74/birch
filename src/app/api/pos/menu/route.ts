import { createHash } from "node:crypto";
import { assertStaff } from "@/lib/admin/auth";
import { getMenu } from "@/lib/data/menu";
import { getSettings } from "@/lib/data/site";
import type { PosMenu } from "@/lib/pos-menu";

/**
 * The counter billing menu: text only, no photos, no descriptions. The menu is already cached on the server, the
 * response carries an ETag, and the browser keeps its own copy, so the server does almost no work per counter.
 */
export async function GET(req: Request) {
  try {
    await assertStaff(["owner", "manager", "kitchen"]);
  } catch {
    return new Response("Sign in as staff", { status: 401 });
  }
  const [menu, s] = await Promise.all([getMenu(), getSettings()]);
  const body: PosMenu = {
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
