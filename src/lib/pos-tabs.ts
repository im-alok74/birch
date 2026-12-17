// Open tables ("tabs") at the counter: a table keeps its dishes while guests order more, and the kitchen ticket
// carries only what was not sent before. Everything lives on the device, so it works offline and needs no database.
import type { PosLine } from "./pos";

/** A bill printed for a table before it is paid: its number, key and time stay the same when it is settled or printed again. */
export type TabBill = { no: string; key: string; at: string; total: number; prints: number };
export type Tab = {
  id: string;
  table: string;
  name: string;
  note: string;
  lines: PosLine[];
  at: string;
  kots?: number; // kitchen tickets sent for this table so far
  bill?: TabBill; // set once the bill is printed; the table then waits for payment
  disc?: { kind: "flat" | "pct"; value: string }; // discount typed on this table's bill
  svc?: boolean; // service charge on or off for this table
  buyer?: { name: string; gstin: string; address: string }; // company GST invoice details
};

export type TableState = "free" | "running" | "billed";
/** Free: nothing ordered. Running: dishes ordered, bill not printed. Billed: bill printed, waiting for payment. */
export const tableState = (t: Tab | undefined): TableState => (!t || !t.lines.length ? "free" : t.bill ? "billed" : "running");

/** The floor: tables 1 to count, each with its open order if any, then any open order on another table name (12-B, a guest name). */
export function floorTables(count: number, tabs: Tab[]): { label: string; tab?: Tab }[] {
  const n = Math.min(Math.max(Math.floor(count) || 0, 1), 200);
  const byTable = new Map<string, Tab>();
  for (const t of tabs) if (t.table && !byTable.has(t.table)) byTable.set(t.table, t);
  const out: { label: string; tab?: Tab }[] = [];
  for (let i = 1; i <= n; i++) out.push({ label: String(i), tab: byTable.get(String(i)) });
  const shown = new Set(out.map((x) => x.tab?.id).filter(Boolean));
  for (const t of tabs) if (!shown.has(t.id)) out.push({ label: t.table || t.name || "Guest", tab: t });
  return out;
}

const sentOf = (l: PosLine) => Math.min(l.sent ?? 0, l.qty);

/** The dishes still to send to the kitchen: each line with only the quantity not sent yet. Charges are never sent. */
export function unsentLines(lines: PosLine[]): PosLine[] {
  return lines.filter((l) => !l.charge && l.qty > sentOf(l)).map((l) => ({ ...l, qty: l.qty - sentOf(l), sent: 0 }));
}

/** After a kitchen ticket is printed, every dish counts as sent. */
export const markAllSent = (lines: PosLine[]): PosLine[] => lines.map((l) => (l.charge ? l : { ...l, sent: l.qty }));

/** Two tables become one: the same dish adds up, and what was already sent stays sent. */
export function mergeLines(a: PosLine[], b: PosLine[]): PosLine[] {
  const out = a.map((l) => ({ ...l }));
  for (const l of b) {
    const i = out.findIndex((x) => x.key === l.key);
    if (i < 0) out.push({ ...l });
    else out[i] = { ...out[i], qty: Math.min(99, out[i].qty + l.qty), sent: sentOf(out[i]) + sentOf(l) };
  }
  return out;
}

/** Split a bill: the chosen lines (by key) move out, the rest stay. A moved dish keeps its sent quantity. */
export function splitLines(lines: PosLine[], keys: Set<string>): { kept: PosLine[]; moved: PosLine[] } {
  return { kept: lines.filter((l) => !keys.has(l.key)), moved: lines.filter((l) => keys.has(l.key)) };
}

const KEY = "birch.pos.tabs";
export function getTabs(): Tab[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Tab[]) : [];
  } catch {
    return [];
  }
}
export function saveTabs(tabs: Tab[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(tabs.slice(0, 60)));
    return true;
  } catch {
    return false;
  }
}
