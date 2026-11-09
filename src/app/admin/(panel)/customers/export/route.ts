import { assertStaff } from "@/lib/admin/auth";
import { csvCell, fetchAll } from "@/lib/admin/fetch-all";
import { createClient } from "@/lib/supabase/server";

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

const cell = csvCell;

type Row = { phone: string; name: string | null; orders: number; spent: number | string; first_order: string; last_order: string };

/** Every customer as a CSV file. Owner and manager only. */
export async function GET(request: Request) {
  try {
    await assertStaff();
  } catch {
    return new Response("Not allowed", { status: 403 });
  }
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 40).replace(/[,()*%\\"]/g, "");
  let query = (await createClient()).from("customer_summary").select("phone,name,orders,spent,first_order,last_order").order("last_order", { ascending: false }).order("phone");
  if (q) {
    const digits = q.replace(/\D/g, "");
    query = digits.length >= 3 && /^[\d\s+-]+$/.test(q) ? query.ilike("phone", `%${digits}%`) : query.ilike("name", `%${q}%`);
  }
  let data: Row[];
  try {
    data = await fetchAll<Row>((a, b) => query.range(a, b));
  } catch {
    return new Response("Could not load the customers.", { status: 500 });
  }

  const head = ["Name", "Phone", "Orders", "Total spent (Rs)", "First order", "Last order"];
  const lines = data.map((c) =>
    [c.name ?? "", `91${c.phone}`, c.orders, Number(c.spent).toFixed(2), when.format(new Date(c.first_order)), when.format(new Date(c.last_order))].map(cell).join(","),
  );
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return new Response("﻿" + [head.map(cell).join(","), ...lines].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="birch-customers-${day}.csv"`, "Cache-Control": "no-store" },
  });
}
