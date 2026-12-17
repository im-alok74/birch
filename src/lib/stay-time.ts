// Front-desk dates are always India time, whatever clock the desk laptop or phone is set to.

const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = 86_400_000;

/** "2026-12-14T11:00" in India time, for a datetime-local box. */
export function toIndiaInput(t: string | Date): string {
  const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** The moment a datetime-local box means, read as India time. Empty or malformed gives null. */
export function fromIndiaInput(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The same box value moved by whole days (India has no daylight saving, so a day is always 24 hours). */
export function shiftDays(v: string, days: number): string {
  const t = fromIndiaInput(v);
  return t ? toIndiaInput(new Date(Date.parse(t) + days * DAY)) : v;
}

/** Nights between two India dates, at least one, as the database counts them (stay_nights). */
export function stayNights(checkIn: string | Date, out: string | Date): number {
  const day = (t: string | Date) => Date.parse(`${toIndiaInput(t).slice(0, 10)}T00:00:00Z`);
  return Math.max(1, Math.round((day(out) - day(checkIn)) / DAY));
}

/** Why this check-in time cannot be saved, or null. Mirrors the database check so the desk sees it before saving. */
export function checkInError(checkIn: string | null, now = new Date()): string | null {
  if (!checkIn) return "Enter the check-in date and time.";
  if (Date.parse(checkIn) > now.getTime() + 10 * 60_000) return "The check-in time is in the future.";
  if (Date.parse(checkIn) < now.getTime() - 365 * DAY) return "The check-in date is more than a year ago. Check the year.";
  return null;
}
