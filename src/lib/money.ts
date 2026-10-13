// All money math is done in integer cents to avoid floating-point drift.

const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function toCents(value: number | string): number {
  return Math.round(Number(value) * 100);
}

export function formatETB(cents: number): string {
  const sign = cents < 0 ? '−' : '';
  return `${sign}${fmt.format(Math.abs(cents) / 100)} ETB`;
}

/** Parses user input like "1,250.5" into cents; null if invalid or not positive. */
export function parsePriceToCents(input: string): number | null {
  const s = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(parseFloat(s) * 100);
  return cents > 0 ? cents : null;
}

/**
 * Equal split, matching the database's create_expense(): members sorted by id,
 * leftover cents go to the first ones so the shares sum exactly to the total.
 */
export function splitEqually(totalCents: number, memberIds: string[]): Map<string, number> {
  const ids = [...new Set(memberIds)].sort();
  const shares = new Map<string, number>();
  if (ids.length === 0) return shares;
  const base = Math.floor(totalCents / ids.length);
  const rem = totalCents % ids.length;
  ids.forEach((id, i) => shares.set(id, base + (i < rem ? 1 : 0)));
  return shares;
}
