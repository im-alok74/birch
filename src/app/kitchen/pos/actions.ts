"use server";
import { z } from "zod";
import { assertStaff } from "@/lib/admin/auth";
import { createClient } from "@/lib/supabase/server";

const bill = z.object({
  key: z.string().min(8).max(80),
  billNo: z.string().regex(/^[A-Z]-\d{6,9}$/),
  placedAt: z.string().max(40),
  orderType: z.enum(["dine_in", "takeaway"]),
  table: z.string().max(20),
  name: z.string().max(60),
  pay: z.enum(["cash", "upi", "split", "later"]),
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
  tax: z.number().min(0),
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
        tax: v.tax,
        total: v.total,
        lines: v.lines.map((l) => ({ item_id: l.itemId, name: l.name, variant_name: l.variantName, unit_price: l.unitPrice, qty: l.qty, addons: l.addons })),
      },
    });
    if (error) out.push({ key: v.key, ok: false, error: error.message });
    else out.push({ key: v.key, ok: true, invoiceNo: (data as { invoice_no?: string })?.invoice_no, renumbered: Boolean((data as { renumbered?: boolean })?.renumbered) });
  }
  return out;
}
