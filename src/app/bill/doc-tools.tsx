"use client";
import { useEffect, useState } from "react";
import { PaperApply } from "@/lib/printer";

type Mode = "a4" | "roll";

/** Choose A4 (Download PDF, office printer) or 80 mm receipt (desk thermal printer). The page draws both; the html attribute shows one. */
export function DocTools({ fileName, children }: { fileName: string; children?: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("a4");
  useEffect(() => {
    document.documentElement.dataset.doc = mode;
    return () => { delete document.documentElement.dataset.doc; };
  }, [mode]);

  function print() {
    // The browser names a saved PDF after the page title, so it is "Birch Invoice BH-26-27-000001.pdf", not "Hotel invoice.pdf".
    const before = document.title;
    if (mode === "a4") document.title = fileName.replace(/[\\/:*?"<>|]+/g, "-");
    window.addEventListener("afterprint", () => { document.title = before; }, { once: true });
    window.print();
  }

  const tab = (m: Mode, label: string) => (
    <button
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={`min-h-11 px-4 text-sm font-semibold ${mode === m ? "bg-[#2f6b4f] text-white" : "bg-white text-[#2f6b4f]"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-end gap-2 p-4 print:hidden">
      <PaperApply />
      {children}
      <div className="flex overflow-hidden rounded-full border border-[#2f6b4f]" role="group" aria-label="Paper">
        {tab("a4", "A4 PDF")}
        {tab("roll", "80 mm receipt")}
      </div>
      <button onClick={print} className="min-h-11 rounded-full bg-[#2f6b4f] px-5 text-sm font-semibold text-white">
        {mode === "a4" ? "Download PDF" : "Print receipt"}
      </button>
      {mode === "a4" && <p className="w-full text-right text-xs text-muted">In the print window, pick &ldquo;Save as PDF&rdquo; to download, or your printer to print on A4.</p>}
    </div>
  );
}
