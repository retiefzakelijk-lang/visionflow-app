/** Helpers for typing dates as YYYY-MM-DD with instant feedback. */

/** Turns whatever is typed into a partial YYYY-MM-DD: digits only, dashes added as you type. */
export function formatIsoTyping(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

export type DateRule = 'any' | 'future' | 'past' | { minAge: number };

const todayIso = (now: Date) => now.toISOString().slice(0, 10);

/** An empty string means the date is fine (or not complete yet when `final` is false). */
export function validateIsoDate(value: string, rule: DateRule = 'any', final = true, now = new Date()): string {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return final ? 'Enter the date as year, month, day, for example 2027-06-30' : '';
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return 'This date does not exist';
  if (rule === 'future' && value < todayIso(now)) return 'This date is in the past. Enter a document that is still valid.';
  if (rule === 'past' && value > todayIso(now)) return 'This date is in the future';
  if (typeof rule === 'object') {
    let age = now.getUTCFullYear() - y;
    if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age -= 1;
    if (age < 0 || age > 110) return 'Check the year of birth';
    if (age < rule.minAge) return `You must be ${rule.minAge} or older`;
  }
  return '';
}
