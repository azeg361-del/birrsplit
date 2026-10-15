import { involves, pairLines, type Expense, type PairLine, type Transfer } from '../lib/balances.ts';
import { formatDate } from '../lib/household.ts';
import { toCents } from '../lib/money.ts';
import { methodLabel } from '../lib/paymentMethods.ts';
import { Money } from './ui.tsx';

type Props = {
  transfer: Transfer;
  expenses: Expense[];
  meId?: string;
  nameOf: (id: string) => string;
};

/** Lists every entry between the two people; the lines add up to the suggested amount. */
export default function TransferDetails({ transfer: t, expenses, meId, nameOf }: Props) {
  const name = (id: string) => (id === meId ? 'you' : nameOf(id));
  const Name = (id: string) => (id === meId ? 'You' : nameOf(id));
  const poss = (id: string) => (id === meId ? 'your' : `${nameOf(id)}'s`);
  const Poss = (id: string) => (id === meId ? 'Your' : `${nameOf(id)}'s`);

  // Payments between two other people stay private: show them as one total.
  const all = pairLines(t.from, t.to, expenses);
  const shown = all.filter((l) => !l.expense.is_settlement || involves(l.expense, meId));
  const hidden = all.filter((l) => !shown.includes(l)).reduce((s, l) => s + l.effect, 0);

  function describe(l: PairLine): string {
    const e = l.expense;
    const buyer = l.by === 'to' ? t.to : t.from;
    const sharer = l.by === 'to' ? t.from : t.to;
    if (e.is_settlement) {
      const via = methodLabel(e.payment_method);
      return `${Name(buyer)} paid ${name(sharer)}${via ? ` via ${via}` : ''}`;
    }
    return `${Poss(buyer)} purchase of ${fmt(toCents(e.total))}, split ${e.expense_splits.length} ways · ${poss(sharer)} share`;
  }

  return (
    <div className="transfer-details">
      <h4 className="td-sub">
        Between {name(t.from)} and {name(t.to)}
      </h4>
      <ul className="td-lines">
        {shown.map((l, i) => (
          <li key={`${l.expense.id}-${i}`}>
            <div>
              <p className="td-line-title">{l.expense.is_settlement ? 'Settle-up payment' : l.expense.title}</p>
              <p className="muted small">
                {formatDate(l.expense.spent_on)} · {describe(l)}
              </p>
            </div>
            <Money cents={l.effect} signed className="strong" />
          </li>
        ))}
        {hidden !== 0 && (
          <li>
            <div>
              <p className="td-line-title">Settle-up payments</p>
              <p className="muted small">Payments between them are private</p>
            </div>
            <Money cents={hidden} signed className="strong" />
          </li>
        )}
        <li className="td-total">
          <span>
            {Name(t.from)} {t.from === meId ? 'owe' : 'owes'} {name(t.to)}
          </span>
          <Money cents={t.amount} />
        </li>
      </ul>
      <p className="muted small">
        + adds to what {name(t.from)} {t.from === meId ? 'owe' : 'owes'}. − is {poss(t.to)} share of {poss(t.from)}{' '}
        purchases, or money already paid.
      </p>
    </div>
  );
}

const fmtter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmt(cents: number): string {
  return `${fmtter.format(Math.abs(cents) / 100)} ETB`;
}
