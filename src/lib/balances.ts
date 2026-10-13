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
  created_at: string;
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

export type Transfer = { from: string; to: string; amount: number };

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
    transfers.push({ from: d.id, to: c.id, amount });
    d.amt -= amount;
    c.amt -= amount;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return transfers;
}
