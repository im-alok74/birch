import type { PosTax } from "./pos";

/** The text-only menu the counter billing screen keeps on the device. */
export type PosMenu = {
  tax: PosTax;
  categories: {
    id: string;
    name: string;
    items: {
      id: string;
      name: string;
      veg: boolean;
      price: number;
      out: boolean;
      variants: { id: string; name: string; price: number }[];
      addons: { id: string; name: string; price: number }[];
    }[];
  }[];
};
