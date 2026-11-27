"use client";
import { PaperApply } from "@/lib/printer";

export function BillPrintButton() {
  return (
    <>
    <PaperApply />
    <button onClick={() => window.print()} className="min-h-11 rounded-full bg-[#2f6b4f] px-5 text-sm font-semibold text-white">
      Print bill
    </button>
    </>
  );
}
