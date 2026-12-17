"use server";
import { z } from "zod";
import { assertStaff } from "@/lib/admin/auth";
import type { KotTicket } from "@/lib/kot-feed";
import { createClient } from "@/lib/supabase/server";

/** "missing" means the database does not have the kitchen tickets table yet (migration 0042 not run): the device keeps its copies. */
export type PushResult = { ok: boolean; keys: string[]; error?: "signin" | "missing" | "failed" };

const ticket = z.object({
  key: z.string().min(8).max(80),
  kotNo: z.number().int().min(1).max(9999),
  counter: z.string().regex(/^[A-Z]$/),
  table: z.string().max(20),
  guest: z.string().max(60),
  note: z.string().max(200),
  round: z.number().int().min(1).max(99),
  at: z.string().max(40),
  lines: z.array(z.object({ name: z.string().min(1).max(120), variant: z.string().max(60).nullable(), qty: z.number().int().min(1).max(99), addons: z.array(z.string().max(60)).max(20) })).min(1).max(60),
});

const missing = (code?: string) => code === "PGRST202" || code === "PGRST205" || code === "42P01" || code === "42883";

async function staffOrNull() {
  try {
    return await assertStaff(["owner", "manager", "kitchen"]);
  } catch {
    return null;
  }
}

/** Sends kitchen tickets made at the counter (possibly offline). Each is stored once, however often it is sent. */
export async function pushTickets(input: unknown): Promise<PushResult> {
  if (!(await staffOrNull())) return { ok: false, keys: [], error: "signin" };
  const list = z.array(ticket).max(50).safeParse(input);
  if (!list.success) return { ok: false, keys: [], error: "failed" };
  const { data, error } = await (await createClient()).rpc("push_kitchen_tickets", {
    p_tickets: list.data.map((t) => ({ key: t.key, kot_no: t.kotNo, counter: t.counter, table_no: t.table, guest: t.guest, note: t.note, round: t.round, placed_at: t.at, lines: t.lines })),
  });
  if (error) return { ok: false, keys: [], error: missing(error.code) ? "missing" : "failed" };
  return { ok: true, keys: (data as string[]) ?? [] };
}

/** The kitchen screen's list: tickets from the last 18 hours, newest first. */
export async function listTickets(): Promise<{ ok: boolean; tickets: KotTicket[]; error?: "signin" | "missing" | "failed" }> {
  if (!(await staffOrNull())) return { ok: false, tickets: [], error: "signin" };
  const { data, error } = await (await createClient())
    .from("kitchen_tickets")
    .select("key,kot_no,counter,table_no,guest,note,round,lines,placed_at,ready_at")
    .gte("placed_at", new Date(Date.now() - 18 * 3600_000).toISOString())
    .order("placed_at", { ascending: false })
    .limit(200);
  if (error) return { ok: false, tickets: [], error: missing(error.code) ? "missing" : "failed" };
  return {
    ok: true,
    tickets: (data ?? []).map((r) => ({
      key: r.key as string, kotNo: r.kot_no as number, counter: r.counter as string, table: (r.table_no as string) ?? "", guest: (r.guest as string) ?? "",
      note: (r.note as string) ?? "", round: r.round as number, at: r.placed_at as string, lines: r.lines as KotTicket["lines"], readyAt: (r.ready_at as string) ?? null,
    })),
  };
}

/** Marks tickets ready (or back to cooking). Sent in a batch so presses made offline go together when the connection is back. */
export async function setTicketsReady(input: unknown): Promise<{ ok: boolean; keys: string[] }> {
  if (!(await staffOrNull())) return { ok: false, keys: [] };
  const list = z.array(z.object({ key: z.string().min(8).max(80), ready: z.boolean() })).max(50).safeParse(input);
  if (!list.success) return { ok: false, keys: [] };
  const db = await createClient();
  const done: string[] = [];
  for (const r of list.data) {
    const { error } = await db.rpc("set_kitchen_ticket_ready", { p_key: r.key, p_ready: r.ready });
    if (!error) done.push(r.key);
    else if (missing(error.code)) break;
  }
  return { ok: true, keys: done };
}
