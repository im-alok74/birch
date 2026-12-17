import type { Company } from "@/lib/data/company";
import { cgstSgst, qtyUnit, rupeesInWords, stateOf, type PricedQuote } from "@/lib/gst";
import { DocHead } from "./doc-head";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${iso}T00:00:00Z`));
const m = (n: number | string) => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type QuoteRow = {
  number: string; created_at: string; valid_until?: string | null; event_date?: string | null; subject?: string | null;
  client_name: string; client_company?: string | null; client_gstin?: string | null; client_address?: string | null; client_phone?: string | null; client_email?: string | null;
  lines: unknown; tax_breakup: unknown; subtotal: number | string; discount: number | string; taxable: number | string; tax: number | string; total: number | string;
  notes?: string | null; terms?: string | null;
};

/** The printed quotation (A4, or the 80 mm roll). Data in, document out: the page fetches, this draws. */
export function QuoteDoc({ c, q }: { c: Company; q: QuoteRow }) {
  const lines = q.lines as PricedQuote["lines"];
  const brk = q.tax_breakup as PricedQuote["tax_breakup"];
  const { cgst, sgst } = cgstSgst(Number(q.tax));
  const bank = c.billing;
  const hasBank = bank.account_no || bank.upi_id;

  return (
      <article id="doc" className="doc" data-paper="a4">
        <DocHead c={c} />
        <div className="doc-title">
          <h1>QUOTATION</h1>
          <div className="doc-meta">
            <p>No: <b>{q.number}</b></p>
            <p>Date: {date.format(new Date(q.created_at))}</p>
            {q.valid_until && <p>Valid until: {day(q.valid_until)}</p>}
          </div>
        </div>
        <div className="doc-parties">
          <div className="doc-box">
            <h2>To</h2>
            <p><b>{q.client_company || q.client_name}</b></p>
            {q.client_company && <p>Attn: {q.client_name}</p>}
            {q.client_gstin && <p>GSTIN: {q.client_gstin}{stateOf(q.client_gstin) ? ` · ${stateOf(q.client_gstin)}` : ""}</p>}
            {q.client_address && <p>{q.client_address}</p>}
            {(q.client_phone || q.client_email) && <p>{[q.client_phone, q.client_email].filter(Boolean).join(" · ")}</p>}
          </div>
          <div className="doc-box">
            <h2>For</h2>
            <p><b>{q.subject || "Your enquiry"}</b></p>
            {q.event_date && <p>Date: {day(q.event_date)}</p>}
            <p>Venue: Birch, {c.address}</p>
          </div>
        </div>

        <table className="doc-table">
          <thead>
            <tr><th>#</th><th>Description</th><th className="wide">SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r wide">Disc.</th><th className="r">GST</th><th className="r">Amount</th></tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{l.description}</td>
                <td className="wide">{l.sac ?? ""}</td>
                <td className="r">{qtyUnit(Number(l.qty), l.unit)}</td>
                <td className="r">{m(l.rate)}</td>
                <td className="r wide">{l.discount_pct ? `${Number(l.discount_pct)}%` : ""}</td>
                <td className="r">{Number(l.gst_percent)}%</td>
                <td className="r">{m(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="doc-sums">
          <div>
            <p className="doc-words">{rupeesInWords(Number(q.total))}</p>
            {brk.length > 1 && (
              <div className="doc-section">
                <h3>GST by rate</h3>
                {brk.map((b) => <p key={b.gst_percent}>{Number(b.gst_percent)}% on Rs {m(b.taxable)}: Rs {m(b.tax)} (CGST {m(cgstSgst(Number(b.tax)).cgst)} + SGST {m(cgstSgst(Number(b.tax)).sgst)})</p>)}
              </div>
            )}
          </div>
          <dl>
            <div><dt>Subtotal</dt><dd>{m(q.subtotal)}</dd></div>
            {Number(q.discount) > 0 && <div><dt>Discount</dt><dd>−{m(q.discount)}</dd></div>}
            <div><dt>Taxable value</dt><dd>{m(q.taxable)}</dd></div>
            <div><dt>CGST</dt><dd>{m(cgst)}</dd></div>
            <div><dt>SGST</dt><dd>{m(sgst)}</dd></div>
            <div className="doc-grand"><dt>Total</dt><dd>Rs {m(q.total)}</dd></div>
          </dl>
        </div>

        {q.notes && <div className="doc-section"><h3>Notes</h3><p className="doc-note">{q.notes}</p></div>}
        {q.terms && <div className="doc-section"><h3>Terms</h3><p className="doc-note">{q.terms}</p></div>}
        {hasBank && (
          <div className="doc-section doc-box">
            <h2>Payment details</h2>
            {bank.account_no && <p>{bank.account_name || c.legalName} · A/c {bank.account_no} · IFSC {bank.ifsc}{bank.bank_name ? ` · ${bank.bank_name}` : ""}{bank.branch ? `, ${bank.branch}` : ""}</p>}
            {bank.upi_id && <p>UPI: {bank.upi_id}</p>}
          </div>
        )}
        <div className="doc-sign">
          <p>GST is shown separately above. This is a quotation, not a tax invoice.</p>
          <p className="line">For {c.legalName}<br />Authorised signatory</p>
        </div>
      </article>
  );
}
