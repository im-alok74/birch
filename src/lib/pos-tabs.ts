// Open tables ("tabs") at the counter: a table keeps its dishes while guests order more, and the kitchen ticket
// carries only what was not sent before. Everything lives on the device, so it works offline and needs no database.
import type { PosLine } from "./pos";

export type Tab = { id: string; table: string; name: string; note: string; lines: PosLine[]; at: string };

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

/** A running number for table kitchen tickets, kept apart from bill numbers so bills never skip a number. */
export function nextKot(): number {
  try {
    const n = ((Number(localStorage.getItem("birch.pos.kot")) || 0) % 999) + 1;
    localStorage.setItem("birch.pos.kot", String(n));
    return n;
  } catch {
    return 1;
  }
}
