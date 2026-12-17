import { describe, expect, it } from "vitest";
import { fromIndiaInput, stayNights, stayTimesError, toIndiaInput } from "./stay-time";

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
});

describe("stayNights", () => {
  it("counts India dates, at least one", () => {
    expect(stayNights("2026-12-12T08:30:00Z", "2026-12-14T05:30:00Z")).toBe(2); // 12 Dec 14:00 to 14 Dec 11:00
    expect(stayNights("2026-12-14T01:00:00Z", "2026-12-14T10:00:00Z")).toBe(1); // same day
    expect(stayNights("2026-12-13T18:00:00Z", "2026-12-14T05:30:00Z")).toBe(1); // 13 Dec 23:30 to 14 Dec 11:00
  });
});

describe("stayTimesError", () => {
  const now = new Date("2026-12-17T06:00:00Z"); // 17 Dec 11:30 India
  it("accepts a past stay inside the limit and a guest still in", () => {
    expect(stayTimesError("2026-12-12T08:30:00Z", "2026-12-14T05:30:00Z", now)).toBeNull();
    expect(stayTimesError("2026-12-16T16:30:00Z", null, now)).toBeNull();
  });
  it("refuses times that cannot be right", () => {
    expect(stayTimesError("2026-12-18T06:00:00Z", null, now)).toMatch(/check-in time is in the future/);
    expect(stayTimesError("2026-12-14T05:30:00Z", "2026-12-12T08:30:00Z", now)).toMatch(/after the check-in/);
    expect(stayTimesError("2026-12-16T05:30:00Z", "2026-12-18T05:30:00Z", now)).toMatch(/check-out time is in the future/);
    expect(stayTimesError("2026-11-10T05:30:00Z", "2026-11-12T05:30:00Z", now)).toMatch(/at most 30 days back/);
    expect(stayTimesError("2026-11-10T05:30:00Z", "2026-11-17T05:30:00Z", now)).toBeNull(); // exactly 30 days back
  });
});
