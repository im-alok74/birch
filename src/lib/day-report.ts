// The day-close report as the database returns it (public.day_report), and the cash difference the cashier sees.
export type DayReport = {
  day: string;
  restaurant_sales: { bills: number; subtotal: number; discount: number; tax: number; delivery: number; total: number; b2b_bills: number; b2b_total: number };
  restaurant_collected: { cash: number; upi: number; card: number; room: number; not_recorded: number; bills: number };
  restaurant_dues: { unpaid_bills: number; unpaid_total: number; cancelled_bills: number; cancelled_total: number };
  hotel_collected: { cash: number; upi: number; card: number; bank: number; company: number };
  hotel_sales: { invoices: number; total: number; room_taxable: number; room_tax: number; service_taxable: number; service_tax: number };
  expected_cash: number; upi: number; card: number;
  closing: { counted_cash: number; expected_cash: number; note: string | null; closed_at: string } | null;
};

/** Counted minus expected: positive is extra cash in the drawer, negative is short. */
export const cashDifference = (counted: number, expected: number) => Math.round((counted - expected) * 100) / 100;

/** "Short by Rs 50.00", "Extra Rs 20.00" or "Matches". */
export function differenceLabel(counted: number, expected: number) {
  const d = cashDifference(counted, expected);
  if (Math.abs(d) < 0.01) return "Matches";
  return d < 0 ? `Short by Rs ${(-d).toFixed(2)}` : `Extra Rs ${d.toFixed(2)}`;
}
