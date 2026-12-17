import type { CounterConfig } from "./pos-config";
import type { PosTax } from "./pos";

/** The text-only menu the counter billing screen keeps on the device. */
export type PosMenu = {
  tax: PosTax;
  counter?: CounterConfig; // older copies saved on a device have none
  /** What the database can take from the counter (Card, round off: migration 0043). Missing means neither. */
  features?: { card: boolean; round_off: boolean };
  categories: {
    id: string;
    name: string;
    items: {
      id: string;
      name: string;
      veg: boolean;
      price: number;
      /** Sold at the printed MRP (Diet Coke): the cashier types the price when adding it to a bill. */
      mrp?: boolean;
      out: boolean;
      variants: { id: string; name: string; price: number }[];
      addons: { id: string; name: string; price: number }[];
    }[];
  }[];
};
