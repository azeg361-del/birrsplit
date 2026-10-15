import { balanceLines, directBetween, involves, type Balance, type BalanceLine, type Expense, type Transfer } from '../lib/balances.ts';
import { formatDate } from '../lib/household.ts';
import { methodLabel } from '../lib/paymentMethods.ts';
import { Money } from './ui.tsx';

type Props = {
  transfer: Transfer;
  balances: Map<string, Balance>;
  expenses: Expense[];
  meId?: string;
  nameOf: (id: string) => string;
};

/** Explains one settle-up suggestion: how it was matched, and where the debt comes from. */
export default function TransferDetails({ transfer: t, balances, expenses, meId, nameOf }: Props) {
  const who = (id: string) => (id === meId ? 'You' : nameOf(id));
  const poss = (id: string) => (id === meId ? 'Your' : `${nameOf(id)}'s`);
  const possLower = (id: string) => (id === meId ? 'your' : `${nameOf(id)}'s`);
  const whoLower = (id: string) => (id === meId ? 'you' : nameOf(id));
  const from = who(t.from);
  const to = whoLower(t.to);
  const fromNet = balances.get(t.from)?.net ?? 0;
  const toNet = balances.get(t.to)?.net ?? 0;

  // Settle-up payments the viewer isn't part of stay private: show them as one total.
  const all = balanceLines(t.from, expenses);
  const shown = all.filter((l) => !l.expense.is_settlement || involves(l.expense, meId));
  const hiddenEffect = all.filter((l) => !shown.includes(l)).reduce((s, l) => s + l.effect, 0);

  const direct = directBetween(t.from, t.to, expenses);
  const clearsDebtor = t.amount === t.fromOwed;

  function describe(l: BalanceLine): string {
    const e = l.expense;
    if (l.kind === 'paid') {
      const via = methodLabel(e.payment_method);
      return `Paid ${whoLower(e.expense_splits[0]?.profile_id ?? '')}${via ? ` via ${via}` : ''}`;
    }
    if (l.kind === 'received') return `Received a payment from ${whoLower(e.payer_id)}`;
    if (l.kind === 'bought') {
      return l.share ? `Bought it (${fmt(l.bought)}), own share ${fmt(l.share)}` : `Bought it for others (${fmt(l.bought)})`;
    }
    return `Share of ${possLower(e.payer_id)} purchase (${fmt(toCentsOf(e))} split ${e.expense_splits.length} ways)`;
  }

  return (
    <div className="transfer-details">
      <h3 className="td-title">How {fmt(t.amount)} was worked out</h3>

      <ol className="td-steps">
        <li>
          {from} {t.from === meId ? 'owe' : 'owes'} <strong>{fmt(-fromNet)}</strong> in total (balance{' '}
          <Money cents={fromNet} signed />
          ). {cap(to)} {t.to === meId ? 'are' : 'is'} owed <strong>{fmt(toNet)}</strong> in total.
        </li>
        <li>
          The app matches the person who owes the most with the person owed the most. At this step {whoLower(t.from)} still
          owed <strong>{fmt(t.fromOwed)}</strong> and {to} {t.to === meId ? 'were' : 'was'} still owed{' '}
          <strong>{fmt(t.toOwed)}</strong>.
        </li>
        <li>
          {from} {t.from === meId ? 'pay' : 'pays'} the smaller of the two, <strong>{fmt(t.amount)}</strong>.{' '}
          {clearsDebtor
            ? `That clears ${whoLower(t.from)} completely${t.toOwed > t.amount ? `; the other ${fmt(t.toOwed - t.amount)} owed to ${to} comes from someone else` : ''}.`
            : `That covers everything owed to ${to}; ${whoLower(t.from)} still ${t.from === meId ? 'pay' : 'pays'} the other ${fmt(t.fromOwed - t.amount)} to someone else.`}
        </li>
      </ol>

      <h4 className="td-sub">Where {possLower(t.from)} balance comes from</h4>
      <ul className="td-lines">
        {shown.map((l) => (
          <li key={l.expense.id}>
            <div>
              <p className="td-line-title">{l.expense.is_settlement ? 'Settle-up payment' : l.expense.title}</p>
              <p className="muted small">
                {formatDate(l.expense.spent_on)} · {describe(l)}
              </p>
            </div>
            <Money cents={l.effect} signed className="strong" />
          </li>
        ))}
        {hiddenEffect !== 0 && (
          <li>
            <div>
              <p className="td-line-title">Other settle-up payments</p>
              <p className="muted small">Payments between other people are private</p>
            </div>
            <Money cents={hiddenEffect} signed className="strong" />
          </li>
        )}
        <li className="td-total">
          <span>Balance</span>
          <Money cents={fromNet} signed />
        </li>
      </ul>

      <h4 className="td-sub">
        Directly between {whoLower(t.from)} and {to}
      </h4>
      <ul className="td-direct">
        <li>
          <span>
            {poss(t.from)} shares of {possLower(t.to)} purchases
          </span>
          <Money cents={direct.aSharesInB} />
        </li>
        <li>
          <span>
            minus {possLower(t.to)} shares of {possLower(t.from)} purchases
          </span>
          <Money cents={-direct.bSharesInA} signed />
        </li>
        {(direct.aPaidB !== 0 || direct.bPaidA !== 0) && (
          <li>
            <span>adjusted by settle-up payments between them</span>
            <Money cents={direct.bPaidA - direct.aPaidB} signed />
          </li>
        )}
        <li className="td-total">
          <span>
            {direct.net >= 0 ? `${from} ${t.from === meId ? 'owe' : 'owes'} ${to} directly` : `${cap(to)} ${t.to === meId ? 'owe' : 'owes'} ${whoLower(t.from)} directly`}
          </span>
          <Money cents={Math.abs(direct.net)} />
        </li>
      </ul>
      {direct.net !== t.amount && (
        <p className="muted small">
          The suggestion ({fmt(t.amount)}) differs from the direct amount because the app combines debts across the whole
          household so fewer payments are needed. Everyone still ends up exactly even.
        </p>
      )}
    </div>
  );
}

const fmtter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmt(cents: number): string {
  return `${fmtter.format(Math.abs(cents) / 100)} ETB`;
}
function toCentsOf(e: Expense): number {
  return Math.round(Number(e.total) * 100);
}
function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
