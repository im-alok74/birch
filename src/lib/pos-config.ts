// Counter options the owner sets in Admin > Counter. Every one is optional: the defaults mean "nothing extra".
export type CounterConfig = {
  discount_limit_pct: number; // a cashier may give up to this much off; more needs the manager PIN (only if a PIN is set)
  service_pct: number; // service charge, % of the food (0 = none)
  packing: number; // packing charge in rupees for a takeaway (0 = none)
  late_minutes: number; // an order older than this turns red on the kitchen screen
  cashiers: string[]; // names the counter can pick from, so each bill shows who made it (empty = not asked)
  has_pin: boolean; // a manager PIN exists (the PIN itself is never sent to the screen)
  tables: number; // how many tables the floor view shows (1 to 200)
};

export const DEFAULT_COUNTER: CounterConfig = { discount_limit_pct: 10, service_pct: 0, packing: 0, late_minutes: 20, cashiers: [], has_pin: false, tables: 30 };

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
  };
}
