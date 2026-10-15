import { toCents } from './money.ts';

export type Profile = { id: string; display_name: string; created_at: string };
export type ExpenseItem = { id: string; name: string; price: string | number; position: number };
export type ExpenseSplit = { profile_id: string; share: string | number };
export type Expense = {
  id: string;
  payer_id: string;
  title: string;
  total: string | number;
  spent_on: string;
  is_settlement: boolean;
  payment_method?: string | null;
  created_at: string;
  updated_at?: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  expense_items: ExpenseItem[];
  expense_splits: ExpenseSplit[];
};

export type Balance = {
  id: string;
  paid: number; // cents paid for purchases
  share: number; // cents of purchase costs that are theirs
  paymentsSent: number; // settle-up payments made
  paymentsReceived: number; // settle-up payments received
  net: number; // + = is owed money, − = owes money
};

/** net = sum(paid) − sum(shares), with settle-up payments counted the same way. */
export function computeBalances(profiles: Profile[], expenses: Expense[]): Map<string, Balance> {
  const map = new Map<string, Balance>();
  for (const p of profiles) {
    map.set(p.id, { id: p.id, paid: 0, share: 0, paymentsSent: 0, paymentsReceived: 0, net: 0 });
  }
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) {
      b = { id, paid: 0, share: 0, paymentsSent: 0, paymentsReceived: 0, net: 0 };
      map.set(id, b);
    }
    return b;
  };
  for (const e of expenses) {
    const total = toCents(e.total);
    const payer = get(e.payer_id);
    payer.net += total;
    if (e.is_settlement) payer.paymentsSent += total;
    else payer.paid += total;
    for (const s of e.expense_splits) {
      const share = toCents(s.share);
      const b = get(s.profile_id);
      b.net -= share;
      if (e.is_settlement) b.paymentsReceived += share;
      else b.share += share;
    }
  }
  return map;
}

/**
 * The pieces that make up a balance, signed the way they affect it:
 * net = bought − share + payments sent − payments received.
 */
export function balanceParts(b: Balance): { label: string; cents: number }[] {
  return [
    { label: 'bought', cents: b.paid },
    { label: 'share', cents: -b.share },
    { label: 'paid to others', cents: b.paymentsSent },
    { label: 'received', cents: -b.paymentsReceived },
  ].filter((p) => p.cents !== 0);
}

/**
 * Settle-up payments that were made toward this expense's payer by people sharing it,
 * after it was created. Deleting the expense leaves those payments in place.
 */
export function paymentsAfter(e: Expense, all: Expense[]): Expense[] {
  const sharers = new Set(e.expense_splits.map((s) => s.profile_id));
  return all.filter(
    (x) =>
      x.is_settlement &&
      !x.deleted_at &&
      x.created_at > e.created_at &&
      sharers.has(x.payer_id) &&
      x.expense_splits.some((s) => s.profile_id === e.payer_id),
  );
}

/** True if this person paid it or has a share in it. */
export function involves(e: Expense, profileId: string | undefined): boolean {
  return e.payer_id === profileId || e.expense_splits.some((s) => s.profile_id === profileId);
}

/** Purchases are visible to everyone; settle-up payments only to the two people involved. */
export function visibleTo(e: Expense, profileId: string | undefined): boolean {
  return !e.is_settlement || involves(e, profileId);
}

export type Transfer = { from: string; to: string; amount: number };

export type PairLine = {
  expense: Expense;
  /** Whose purchase or payment this is: the debtor ("from") or the creditor ("to"). */
  by: 'from' | 'to';
  /** How much this entry adds to what `from` owes `to` (negative: reduces it). */
  effect: number;
};

/** Every active entry between two people that affects what `from` owes `to`. */
export function pairLines(from: string, to: string, expenses: Expense[]): PairLine[] {
  const lines: PairLine[] = [];
  for (const e of expenses) {
    if (e.deleted_at) continue;
    for (const s of e.expense_splits) {
      const share = toCents(s.share);
      if (e.payer_id === to && s.profile_id === from) {
        // `to` bought something `from` shares (+), or `to` paid `from` back (+).
        lines.push({ expense: e, by: 'to', effect: share });
      } else if (e.payer_id === from && s.profile_id === to) {
        // `from` bought something `to` shares (−), or `from` paid `to` (−).
        lines.push({ expense: e, by: 'from', effect: -share });
      }
    }
  }
  return lines;
}

/**
 * Direct settle-up: for every pair of people, what one owes the other from their own
 * shared purchases and payments only. No combining across the household.
 */
export function settleUp(profileIds: string[], expenses: Expense[]): Transfer[] {
  const ids = [...profileIds].sort();
  const transfers: Transfer[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const owed = pairLines(ids[i], ids[j], expenses).reduce((sum, l) => sum + l.effect, 0);
      if (owed > 0) transfers.push({ from: ids[i], to: ids[j], amount: owed });
      else if (owed < 0) transfers.push({ from: ids[j], to: ids[i], amount: -owed });
    }
  }
  return transfers.sort((a, b) => b.amount - a.amount);
}

