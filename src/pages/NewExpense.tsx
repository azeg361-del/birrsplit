import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth.tsx';
import { todayISO, useHousehold } from '../lib/household.ts';
import { supabase, friendlyError } from '../lib/supabase.ts';
import { Avatar, EmptyState, ErrorNote, Loading, Money } from '../components/ui.tsx';
import { paymentsAfter } from '../lib/balances.ts';
import { formatETB, parsePriceToCents, splitEqually, toCents } from '../lib/money.ts';

type Row = { key: number; name: string; price: string };

let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, name: '', price: '' });

/** Add form at /expenses/new; the same form pre-filled at /expenses/:id/edit. */
export default function NewExpense() {
  const { id: editId } = useParams();
  const { profile } = useAuth();
  const { profiles, expenses, nameOf, loading, error } = useHousehold();
  const editing = editId ? expenses.find((x) => x.id === editId) : undefined;
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayISO());
  const [rows, setRows] = useState<Row[]>([blankRow()]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const focusKey = useRef<number | null>(null);
  const initialised = useRef(false);

  // New: everyone shares by default. Edit: start from the saved expense.
  useEffect(() => {
    if (initialised.current || !profiles.length) return;
    if (editId) {
      if (!editing) return;
      setTitle(editing.title);
      setDate(editing.spent_on);
      setRows(editing.expense_items.map((it) => ({ key: nextKey++, name: it.name, price: Number(it.price).toFixed(2) })));
      setSelected(new Set(editing.expense_splits.map((s) => s.profile_id)));
    } else {
      setSelected(new Set(profiles.map((p) => p.id)));
    }
    initialised.current = true;
  }, [profiles, editId, editing]);

  useEffect(() => {
    if (focusKey.current != null) {
      document.getElementById(`item-name-${focusKey.current}`)?.focus();
      focusKey.current = null;
    }
  }, [rows]);

  const parsed = rows.map((r) => ({ ...r, cents: parsePriceToCents(r.price) }));
  const filled = parsed.filter((r) => r.name.trim() || r.price.trim());
  const totalCents = filled.reduce((s, r) => s + (r.cents ?? 0), 0);
  const memberIds = [...selected];
  const shares = splitEqually(totalCents, memberIds);

  const rowProblems = filled.filter((r) => !r.name.trim() || r.cents == null);
  const problems: string[] = [];
  if (!title.trim()) problems.push('Give it a title (e.g. "Weekly groceries").');
  if (filled.length === 0) problems.push('Add at least one item.');
  if (rowProblems.length) problems.push('Each item needs a name and a price above 0 (up to 2 decimals).');
  if (selected.size === 0) problems.push('Tick at least one person to share the cost.');

  function update(key: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function addRow() {
    const row = blankRow();
    focusKey.current = row.key;
    setRows((rs) => [...rs, row]);
  }
  function removeRow(key: number) {
    setRows((rs) => (rs.length === 1 ? [blankRow()] : rs.filter((r) => r.key !== key)));
  }
  function onPriceKey(e: KeyboardEvent<HTMLInputElement>, key: number) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (rows[rows.length - 1]?.key === key) addRow();
    }
  }
  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problems.length) return;
    setSaving(true);
    setSaveError(null);
    const fields = {
      p_title: title.trim(),
      p_spent_on: date,
      p_items: filled.map((r) => ({ name: r.name.trim(), price: r.cents! / 100 })),
      p_member_ids: memberIds,
    };
    const { error } = editId
      ? await supabase.rpc('update_expense', { p_id: editId, ...fields })
      : await supabase.rpc('create_expense', { ...fields, p_is_settlement: false });
    setSaving(false);
    if (error) setSaveError(friendlyError(error));
    else navigate('/expenses');
  }

  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (editId && (!editing || editing.payer_id !== profile?.id || editing.is_settlement)) {
    return (
      <EmptyState title={!editing ? 'This expense no longer exists' : 'Only the person who paid can edit this'}>
        <Link to="/expenses" className="btn btn-primary">
          Back to expenses
        </Link>
      </EmptyState>
    );
  }
  const paidSince = editing ? paymentsAfter(editing, expenses) : [];

  return (
    <form className="stack-lg new-expense" onSubmit={submit} noValidate>
      <div>
        <h1 className="page-title">{editing ? 'Edit expense' : 'Add an expense'}</h1>
        <p className="muted">
          {editing ? 'Balances update as soon as you save. The old version is kept in the activity log.' : "You're logging this as the person who paid."}
        </p>
        {paidSince.length > 0 && (
          <p className="notice-warn">
            {paidSince.map((p) => `${nameOf(p.payer_id)} already recorded paying you ${formatETB(toCents(p.total))}`).join(', ')}{' '}
            after this expense. If you change the amounts, the settle-up suggestions will adjust for the difference.
          </p>
        )}
      </div>

      <section className="card pad stack">
        <label className="field">
          <span>What was it?</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Weekly groceries" />
        </label>
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
        </label>
      </section>

      <section className="card pad">
        <h2 className="section-title">Items</h2>
        <ol className="item-rows">
          {parsed.map((r, i) => {
            const bad = touched && (r.name.trim() || r.price.trim()) && (!r.name.trim() || r.cents == null);
            return (
              <li key={r.key} className={bad ? 'invalid' : ''}>
                <span className="item-num">{i + 1}</span>
                <input
                  id={`item-name-${r.key}`}
                  className="item-name"
                  aria-label={`Item ${i + 1} name`}
                  placeholder="Item, e.g. Teff 5 kg"
                  value={r.name}
                  maxLength={80}
                  onChange={(e) => update(r.key, { name: e.target.value })}
                />
                <div className="price-input">
                  <input
                    aria-label={`Item ${i + 1} price in ETB`}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={r.price}
                    onChange={(e) => update(r.key, { price: e.target.value })}
                    onKeyDown={(e) => onPriceKey(e, r.key)}
                  />
                  <span>ETB</span>
                </div>
                <button type="button" className="icon-btn" aria-label={`Remove item ${i + 1}`} onClick={() => removeRow(r.key)}>
                  ×
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" className="btn btn-ghost btn-block" onClick={addRow}>
          + Add another item
        </button>
        <div className="live-total">
          <span>Total</span>
          <Money cents={totalCents} />
        </div>
      </section>

      <section className="card pad">
        <div className="section-row">
          <h2 className="section-title">Who shares it?</h2>
          <div className="row-gap">
            <button type="button" className="btn-link" onClick={() => setSelected(new Set(profiles.map((p) => p.id)))}>
              All
            </button>
            <button type="button" className="btn-link" onClick={() => setSelected(new Set())}>
              None
            </button>
          </div>
        </div>
        <ul className="people-picker">
          {profiles.map((p) => {
            const on = selected.has(p.id);
            return (
              <li key={p.id}>
                <label className={`person ${on ? 'on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />
                  <Avatar name={p.display_name} id={p.id} size="sm" />
                  <span className="person-name">
                    {p.display_name}
                    {p.id === profile?.id && <span className="you-tag">you</span>}
                  </span>
                  <span className="person-share">{on ? <Money cents={shares.get(p.id) ?? 0} /> : <span className="muted">not sharing</span>}</span>
                </label>
              </li>
            );
          })}
        </ul>
        {selected.size > 0 && totalCents > 0 && (
          <p className="muted small">
            Split equally between {selected.size} {selected.size === 1 ? 'person' : 'people'}. Any leftover santim goes to the first few people.
          </p>
        )}
      </section>

      {touched && problems.length > 0 && (
        <ul className="problems" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {saveError && <ErrorNote>{saveError}</ErrorNote>}

      <div className="sticky-submit">
        <button className="btn btn-primary btn-block btn-lg" disabled={saving}>
          {saving ? 'Saving…' : <>{editing ? 'Save changes' : 'Save expense'} · <Money cents={totalCents} /></>}
        </button>
      </div>
    </form>
  );
}
