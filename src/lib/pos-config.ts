// Counter options the owner sets in Admin > Counter. Every one is optional: the defaults mean "nothing extra".
export type CounterConfig = {
  discount_limit_pct: number; // a cashier may give up to this much off; more needs the manager PIN (only if a PIN is set)
  service_pct: number; // service charge, % of the food (0 = none)
  packing: number; // packing charge in rupees for a takeaway (0 = none)
  late_minutes: number; // an order older than this turns red on the kitchen screen
  cashiers: string[]; // names the counter can pick from, so each bill shows who made it (empty = not asked)
  has_pin: boolean; // a manager PIN exists (the PIN itself is never sent to the screen)
  tables: number; // how many tables the floor view shows (1 to 200)
  round_off: boolean; // bill totals go to the nearest rupee (used once the database supports it)
  sections: TableSection[]; // floor areas such as AC or Garden, each a range of table numbers (empty = one floor)
};

export type TableSection = { name: string; from: number; to: number };

/**
 * Reads floor areas typed by the owner, one per line or comma: "AC 1-12, Garden 13-24, Family 25-30". A single table can be
 * "Terrace 31". Ranges are kept within 1 to 200; a line that makes no sense is left out.
 */
export function parseSections(text: string): TableSection[] {
  const out: TableSection[] = [];
  for (const part of text.split(/[,\n]/)) {
    const m = part.trim().match(/^(.{1,24}?)\s*[:-]?\s*(\d{1,3})(?:\s*(?:-|to)\s*(\d{1,3}))?$/i);
    if (!m) continue;
    const a = Number(m[2]);
    const b = m[3] ? Number(m[3]) : a;
    const from = Math.min(a, b), to = Math.max(a, b);
    if (from < 1 || to > 200 || !m[1].trim()) continue;
    out.push({ name: m[1].trim(), from, to });
    if (out.length >= 20) break;
  }
  return out;
}
export const sectionsText = (s: TableSection[]) => s.map((x) => (x.from === x.to ? `${x.name} ${x.from}` : `${x.name} ${x.from}-${x.to}`)).join(", ");

export const DEFAULT_COUNTER: CounterConfig = { discount_limit_pct: 10, service_pct: 0, packing: 0, late_minutes: 20, cashiers: [], has_pin: false, tables: 30, round_off: true, sections: [] };

const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

/** Reads whatever is stored (or nothing) into a safe, complete config. */
export function parseCounter(raw: unknown, hasPin = false): CounterConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    discount_limit_pct: num(r.discount_limit_pct, 0, 100, DEFAULT_COUNTER.discount_limit_pct),
    service_pct: num(r.service_pct, 0, 30, 0),
    packing: num(r.packing, 0, 1000, 0),
    late_minutes: Math.round(num(r.late_minutes, 1, 240, DEFAULT_COUNTER.late_minutes)),
    cashiers: Array.isArray(r.cashiers) ? r.cashiers.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 30)).slice(0, 20) : [],
    has_pin: hasPin,
    tables: Math.round(num(r.tables, 1, 200, DEFAULT_COUNTER.tables)),
    round_off: r.round_off === undefined ? true : r.round_off === true,
    sections: Array.isArray(r.sections)
      ? r.sections
          .filter((x): x is TableSection => Boolean(x) && typeof (x as TableSection).name === "string" && Number.isInteger((x as TableSection).from) && Number.isInteger((x as TableSection).to))
          .map((x) => ({ name: x.name.slice(0, 24), from: Math.max(1, Math.min(x.from, x.to)), to: Math.min(200, Math.max(x.from, x.to)) }))
          .slice(0, 20)
      : [],
  };
}
