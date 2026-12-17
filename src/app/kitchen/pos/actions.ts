"use server";
import { z } from "zod";
import { assertStaff } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const bill = z.object({
  key: z.string().min(8).max(80),
  billNo: z.string().regex(/^[A-Z]-\d{6,9}$/),
  placedAt: z.string().max(40),
  orderType: z.enum(["dine_in", "takeaway"]),
  table: z.string().max(20),
  name: z.string().max(60),
  pay: z.enum(["cash", "upi", "card", "split", "later"]),
  cashAmount: z.number().min(0).default(0),
  upiAmount: z.number().min(0).default(0),
  cashier: z.string().max(30).default(""),
  lines: z
    .array(
      z.object({
        itemId: z.string().max(60),
        name: z.string().min(1).max(120),
        variantName: z.string().max(60).nullable(),
        unitPrice: z.number().min(0).max(100000),
        qty: z.number().int().min(1).max(99),
        addons: z.array(z.object({ id: z.string().max(60), name: z.string().max(60), price: z.number().min(0).max(100000) })).max(20),
      }),
    )
    .min(1)
    .max(60),
  subtotal: z.number(),
  discount: z.number().min(0).default(0),
  note: z.string().max(200).default(""),
  edits: z.string().max(400).default(""),
  buyer: z.object({ name: z.string().max(100), gstin: z.string().max(15), address: z.string().max(200) }).optional(),
  tax: z.number().min(0),
  roundOff: z.number().gt(-1).lt(1).default(0),
  total: z.number(),
});

export type SyncResult = { key: string; ok: boolean; invoiceNo?: string; renumbered?: boolean; error?: string };

/** Sends counter bills that were made on the device (possibly offline). Each is checked and stored by the database. */
export async function syncBills(input: unknown): Promise<SyncResult[]> {
  // A signed-out device gets a clear answer instead of an error, so the screen can ask the cashier to sign in again.
  try {
    await assertStaff(["owner", "manager", "kitchen"]);
  } catch {
    return [{ key: "", ok: false, error: "signin" }];
  }
  const parsed = z.array(z.unknown()).max(20).safeParse(input);
  if (!parsed.success) return [];
  const db = await createClient();
  const out: SyncResult[] = [];
  for (const raw of parsed.data) {
    const b = bill.safeParse(raw);
    const key = typeof (raw as { key?: unknown })?.key === "string" ? (raw as { key: string }).key : "";
    if (!b.success) {
      out.push({ key, ok: false, error: "Bill data is not valid" });
      continue;
    }
    const v = b.data;
    const { data, error } = await db.rpc("pos_sync_bill", {
      p_bill: {
        key: v.key,
        bill_no: v.billNo,
        placed_at: v.placedAt,
        order_type: v.orderType,
        table: v.table,
        name: v.name,
        pay: v.pay,
        cash_amount: v.cashAmount,
        upi_amount: v.upiAmount,
        cashier: v.cashier,
        subtotal: v.subtotal,
        discount: v.discount,
        note: v.note,
        edits: v.edits,
        buyer_name: v.buyer?.name ?? "",
        buyer_gstin: v.buyer?.gstin ?? "",
        buyer_address: v.buyer?.address ?? "",
        tax: v.tax,
        // Sent only when there is one, so a bill without round off still syncs to a database without update 0043.
        ...(v.roundOff ? { round_off: v.roundOff } : {}),
        total: v.total,
        lines: v.lines.map((l) => ({ item_id: l.itemId, name: l.name, variant_name: l.variantName, unit_price: l.unitPrice, qty: l.qty, addons: l.addons })),
      },
    });
    if (error) out.push({ key: v.key, ok: false, error: error.message });
    else out.push({ key: v.key, ok: true, invoiceNo: (data as { invoice_no?: string })?.invoice_no, renumbered: Boolean((data as { renumbered?: boolean })?.renumbered) });
  }
  return out;
}

export type VoidResult = { ok: boolean; found?: boolean; error?: string };

/**
 * Cancels a bill that was already made. The manager PIN is checked inside the database (a cashier cannot cancel without it).
 * If no PIN is set, only an owner or manager may cancel. The sale stays in the records, marked cancelled with its reason.
 */
export async function voidBill(input: { key: string; reason: string; pin: string }): Promise<VoidResult> {
  const staff = await assertStaff(["owner", "manager", "kitchen"]);
  const p = z.object({ key: z.string().min(8).max(80), reason: z.string().trim().min(3).max(120), pin: z.string().max(8) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Type a reason (at least 3 letters)." };
  const db = await createClient();
  const { data: has } = await db.rpc("has_manager_pin");
  if (has === true) {
    if (!/^\d{4,8}$/.test(p.data.pin)) return { ok: false, error: "Enter the manager PIN." };
    const { data: good, error } = await db.rpc("verify_manager_pin", { p_pin: p.data.pin });
    if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Could not check the PIN. Try again." };
    if (good !== true) return { ok: false, error: "Wrong PIN." };
  } else if (staff.role === "kitchen") {
    return { ok: false, error: "Set a manager PIN in Admin, Counter and billing, or ask the owner or manager to cancel this bill." };
  }
  const admin = createAdminClient();
  const { data: o } = await admin.from("orders").select("id,status,note").eq("cafe_id", staff.cafeId).eq("idempotency_key", p.data.key).maybeSingle();
  if (!o) return { ok: true, found: false }; // the bill never reached the server: the counter just drops it from its queue
  if (o.status === "cancelled") return { ok: true, found: true };
  const { error } = await admin.from("orders").update({ status: "cancelled", note: `${o.note ?? ""} | CANCELLED: ${p.data.reason}`.slice(0, 600) }).eq("id", o.id);
  if (error) return { ok: false, error: "Could not cancel the bill. Try again." };
  return { ok: true, found: true };
}
