export type OrderStatus = "received" | "preparing" | "ready" | "served" | "cancelled";

export type TrackedOrder = {
  id: string;
  order_no: number;
  status: OrderStatus;
  payment_status: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  payment_method: "online" | "counter";
  order_type: "dine_in" | "takeaway" | "delivery";
  bench_label: string | null;
  bench_code: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  delivery_charge: number;
  total: number;
  delivery_address: string | null;
  delivery_km: number | null;
  note: string | null;
  placed_at: string;
  eta_minutes: number;
  items: { name: string; variant_name: string | null; qty: number; unit_price: number; addons: { name: string; price: number }[]; note: string | null }[];
};

export const STEPS: { status: Exclude<OrderStatus, "cancelled" | "ready">; label: string; hint: string }[] = [
  { status: "received", label: "Order received", hint: "A waiter will confirm it shortly" },
  { status: "preparing", label: "Confirmed", hint: "Your food is being made" },
  { status: "served", label: "Served", hint: "Enjoy your meal" },
];

export const orderTypeLabel = { dine_in: "Dine in", takeaway: "Takeaway", delivery: "Delivery" } as const;

/** The progress steps, worded for how the order is being served. */
export function stepsFor(type: "dine_in" | "takeaway" | "delivery") {
  if (type === "takeaway") return STEPS.map((s) => (s.status === "preparing" ? { ...s, hint: "Your order is being packed" } : s.status === "served" ? { ...s, label: "Picked up", hint: "Enjoy your meal" } : s));
  if (type === "delivery") return STEPS.map((s) => (s.status === "received" ? { ...s, hint: "We will call you to confirm and take payment" } : s.status === "preparing" ? { ...s, hint: "Your order is being made and sent" } : s.status === "served" ? { ...s, label: "Delivered", hint: "Enjoy your meal" } : s));
  return STEPS;
}
