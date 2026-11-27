"use client";
// Which paper roll the receipt printer uses. Kitchen tickets and bills are drawn for an 80 mm roll; a 58 mm roll gets the
// same layout shrunk to fit (see kot.css). Kept on this device, since each printer sits on its own computer.
import { useEffect } from "react";

export type Paper = "58" | "80";
const KEY = "birch.paper";

export function getPaper(): Paper {
  try {
    return localStorage.getItem(KEY) === "58" ? "58" : "80";
  } catch {
    return "80";
  }
}

export function applyPaper(p: Paper = getPaper()) {
  document.documentElement.dataset.paper = p;
}

export function setPaper(p: Paper) {
  try {
    localStorage.setItem(KEY, p);
  } catch {
    /* storage blocked: this session still follows the choice */
  }
  applyPaper(p);
}

/** Put on any page that prints a ticket or bill, so the saved paper size is applied before printing. */
export function PaperApply() {
  useEffect(() => applyPaper(), []);
  return null;
}
