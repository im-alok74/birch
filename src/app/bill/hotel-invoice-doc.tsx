import type { Company } from "@/lib/data/company";
import { cgstSgst, round2, rupeesInWords, stateOf } from "@/lib/gst";
import { BankBox, DocHead, GstTable, ReceiptHead, gstByRate, m } from "./doc-parts";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
const dateTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer", company: "Billed to company (credit)" };

export type InvoiceCharge = { kind: "room" | "service" | "food"; description: string; sac: string | null; qty: number | string; rate: number | string; gst_percent: number | string; amount: number | string; tax: number | string; voided_reason: string | null; order: { invoice_no: string | null } | null };
export type InvoicePayment = { mode: string; amount: number | string; created_at: string };
export type InvoiceStay = {
  invoice_no: string; checked_out_at: string; check_in_at: string; nights: number; guests: number; discount: number | string;
  guest_name: string; guest_phone?: string | null; guest_address?: string | null;
  company_name?: string | null; company_gstin?: string | null; company_address?: string | null;
  room: { number: string | number; kind: string } | null;
};
type Props = { c: Company; s: InvoiceStay; charges: InvoiceCharge[]; pays: InvoicePayment[] };

/** The money on a hotel invoice, worked out once for the A4 page and the 80 mm receipt. Same GST math as before: per line, then added up. */
function figures({ s, charges: ch, pays }: Props) {
  const charges = ch.filter((x) => !x.voided_reason).map((x) => ({ ...x, qty: Number(x.qty), rate: Number(x.rate), gst_percent: Number(x.gst_percent), amount: Number(x.amount), tax: Number(x.tax) }));
  // Room rent first, then the services, whatever order they were added in (the room line is written at check-out).
  const taxed = charges.filter((x) => x.kind !== "food").sort((a, b) => Number(b.kind === "room") - Number(a.kind === "room"));
  const food = charges.filter((x) => x.kind === "food");
  const taxable = round2(taxed.reduce((a, x) => a + x.amount, 0));
  const tax = round2(taxed.reduce((a, x) => a + x.tax, 0));
  const foodTotal = round2(food.reduce((a, x) => a + x.amount, 0));
  const total = round2(taxable + tax + foodTotal);
  // A company's credit is a promise to pay, not money received, so it does not lower the balance.
  const paid = round2(pays.filter((p) => p.mode !== "company").reduce((a, p) => a + Number(p.amount), 0));
  return {
    taxed, food, taxable, foodTotal, total, paid, due: round2(total - paid),
    ...cgstSgst(tax),
    rates: gstByRate(taxed.map((x) => ({ gst_percent: x.gst_percent, taxable: x.amount, tax: x.tax }))),
    company: !!(s.company_gstin || s.company_name),
    discount: Number(s.discount),
  };
}

const nights = (n: number) => `${n} night${n > 1 ? "s" : ""}`;
const guests = (n: number) => `${n} guest${n > 1 ? "s" : ""}`;

/** The A4 hotel tax invoice, for "Download PDF" and the office printer. Data in, document out: the page fetches, this draws. */
export function HotelInvoiceDoc(props: Props) {
  const { c, s, pays } = props;
  const f = figures(props);
  return (
    <article className="doc">
      <DocHead c={c} />
      <div className="doc-title">
        <div>
          <h1>TAX INVOICE</h1>
          <p className="doc-copy">Original for recipient</p>
        </div>
        <dl className="doc-meta">
          <dt>Invoice no</dt><dd><b>{s.invoice_no}</b></dd>
          <dt>Date</dt><dd>{date.format(new Date(s.checked_out_at))}</dd>
          <dt>Place of supply</dt><dd>{c.state}</dd>
        </dl>
      </div>
      <div className="doc-parties">
        <div className="doc-box">
          <h2>Billed to</h2>
          {f.company ? (
            <>
              <p className="doc-name">{s.company_name}</p>
              {s.company_gstin && <p>GSTIN: <b>{s.company_gstin}</b>{stateOf(s.company_gstin) ? ` · ${stateOf(s.company_gstin)}` : ""}</p>}
              {s.company_address && <p>{s.company_address}</p>}
              <p>Guest: {s.guest_name}{s.guest_phone ? ` · ${s.guest_phone}` : ""}</p>
            </>
          ) : (
            <>
              <p className="doc-name">{s.guest_name}</p>
              {s.guest_address && <p>{s.guest_address}</p>}
              {s.guest_phone && <p>{s.guest_phone}</p>}
            </>
          )}
        </div>
        <div className="doc-box">
          <h2>Stay</h2>
          {s.room && <p className="doc-name">Room {s.room.number} <span className="doc-light">· {s.room.kind} · {guests(s.guests)}</span></p>}
          <p>Check-in: {dateTime.format(new Date(s.check_in_at))}</p>
          <p>Check-out: {dateTime.format(new Date(s.checked_out_at))}</p>
          <p>{nights(s.nights)}</p>
        </div>
      </div>

      <table className="doc-table">
        <thead>
          <tr><th>#</th><th>Description</th><th>SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST</th><th className="r">Amount</th></tr>
        </thead>
        <tbody>
          {f.taxed.map((x, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{x.description}{x.kind === "room" && f.discount > 0 && <span className="sub">After discount of Rs {m(f.discount)}</span>}</td>
              <td>{x.sac ?? ""}</td>
              <td className="r">{x.qty}</td>
              <td className="r">{m(x.rate)}</td>
              <td className="r">{m(x.amount)}</td>
              <td className="r">{x.gst_percent}%<span className="sub">{m(x.tax)}</span></td>
              <td className="r">{m(x.amount + x.tax)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {f.food.length > 0 && (
        <div className="doc-section">
          <h3>Restaurant bills charged to the room (GST charged on each restaurant invoice)</h3>
          <table className="doc-table doc-table-plain">
            <tbody>
              {f.food.map((x, i) => <tr key={i}><td>{x.order?.invoice_no ? `Invoice ${x.order.invoice_no}` : x.description}</td><td className="r">{m(x.amount)}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      <div className="doc-sums">
        <div>
          <GstTable rates={f.rates} />
          {pays.length > 0 && (
            <div className="doc-section">
              <h3>Payments received</h3>
              {pays.map((p, i) => <p key={i}>{MODE[p.mode] ?? p.mode} · {date.format(new Date(p.created_at))}: Rs {m(p.amount)}</p>)}
            </div>
          )}
        </div>
        <dl>
          <div><dt>Taxable value</dt><dd>{m(f.taxable)}</dd></div>
          <div><dt>CGST</dt><dd>{m(f.cgst)}</dd></div>
          <div><dt>SGST</dt><dd>{m(f.sgst)}</dd></div>
          {f.foodTotal > 0 && <div><dt>Restaurant bills</dt><dd>{m(f.foodTotal)}</dd></div>}
          <div className="doc-grand"><dt>Total</dt><dd>Rs {m(f.total)}</dd></div>
          {f.paid > 0 && <div><dt>Paid</dt><dd>Rs {m(f.paid)}</dd></div>}
          <div className={f.due > 0 ? "doc-due" : undefined}><dt>Balance due</dt><dd>Rs {m(f.due)}</dd></div>
        </dl>
      </div>

      <p className="doc-words"><span>Amount in words</span>{rupeesInWords(f.total)}</p>
      {f.due > 0 && <BankBox c={c} />}
      {c.billing.invoice_note && <p className="doc-note doc-section">{c.billing.invoice_note}</p>}
      <div className="doc-sign">
        <p>Whether tax is payable on reverse charge: No</p>
        <p className="line">For {c.legalName}<br />Authorised signatory</p>
      </div>
      <p className="doc-foot">This is a computer-generated invoice.</p>
    </article>
  );
}

/** The same invoice laid out for the 80 mm thermal printer at the desk, in the restaurant bill's style. */
export function HotelInvoiceReceipt(props: Props) {
  const { c, s, pays } = props;
  const f = figures(props);
  return (
    <article className="bill doc-receipt">
      <ReceiptHead c={c} />
      <p className="bill-title">TAX INVOICE</p>
      <div className="bill-meta">
        <span>Inv {s.invoice_no}</span>
        <span>{date.format(new Date(s.checked_out_at))}</span>
        {s.room && <span>Room {s.room.number} · {s.room.kind}</span>}
        <span>{nights(s.nights)} · {guests(s.guests)}</span>
      </div>
      <div className="bill-small bill-addr">
        <p>Check-in: {dateTime.format(new Date(s.check_in_at))}</p>
        <p>Check-out: {dateTime.format(new Date(s.checked_out_at))}</p>
        {f.company ? (
          <>
            <p><b>Billed to:</b> {s.company_name}</p>
            {s.company_gstin && <p>GSTIN: {s.company_gstin}{stateOf(s.company_gstin) ? ` · ${stateOf(s.company_gstin)}` : ""}</p>}
            {s.company_address && <p>{s.company_address}</p>}
            <p>Guest: {s.guest_name}</p>
          </>
        ) : (
          <p><b>Guest:</b> {s.guest_name}{s.guest_phone ? ` · ${s.guest_phone}` : ""}</p>
        )}
        <p>Place of supply: {c.state}</p>
      </div>

      <table className="bill-items">
        <thead><tr><th>Item</th><th>Amount</th></tr></thead>
        <tbody>
          {f.taxed.map((x, i) => (
            <tr key={i}>
              <td>{x.description}<span className="bill-addon">{x.qty} x {m(x.rate)} · GST {x.gst_percent}%{x.sac ? ` · SAC ${x.sac}` : ""}</span></td>
              <td>{m(x.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {f.food.length > 0 && (
        <div className="bill-small doc-receipt-block">
          <p><b>Restaurant bills (GST on each bill)</b></p>
          {f.food.map((x, i) => <p key={i} className="doc-receipt-row"><span>{x.order?.invoice_no ?? x.description}</span><span>{m(x.amount)}</span></p>)}
        </div>
      )}

      <dl className="bill-sums">
        <div><dt>Taxable value</dt><dd>{m(f.taxable)}</dd></div>
        {f.rates.filter((r) => r.tax > 0).map((r) => {
          const h = cgstSgst(r.tax);
          return [
            <div key={`c${r.gst_percent}`}><dt>CGST {r.gst_percent / 2}%</dt><dd>{m(h.cgst)}</dd></div>,
            <div key={`s${r.gst_percent}`}><dt>SGST {r.gst_percent / 2}%</dt><dd>{m(h.sgst)}</dd></div>,
          ];
        })}
        {f.foodTotal > 0 && <div><dt>Restaurant bills</dt><dd>{m(f.foodTotal)}</dd></div>}
        <div className="bill-total"><dt>TOTAL</dt><dd>Rs {m(f.total)}</dd></div>
      </dl>
      <p className="bill-small">{rupeesInWords(f.total)}</p>
      {pays.length > 0 && (
        <div className="bill-small doc-receipt-block">
          <p><b>Payments received</b></p>
          {pays.map((p, i) => <p key={i} className="doc-receipt-row"><span>{MODE[p.mode] ?? p.mode} · {date.format(new Date(p.created_at))}</span><span>{m(p.amount)}</span></p>)}
        </div>
      )}
      <p className="doc-receipt-row doc-receipt-due"><span>Balance due</span><span>Rs {m(f.due)}</span></p>
      <p className="bill-pay">{f.due > 0 ? "PAYMENT DUE" : "PAID"}</p>
      <p className="bill-foot">Reverse charge: No<br />{c.billing.invoice_note || "Thank you for staying with Birch."}</p>
    </article>
  );
}
