"use server";
import { updateTag } from "next/cache";
import { z } from "zod";
import { assertStaff } from "@/lib/admin/auth";
import { parseSections } from "@/lib/pos-config";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: boolean };

const cfg = z.object({
  discount_limit_pct: z.coerce.number().min(0).max(100),
  service_pct: z.coerce.number().min(0).max(30),
  packing: z.coerce.number().min(0).max(1000),
  late_minutes: z.coerce.number().int().min(1).max(240),
  cashiers: z.string().max(400),
  tables: z.coerce.number().int().min(1).max(200).default(30),
  sections: z.string().max(600),
});

/** Counter options (discount limit, service and packing charge, late alert, cashier names) and the optional manager PIN. */
export async function saveCounter(_: FormState, form: FormData): Promise<FormState> {
  const staff = await assertStaff();
  const v = (k: string) => String(form.get(k) ?? "");
  const p = cfg.safeParse({ discount_limit_pct: v("discount_limit_pct"), service_pct: v("service_pct"), packing: v("packing"), late_minutes: v("late_minutes"), cashiers: v("cashiers"), tables: v("tables") || "30", sections: v("sections") });
  if (!p.success) return { error: "Check the numbers: they must be within the limits shown." };
  const pin = v("pin").trim();
  if (pin && !/^\d{4,8}$/.test(pin)) return { error: "The PIN must be 4 to 8 digits." };
  const db = await createClient();
  const cashiers = p.data.cashiers.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 20);
  const { error } = await db.from("settings").upsert({ cafe_id: staff.cafeId, key: "private_counter", value: { ...p.data, cashiers, sections: parseSections(p.data.sections), round_off: form.get("round_off") === "on" } }, { onConflict: "cafe_id,key" });
  if (error) return { error: "Could not save. Please try again." };
  if (form.get("clear_pin") === "on") {
    const { error: e } = await db.rpc("set_manager_pin", { p_pin: "" });
    if (e) return { error: "Saved, but the PIN could not be cleared." };
  } else if (pin) {
    const { error: e } = await db.rpc("set_manager_pin", { p_pin: pin });
    if (e) return { error: "Saved, but the PIN could not be set. Please try again." };
  }
  updateTag("settings");
  return { ok: true };
}

/** Asked by the counter before a discount above the limit. The PIN is checked inside the database; it is never sent anywhere else. */
export async function verifyManagerPin(pin: string): Promise<{ ok: boolean; error?: string }> {
  await assertStaff(["owner", "manager", "kitchen"]);
  if (!/^\d{4,8}$/.test(pin)) return { ok: false, error: "Enter the 4 to 8 digit PIN." };
  const { data, error } = await (await createClient()).rpc("verify_manager_pin", { p_pin: pin });
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : "Could not check the PIN. Try again." };
  return data === true ? { ok: true } : { ok: false, error: "Wrong PIN." };
}
