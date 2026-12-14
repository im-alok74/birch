import type { Company } from "@/lib/data/company";

/** The letterhead on invoices and quotations. */
export function DocHead({ c }: { c: Company }) {
  return (
    <header className="doc-head">
      <div>
        <p className="doc-brand">{c.brand}</p>
        <p className="doc-tag">Rooms · Restaurant · Banquet</p>
      </div>
      <div className="doc-from">
        <p><b>{c.legalName}</b></p>
        {c.address && <p>{c.address}</p>}
        <p>{[c.phone, c.email].filter(Boolean).join(" · ")}</p>
        {c.gstin && <p>GSTIN: <b>{c.gstin}</b> · State: {c.state}</p>}
      </div>
    </header>
  );
}
