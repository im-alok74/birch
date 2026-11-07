"use client";

export function BillPrintButton() {
  return (
    <button onClick={() => window.print()} className="min-h-11 rounded-full bg-[#7b1e2e] px-5 text-sm font-semibold text-white">
      Print bill
    </button>
  );
}
