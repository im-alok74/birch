import type { KotTicket } from "@/lib/kot-feed";

const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/**
 * The small table KOT, laid out like a Petpooja KOT so the kitchen reads it the same way: order type and time, KOT number and
 * table, then Item and Qty columns. No prices. Uses the receipt styles in kot.css.
 */
export function SmallKot({ t }: { t: KotTicket }) {
  const pieces = t.lines.reduce((n, l) => n + l.qty, 0);
  const where = t.table ? (/^\d+$/.test(t.table) ? `Table ${t.table}` : t.table) : t.guest || "Dine In";
  return (
    <article className="kot skot">
      <p className="skot-title">KOT{t.round > 1 ? ` · Add-on ${t.round - 1}` : ""}</p>
      <div className="skot-row"><span>Dine In</span><span>{stamp.format(new Date(t.at))}</span></div>
      <div className="skot-row skot-big"><span>KOT {t.kotNo}</span><span>{where}</span></div>
      {t.table && t.guest && <div className="skot-row"><span>{t.guest}</span></div>}
      <div className="skot-row skot-head"><span>Item</span><span>Qty</span></div>
      {t.lines.map((l, i) => (
        <div key={i} className="skot-item">
          <div className="skot-row"><span className="skot-name">{l.name}{l.variant ? ` (${l.variant})` : ""}</span><span className="skot-qty">{l.qty}</span></div>
          {l.addons.map((a) => <p key={a} className="skot-addon">+ {a}</p>)}
        </div>
      ))}
      {t.note && <p className="skot-note">Note: {t.note}</p>}
      <div className="skot-row skot-foot"><span>Total items</span><span>{pieces}</span></div>
      <p className="skot-by">Counter {t.counter}</p>
    </article>
  );
}
