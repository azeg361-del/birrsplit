import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBalances, settleUp, type Expense, type Profile } from './balances.ts';
import { parsePriceToCents, splitEqually, formatETB } from './money.ts';

const people: Profile[] = ['a', 'b', 'c'].map((id) => ({ id, display_name: id, created_at: '' }));
const exp = (payer: string, total: number, splits: Record<string, number>, is_settlement = false): Expense => ({
  id: Math.random().toString(), payer_id: payer, title: 't', total, spent_on: '2026-10-13', is_settlement,
  created_at: '', expense_items: [],
  expense_splits: Object.entries(splits).map(([profile_id, share]) => ({ profile_id, share })),
});

test('splitEqually distributes leftover cents and sums to total', () => {
  const s = splitEqually(10000, ['c', 'a', 'b']);
  assert.deepEqual([...s.entries()], [['a', 3334], ['b', 3333], ['c', 3333]]);
  assert.equal([...s.values()].reduce((x, y) => x + y, 0), 10000);
});

test('parsePriceToCents', () => {
  assert.equal(parsePriceToCents('1,250.5'), 125050);
  assert.equal(parsePriceToCents('0'), null);
  assert.equal(parsePriceToCents('1.234'), null);
  assert.equal(parsePriceToCents('abc'), null);
});

test('balances and settle-up', () => {
  const expenses = [exp('a', 300, { a: 100, b: 100, c: 100 }), exp('b', 60, { b: 30, c: 30 })];
  const bal = computeBalances(people, expenses);
  assert.equal(bal.get('a')!.net, 20000);
  assert.equal(bal.get('b')!.net, -7000);
  assert.equal(bal.get('c')!.net, -13000);
  assert.deepEqual(settleUp(bal.values()), [
    { from: 'c', to: 'a', amount: 13000, fromOwed: 13000, toOwed: 20000 },
    { from: 'b', to: 'a', amount: 7000, fromOwed: 7000, toOwed: 7000 },
  ]);
  // Recording the suggested payments clears everyone.
  const after = computeBalances(people, [...expenses, exp('c', 130, { a: 130 }, true), exp('b', 70, { a: 70 }, true)]);
  assert.deepEqual([...after.values()].map((b) => b.net), [0, 0, 0]);
  assert.equal(after.get('a')!.paid, 30000);
  assert.equal(after.get('a')!.paymentsReceived, 20000);
});

test('formatETB', () => {
  assert.equal(formatETB(25000), '250.00 ETB');
  assert.equal(formatETB(-123456), '−1,234.56 ETB');
});

test('balance breakdown and payments made after an expense (kurs scenario)', async () => {
  const { balanceParts, paymentsAfter } = await import('./balances.ts');
  const ids = ['me', 'abuzer', 'amiz', 'abdu', 'uza', 'bini'];
  const ppl = ids.map((id) => ({ id, display_name: id, created_at: '' }));
  const mk = (id: string, payer: string, total: number, splits: Record<string, number>, created_at: string, extra: Partial<Expense> = {}): Expense => ({
    ...exp(payer, total, splits), id, created_at, deleted_at: null, deleted_by: null, ...extra,
  });
  const tomato = mk('tomato', 'abuzer', 160, { me: 80, abuzer: 80 }, '2026-10-13T08:00', { deleted_at: '2026-10-13T12:00' });
  const payment = mk('pay', 'me', 80, { abuzer: 80 }, '2026-10-13T09:00', { is_settlement: true });
  const kurs = mk('kurs', 'me', 470, { me: 78.33, abuzer: 78.34, amiz: 78.34, abdu: 78.33, uza: 78.33, bini: 78.33 }, '2026-10-13T10:00');
  const live = [payment, kurs];
  const bal = computeBalances(ppl, live);
  assert.equal(bal.get('me')!.net, 47167);
  assert.equal(bal.get('abuzer')!.net, -15834);
  assert.deepEqual(balanceParts(bal.get('abuzer')!), [{ label: 'share', cents: -7834 }, { label: 'received', cents: -8000 }]);
  assert.deepEqual(balanceParts(bal.get('me')!), [{ label: 'bought', cents: 47000 }, { label: 'share', cents: -7833 }, { label: 'paid to others', cents: 8000 }]);
  // Deleting tomato would have warned Abuzer that "me" already paid him after it.
  assert.deepEqual(paymentsAfter({ ...tomato, deleted_at: null }, live).map((p) => p.id), ['pay']);
  assert.deepEqual(paymentsAfter(kurs, live), []);
});

test('settle-up payments are only visible to the two people involved', async () => {
  const { visibleTo } = await import('./balances.ts');
  const purchase = exp('a', 300, { a: 100, b: 100, c: 100 });
  const payment = exp('b', 100, { a: 100 }, true); // b paid a
  assert.equal(visibleTo(purchase, 'c'), true);
  assert.equal(visibleTo(payment, 'a'), true);
  assert.equal(visibleTo(payment, 'b'), true);
  assert.equal(visibleTo(payment, 'c'), false);
});

test('transfer explanation: lines sum to balance, direct debts net across household', async () => {
  const { balanceLines, directBetween } = await import('./balances.ts');
  // You owe Abudi 200 and Amiz 200; then Abudi pays 250 shared by you and Amiz.
  const ppl = ['me', 'abudi', 'amiz'].map((id) => ({ id, display_name: id, created_at: '' }));
  const live = [
    exp('abudi', 400, { abudi: 200, me: 200 }),
    exp('amiz', 400, { amiz: 200, me: 200 }),
    exp('abudi', 250, { me: 125, amiz: 125 }),
  ];
  const bal = computeBalances(ppl, live);
  const t = settleUp(bal.values());
  assert.deepEqual(t.map(({ from, to, amount }) => ({ from, to, amount })), [
    { from: 'me', to: 'abudi', amount: 45000 },
    { from: 'me', to: 'amiz', amount: 7500 },
  ]);
  const lines = balanceLines('me', live);
  assert.equal(lines.reduce((s, l) => s + l.effect, 0), bal.get('me')!.net);
  assert.deepEqual(lines.map((l) => l.kind), ['share', 'share', 'share']);
  assert.equal(directBetween('me', 'abudi', live).net, 32500); // 200 + 125
  assert.equal(directBetween('me', 'amiz', live).net, 20000);
  assert.equal(directBetween('amiz', 'abudi', live).net, 12500); // netted into me -> abudi
});
