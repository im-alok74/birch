import type { Company } from "@/lib/data/company";
import { cgstSgst, qtyUnit, rupeesInWords, stateOf, type PricedQuote } from "@/lib/gst";
import { BankBox, DocHead, GstTable, ReceiptHead, gstByRate, m } from "./doc-parts";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${iso}T00:00:00Z`));

export type QuoteRow = {
  number: string; created_at: string; valid_until?: string | null; event_date?: string | null; subject?: string | null;
  client_name: string; client_company?: string | null; client_gstin?: string | null; client_address?: string | null; client_phone?: string | null; client_email?: string | null;
  lines: unknown; tax_breakup: unknown; subtotal: number | string; discount: number | string; taxable: number | string; tax: number | string; total: number | string;
  notes?: string | null; terms?: string | null;
};
type Props = { c: Company; q: QuoteRow };

/** The stored quotation, as numbers. The amounts were worked out when it was saved (priceQuote); nothing is recalculated here. */
function figures(q: QuoteRow) {
  const brk = (q.tax_breakup as PricedQuote["tax_breakup"]) ?? [];
  return {
    lines: (q.lines as PricedQuote["lines"]) ?? [],
    rates: gstByRate(brk),
    discount: Number(q.discount),
    ...cgstSgst(Number(q.tax)),
  };
}

/** The A4 quotation, for "Download PDF" and the office printer. Data in, document out: the page fetches, this draws. */
export function QuoteDoc({ c, q }: Props) {
  const f = figures(q);
  return (
    <article className="doc">
      <DocHead c={c} />
      <div className="doc-title">
        <div>
          <h1>QUOTATION</h1>
          <p className="doc-copy">Estimate, not a tax invoice</p>
        </div>
        <dl className="doc-meta">
          <dt>No</dt><dd><b>{q.number}</b></dd>
          <dt>Date</dt><dd>{date.format(new Date(q.created_at))}</dd>
          {q.valid_until && <><dt>Valid until</dt><dd>{day(q.valid_until)}</dd></>}
        </dl>
      </div>
      <div className="doc-parties">
        <div className="doc-box">
          <h2>To</h2>
          <p className="doc-name">{q.client_company || q.client_name}</p>
          {q.client_company && <p>Attn: {q.client_name}</p>}
          {q.client_gstin && <p>GSTIN: <b>{q.client_gstin}</b>{stateOf(q.client_gstin) ? ` · ${stateOf(q.client_gstin)}` : ""}</p>}
          {q.client_address && <p>{q.client_address}</p>}
          {(q.client_phone || q.client_email) && <p>{[q.client_phone, q.client_email].filter(Boolean).join(" · ")}</p>}
        </div>
        <div className="doc-box">
          <h2>For</h2>
          <p className="doc-name">{q.subject || "Your enquiry"}</p>
          {q.event_date && <p>Date: {day(q.event_date)}</p>}
          <p>Venue: Birch{c.address ? `, ${c.address}` : ""}</p>
        </div>
      </div>

      <table className="doc-table">
        <thead>
          <tr><th>#</th><th>Description</th><th>SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Disc.</th><th className="r">GST</th><th className="r">Amount</th></tr>
        </thead>
        <tbody>
          {f.lines.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{l.description}</td>
              <td>{l.sac ?? ""}</td>
              <td className="r">{qtyUnit(Number(l.qty), l.unit)}</td>
              <td className="r">{m(l.rate)}</td>
              <td className="r">{l.discount_pct ? `${Number(l.discount_pct)}%` : ""}</td>
              <td className="r">{Number(l.gst_percent)}%</td>
              <td className="r">{m(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="doc-sums">
        <div><GstTable rates={f.rates} /></div>
        <dl>
          <div><dt>Subtotal</dt><dd>{m(q.subtotal)}</dd></div>
          {f.discount > 0 && <div><dt>Discount</dt><dd>−{m(f.discount)}</dd></div>}
          <div><dt>Taxable value</dt><dd>{m(q.taxable)}</dd></div>
          <div><dt>CGST</dt><dd>{m(f.cgst)}</dd></div>
          <div><dt>SGST</dt><dd>{m(f.sgst)}</dd></div>
          <div className="doc-grand"><dt>Total</dt><dd>Rs {m(q.total)}</dd></div>
        </dl>
      </div>

      <p className="doc-words"><span>Amount in words</span>{rupeesInWords(Number(q.total))}</p>
      {(q.notes || q.terms) && (
        <div className="doc-cols">
          {q.notes && <div className="doc-section"><h3>Notes</h3><p className="doc-note">{q.notes}</p></div>}
          {q.terms && <div className="doc-section"><h3>Terms</h3><p className="doc-note">{q.terms}</p></div>}
        </div>
      )}
      <BankBox c={c} />
      <div className="doc-sign">
        <p>GST is shown separately above. This is a quotation, not a tax invoice.</p>
        <p className="line">For {c.legalName}<br />Authorised signatory</p>
      </div>
    </article>
  );
}

/** The same quotation laid out for the 80 mm thermal printer, in the restaurant bill's style. */
export function QuoteReceipt({ c, q }: Props) {
  const f = figures(q);
  const b = c.billing;
  return (
    <article className="bill doc-receipt">
      <ReceiptHead c={c} />
      <p className="bill-title">QUOTATION</p>
      <div className="bill-meta">
        <span>No {q.number}</span>
        <span>{date.format(new Date(q.created_at))}</span>
        {q.valid_until && <span>Valid until {day(q.valid_until)}</span>}
      </div>
      <div className="bill-small bill-addr">
        <p><b>To:</b> {q.client_company || q.client_name}</p>
        {q.client_company && <p>Attn: {q.client_name}</p>}
        {q.client_gstin && <p>GSTIN: {q.client_gstin}</p>}
        {q.client_phone && <p>{q.client_phone}</p>}
        <p><b>For:</b> {q.subject || "Your enquiry"}{q.event_date ? `, ${day(q.event_date)}` : ""}</p>
      </div>

      <table className="bill-items">
        <thead><tr><th>Item</th><th>Amount</th></tr></thead>
        <tbody>
          {f.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.description}<span className="bill-addon">{qtyUnit(Number(l.qty), l.unit)} x {m(l.rate)}{l.discount_pct ? ` less ${Number(l.discount_pct)}%` : ""} · GST {Number(l.gst_percent)}%</span></td>
              <td>{m(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="bill-sums">
        <div><dt>Subtotal</dt><dd>{m(q.subtotal)}</dd></div>
        {f.discount > 0 && <div><dt>Discount</dt><dd>-{m(f.discount)}</dd></div>}
        <div><dt>Taxable value</dt><dd>{m(q.taxable)}</dd></div>
        {f.rates.filter((r) => r.tax > 0).map((r) => {
          const h = cgstSgst(r.tax);
          return [
            <div key={`c${r.gst_percent}`}><dt>CGST {r.gst_percent / 2}%</dt><dd>{m(h.cgst)}</dd></div>,
            <div key={`s${r.gst_percent}`}><dt>SGST {r.gst_percent / 2}%</dt><dd>{m(h.sgst)}</dd></div>,
          ];
        })}
        <div className="bill-total"><dt>TOTAL</dt><dd>Rs {m(q.total)}</dd></div>
      </dl>
      <p className="bill-small">{rupeesInWords(Number(q.total))}</p>
      {q.terms && <div className="bill-small doc-receipt-block"><p><b>Terms</b></p><p className="doc-note">{q.terms}</p></div>}
      {(b.upi_id || b.account_no) && (
        <div className="bill-small doc-receipt-block">
          <p><b>Pay to</b></p>
          {b.account_no && <p>A/c {b.account_no} · IFSC {b.ifsc}</p>}
          {b.upi_id && <p>UPI: {b.upi_id}</p>}
        </div>
      )}
      <p className="bill-foot">This is a quotation, not a tax invoice.</p>
    </article>
  );
}
