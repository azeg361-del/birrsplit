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

export type Transfer = {
  from: string;
  to: string;
  amount: number;
  /** What `from` still owed, and `to` was still owed, when this payment was matched. */
  fromOwed: number;
  toOwed: number;
};

/** Greedy settle-up: repeatedly match the biggest debtor with the biggest creditor. */
export function settleUp(balances: Iterable<Balance>): Transfer[] {
  const debtors = [] as { id: string; amt: number }[];
  const creditors = [] as { id: string; amt: number }[];
  for (const b of balances) {
    if (b.net < 0) debtors.push({ id: b.id, amt: -b.net });
    else if (b.net > 0) creditors.push({ id: b.id, amt: b.net });
  }
  const transfers: Transfer[] = [];
  const byAmt = (a: { amt: number }, b: { amt: number }) => b.amt - a.amt;
  while (debtors.length && creditors.length) {
    debtors.sort(byAmt);
    creditors.sort(byAmt);
    const d = debtors[0];
    const c = creditors[0];
    const amount = Math.min(d.amt, c.amt);
    transfers.push({ from: d.id, to: c.id, amount, fromOwed: d.amt, toOwed: c.amt });
    d.amt -= amount;
    c.amt -= amount;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return transfers;
}

export type BalanceLine = {
  expense: Expense;
  kind: 'bought' | 'share' | 'paid' | 'received';
  bought: number;
  share: number;
  /** How this entry moved the person's balance (+ owed more to them, − they owe more). */
  effect: number;
};

/** Every active entry that moved this person's balance; the effects sum to their balance. */
export function balanceLines(personId: string, expenses: Expense[]): BalanceLine[] {
  const lines: BalanceLine[] = [];
  for (const e of expenses) {
    if (e.deleted_at) continue;
    const bought = e.payer_id === personId ? toCents(e.total) : 0;
    const split = e.expense_splits.find((s) => s.profile_id === personId);
    const share = split ? toCents(split.share) : 0;
    const effect = bought - share;
    if (bought === 0 && share === 0) continue;
    const kind = e.is_settlement ? (bought ? 'paid' : 'received') : bought ? 'bought' : 'share';
    lines.push({ expense: e, kind, bought, share, effect });
  }
  return lines;
}

/** What `a` owes `b` from their entries with each other alone (negative: b owes a). */
export function directBetween(a: string, b: string, expenses: Expense[]) {
  let aSharesInB = 0; // a's shares of b's purchases
  let bSharesInA = 0; // b's shares of a's purchases
  let aPaidB = 0; // settle-up payments a -> b
  let bPaidA = 0; // settle-up payments b -> a
  for (const e of expenses) {
    if (e.deleted_at) continue;
    for (const s of e.expense_splits) {
      const share = toCents(s.share);
      if (e.payer_id === b && s.profile_id === a) {
        if (e.is_settlement) bPaidA += share;
        else aSharesInB += share;
      } else if (e.payer_id === a && s.profile_id === b) {
        if (e.is_settlement) aPaidB += share;
        else bSharesInA += share;
      }
    }
  }
  return { aSharesInB, bSharesInA, aPaidB, bPaidA, net: aSharesInB - bSharesInA - aPaidB + bPaidA };
}
