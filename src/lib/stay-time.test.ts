import { describe, expect, it } from "vitest";
import { checkInError, fromIndiaInput, shiftDays, stayNights, toIndiaInput } from "./stay-time";

describe("India-time date boxes", () => {
  it("shows and reads a moment in India time", () => {
    expect(toIndiaInput("2026-12-14T05:30:00.000Z")).toBe("2026-12-14T11:00");
    expect(fromIndiaInput("2026-12-14T11:00")).toBe("2026-12-14T05:30:00.000Z");
    expect(toIndiaInput("2026-12-13T20:00:00.000Z")).toBe("2026-12-14T01:30"); // after midnight in India
  });
  it("gives null for an empty or broken box", () => {
    expect(fromIndiaInput("")).toBeNull();
    expect(fromIndiaInput("14/12/2026 11:00")).toBeNull();
  });
  it("moves a box by whole days, across a month end", () => {
    expect(shiftDays("2026-12-01T14:00", -2)).toBe("2026-11-29T14:00");
    expect(shiftDays("2026-11-29T14:00", 2)).toBe("2026-12-01T14:00");
  });
});

describe("stayNights", () => {
  it("counts India dates, at least one", () => {
    expect(stayNights("2026-12-12T08:30:00Z", "2026-12-14T05:30:00Z")).toBe(2); // 12 Dec 14:00 to 14 Dec 11:00
    expect(stayNights("2026-12-14T01:00:00Z", "2026-12-14T10:00:00Z")).toBe(1); // same day
    expect(stayNights("2026-12-13T18:00:00Z", "2026-12-14T05:30:00Z")).toBe(1); // 13 Dec 23:30 to 14 Dec 11:00
  });
});

describe("checkInError", () => {
  const now = new Date("2026-12-17T06:00:00Z");
  it("accepts an earlier check-in", () => {
    expect(checkInError("2026-12-15T08:30:00Z", now)).toBeNull();
  });
  it("refuses an empty, future or very old check-in", () => {
    expect(checkInError(null, now)).toMatch(/Enter the check-in/);
    expect(checkInError("2026-12-18T06:00:00Z", now)).toMatch(/in the future/);
    expect(checkInError("2025-11-01T06:00:00Z", now)).toMatch(/more than a year ago/);
  });
});
