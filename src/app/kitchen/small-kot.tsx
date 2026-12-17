import type { KotTicket } from "@/lib/kot-feed";

const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

/**
 * The small table KOT: what the cook needs and nothing else (no prices). The KOT number and the table are as big as the paper
 * allows; an add-on to a table already cooking says so at the top. Uses the receipt styles in kot.css.
 */
export function SmallKot({ t }: { t: KotTicket }) {
  const pieces = t.lines.reduce((n, l) => n + l.qty, 0);
  return (
    <article className="kot">
      <header className="kot-head">
        <p className="kot-brand">BIRCH</p>
        <p className="kot-sub">KOT {t.round > 1 ? `· Add-on ${t.round - 1}` : ""}</p>
      </header>
      <div className="kot-type"><span>KOT {t.kotNo}</span><span>{clock.format(new Date(t.at))}</span></div>
      <p className="kot-place">{t.table ? (/^\d+$/.test(t.table) ? `Table ${t.table}` : t.table) : t.guest || "Dine in"}</p>
      {t.table && t.guest && <p className="kot-meta"><span>{t.guest}</span></p>}
      <ol className="kot-items">
        {t.lines.map((l, i) => (
          <li key={i} style={{ gridTemplateColumns: "12mm 1fr" }}>
            <span className={`kot-qty ${l.qty > 1 ? "kot-qty-many" : ""}`}>{l.qty}</span>
            <span className="kot-what">
              <span className="kot-name">{l.name}</span>
              {l.variant && <span className="kot-variant">{l.variant}</span>}
              {l.addons.map((a) => <span key={a} className="kot-addon">+ {a}</span>)}
            </span>
          </li>
        ))}
      </ol>
      {t.note && (
        <div className="kot-box kot-box-note">
          <b className="kot-tag">NOTE</b>
          <p>{t.note}</p>
        </div>
      )}
      <p className="kot-total"><span>TOTAL ITEMS</span><span>{pieces}</span></p>
      <p className="kot-foot">Counter {t.counter} · KOT {t.kotNo}</p>
    </article>
  );
}
