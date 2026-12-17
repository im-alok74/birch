import { describe, expect, it } from "vitest";
import { staffEmail, staffLabel } from "./staff-id";

describe("staff sign-in ID", () => {
  it("keeps an email and turns a short ID into its private address", () => {
    expect(staffEmail(" Ravi@Example.com ")).toBe("ravi@example.com");
    expect(staffEmail("Kitchen1")).toBe("kitchen1@staff.birch.local");
    expect(staffLabel("kitchen1@staff.birch.local")).toBe("kitchen1");
    expect(staffLabel("ravi@example.com")).toBe("ravi@example.com");
  });
  it("refuses what is neither", () => {
    for (const bad of ["", "ab", "kit chen", "a@b", "-kitchen", "x".repeat(31)]) expect(staffEmail(bad)).toBeNull();
  });
});
