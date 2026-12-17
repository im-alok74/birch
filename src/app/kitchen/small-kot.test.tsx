import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SmallKot } from "./small-kot";

describe("table KOT slip", () => {
  it("shows the KOT number, table, dishes and add-on round, and no prices", () => {
    const html = renderToStaticMarkup(
      <SmallKot t={{ key: "k-12345678", kotNo: 14, counter: "A", table: "7", guest: "Ravi", note: "less spicy", round: 2, at: "2026-12-17T08:00:00Z",
        lines: [{ name: "Paneer Tikka", variant: "Half", qty: 2, addons: ["Mint chutney"] }, { name: "Butter Naan", variant: null, qty: 1, addons: [] }] }} />,
    );
    for (const want of ["KOT 14", "Table 7", "Add-on 1", "Dine In", "Item", "Qty", "Paneer Tikka (Half)", "+ Mint chutney", "Butter Naan", "Note: less spicy", "Total items", ">3<"]) expect(html).toContain(want);
    expect(html).not.toMatch(/Rs|₹/);
  });
});
