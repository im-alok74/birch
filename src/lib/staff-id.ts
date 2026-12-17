// Staff can sign in with an email, or with a short ID such as "kitchen1" (handy for a shared kitchen login). Supabase accounts
// need an email, so an ID is stored behind a private address that never receives mail.
export const STAFF_ID_DOMAIN = "staff.birch.local";

/** The email behind what was typed: an email as it is (lower case), a short ID as id@staff.birch.local, else null. */
export function staffEmail(input: unknown): string | null {
  const v = String(input ?? "").trim().toLowerCase();
  if (v.includes("@")) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 120 ? v : null;
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(v) ? `${v}@${STAFF_ID_DOMAIN}` : null;
}

/** How an account is shown: a short ID without the private address, an email as it is. */
export const staffLabel = (email: string) => (email.endsWith(`@${STAFF_ID_DOMAIN}`) ? email.slice(0, -STAFF_ID_DOMAIN.length - 1) : email);
