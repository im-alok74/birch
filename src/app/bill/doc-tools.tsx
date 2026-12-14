"use client";
import { useState } from "react";

/** Print buttons for an A4 document, with "Receipt size" to print the same document on the 80 mm thermal roll. */
export function DocTools({ target, children }: { target: string; children?: React.ReactNode }) {
  const [roll, setRoll] = useState(false);
  function toggle() {
    const el = document.getElementById(target);
    if (el) el.dataset.paper = roll ? "a4" : "roll";
    setRoll(!roll);
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-end gap-2 p-4 print:hidden">
      {children}
      <button onClick={toggle} className="min-h-11 rounded-full border border-[#2f6b4f] px-5 text-sm font-semibold text-[#2f6b4f]">{roll ? "A4 size" : "Receipt size (80 mm)"}</button>
      <button onClick={() => window.print()} className="min-h-11 rounded-full bg-[#2f6b4f] px-5 text-sm font-semibold text-white">Print or save as PDF</button>
    </div>
  );
}
