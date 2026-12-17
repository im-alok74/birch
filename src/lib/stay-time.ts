// Front-desk dates are always India time, whatever clock the desk laptop or phone is set to.

const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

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

/** Nights between two India dates, at least one, as the database counts them (stay_nights). */
export function stayNights(checkIn: string | Date, out: string | Date): number {
  const day = (t: string | Date) => Date.parse(`${toIndiaInput(t).slice(0, 10)}T00:00:00Z`);
  return Math.max(1, Math.round((day(out) - day(checkIn)) / 86_400_000));
}

/** Why these times cannot be saved, or null. Mirrors the database checks so the desk sees it before saving. */
export function stayTimesError(checkIn: string | null, out: string | null, now = new Date(), backDays = 30): string | null {
  if (!checkIn) return "Enter the check-in date and time.";
  const soon = now.getTime() + 10 * 60_000;
  if (Date.parse(checkIn) > soon) return "The check-in time is in the future.";
  if (!out) return null;
  if (Date.parse(out) <= Date.parse(checkIn)) return "The check-out time must be after the check-in time.";
  if (Date.parse(out) > soon) return "The check-out time is in the future. Leave it empty for a guest who is still in the room.";
  const today = Date.parse(`${toIndiaInput(now).slice(0, 10)}T00:00:00Z`);
  const outDay = Date.parse(`${toIndiaInput(out).slice(0, 10)}T00:00:00Z`);
  if ((today - outDay) / 86_400_000 > backDays) return `The invoice can be dated at most ${backDays} days back.`;
  return null;
}
