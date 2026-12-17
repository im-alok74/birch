import type { Company } from "@/lib/data/company";
import { cgstSgst, round2 } from "@/lib/gst";

// Pieces shared by the hotel invoice and the quotation, on A4 and on the 80 mm roll.

export const m = (n: number | string) => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type RateRow = { gst_percent: number; taxable: number; tax: number };

/** Taxable value and GST added up per rate, lowest rate first, for the GST summary. */
export function gstByRate(lines: { gst_percent: number | string; taxable: number | string; tax: number | string }[]): RateRow[] {
  const by = new Map<number, RateRow>();
  for (const l of lines) {
    const r = Number(l.gst_percent);
    const row = by.get(r) ?? { gst_percent: r, taxable: 0, tax: 0 };
    row.taxable = round2(row.taxable + Number(l.taxable));
    row.tax = round2(row.tax + Number(l.tax));
    by.set(r, row);
  }
  return [...by.values()].sort((a, b) => a.gst_percent - b.gst_percent);
}

/** The letterhead on the A4 invoice and quotation. */
export function DocHead({ c }: { c: Company }) {
  return (
    <header className="doc-head">
      <div>
        <p className="doc-brand">{c.brand}</p>
        <p className="doc-tag">Rooms · Restaurant · Banquet</p>
      </div>
      <div className="doc-from">
        <p className="doc-from-name">{c.legalName}</p>
        {c.address && <p>{c.address}</p>}
        <p>{[c.phone, c.email].filter(Boolean).join(" · ")}</p>
        {c.gstin && <p>GSTIN: <b>{c.gstin}</b> · State: {c.state}</p>}
      </div>
    </header>
  );
}

/** GST split by rate as CGST and SGST halves: what a GST return and the guest's accountant look for. */
export function GstTable({ rates }: { rates: RateRow[] }) {
  if (!rates.length) return null;
  const sum = (k: "taxable" | "tax") => round2(rates.reduce((a, r) => a + r[k], 0));
  const split = rates.map((r) => ({ ...r, ...cgstSgst(r.tax) }));
  return (
    <div className="doc-gst">
      <h3>GST summary</h3>
      <table>
        <thead><tr><th>Rate</th><th className="r">Taxable</th><th className="r">CGST</th><th className="r">SGST</th><th className="r">Total GST</th></tr></thead>
        <tbody>
          {split.map((r) => (
            <tr key={r.gst_percent}><td>{r.gst_percent}%</td><td className="r">{m(r.taxable)}</td><td className="r">{m(r.cgst)}</td><td className="r">{m(r.sgst)}</td><td className="r">{m(r.tax)}</td></tr>
          ))}
        </tbody>
        {rates.length > 1 && (
          <tfoot><tr><td>Total</td><td className="r">{m(sum("taxable"))}</td><td className="r">{m(cgstSgst(sum("tax")).cgst)}</td><td className="r">{m(cgstSgst(sum("tax")).sgst)}</td><td className="r">{m(sum("tax"))}</td></tr></tfoot>
        )}
      </table>
    </div>
  );
}

/** Bank and UPI details from Billing > Company and bank, or nothing when they are not filled in yet. */
export function BankBox({ c }: { c: Company }) {
  const b = c.billing;
  if (!b.account_no && !b.upi_id) return null;
  return (
    <div className="doc-box doc-bank">
      <h2>Payment details</h2>
      {b.account_no && <p>{b.account_name || c.legalName} · A/c <b>{b.account_no}</b> · IFSC <b>{b.ifsc}</b>{b.bank_name ? ` · ${b.bank_name}` : ""}{b.branch ? `, ${b.branch}` : ""}</p>}
      {b.upi_id && <p>UPI: <b>{b.upi_id}</b></p>}
    </div>
  );
}

/** The top of the 80 mm receipt, the same as the restaurant bill's. */
export function ReceiptHead({ c }: { c: Company }) {
  return (
    <header className="bill-head">
      <p className="bill-brand">{c.brand}</p>
      <p className="bill-sub">Rooms · Restaurant · Banquet</p>
      <p className="bill-small"><b>{c.legalName}</b></p>
      {c.address && <p className="bill-small">{c.address}</p>}
      {c.phone && <p className="bill-small">Ph: {c.phone}</p>}
      {c.gstin && <p className="bill-small">GSTIN: {c.gstin}</p>}
    </header>
  );
}
