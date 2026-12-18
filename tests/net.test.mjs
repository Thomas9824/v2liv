import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { computeNet, getNetPeriod, getNextDeclaration, getPaymentDate, getRates, getReceivedByMonth, getWorkSpan, parseAmount } = loadModule('net');
const profile = (changes = {}) => ({
  regime: 'bic_commercial',
  frequence: 'mensuelle',
  impot: '0',
  acre: false,
  debut_activite: null,
  taux_autre: null,
  ...changes,
});
const iso = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

test('contributions, flat tax and repairs are taken from the turnover', () => {
  const turnover = new Map([['2026-11', 1000]]);
  const repairs = [
    { id: 1, date: '2026-11-03', libelle: 'Pneu', montant: 40 },
    { id: 2, date: '2026-12-01', libelle: 'Freins', montant: 25 },
  ];
  assert.deepEqual(computeNet(profile({ impot: 'liberatoire' }), ['2026-11'], turnover, repairs), {
    turnover: 1000, contributions: 213, tax: 17, urssaf: 230, afterUrssaf: 770, repairs: 40, net: 730,
  });
});

test('without the flat tax, half of the turnover is taxed, outside the Urssaf', () => {
  const result = computeNet(profile({ impot: '11' }), ['2026-11'], new Map([['2026-11', 1000]]));
  assert.equal(result.tax, 55);
  assert.equal(result.urssaf, 213);
  assert.equal(result.net, 732);
});

test('the Acre lasts until the end of the third quarter after the start', () => {
  const recent = profile({ acre: true, debut_activite: '2026-09-03' });
  assert.equal(getRates(recent, '2027-06').social, 15.9);
  assert.equal(getRates(recent, '2027-07').social, 21.2);
  const before = profile({ acre: true, debut_activite: '2026-06-30' });
  assert.equal(getRates(before, '2026-12').social, 10.6);
  assert.equal(getRates(before, '2027-04').social, 21.2);
});

test('a year counts each month with its own rate', () => {
  const turnover = new Map([['2026-03', 1000], ['2026-04', 1000]]);
  const year = getNetPeriod('year', new Date(2026, 5, 1));
  const result = computeNet(profile({ acre: true, debut_activite: '2025-05-10' }), year.months, turnover);
  assert.equal(result.contributions, 107 + 213);
});

test('another regime uses the rate of the user', () => {
  const result = computeNet(profile({ regime: 'autre', taux_autre: 45 }), ['2026-11'], new Map([['2026-11', 200]]));
  assert.equal(result.net, 110);
});

test('periods cross years', () => {
  assert.deepEqual(getNetPeriod('quarter', new Date(2026, 1, 1), -1), {
    label: '4e trimestre 2025',
    months: ['2025-10', '2025-11', '2025-12'],
  });
  assert.equal(getNetPeriod('quarter', new Date(2026, 1, 1)).label, '1er trimestre 2026');
  assert.deepEqual(getNetPeriod('month', new Date(2026, 0, 31), -1).months, ['2025-12']);
});

test('the next declaration is the last closed period until its deadline', () => {
  const monthly = getNextDeclaration(profile(), new Date(2026, 11, 31, 18));
  assert.deepEqual([monthly.months, iso(monthly.deadline)], [['2026-11'], '2026-12-31']);
  const quarterly = profile({ frequence: 'trimestrielle' });
  const closed = getNextDeclaration(quarterly, new Date(2027, 0, 31));
  assert.deepEqual([closed.label, iso(closed.deadline)], ['4e trimestre 2026', '2027-1-31']);
  const running = getNextDeclaration(quarterly, new Date(2026, 11, 17));
  assert.deepEqual([running.ongoing, iso(running.deadline)], [true, '2027-1-31']);
});

test('amounts are read as they are written in French', () => {
  assert.equal(parseAmount('1 045,90 €'), 1045.9);
  assert.equal(parseAmount('45'), 45);
  for (const text of ['', '-5', '4,567', 'abc']) assert.equal(parseAmount(text), null);
});

test('a week is paid on the second Monday after it', () => {
  // Monday 7 and Sunday 13 December 2026.
  for (const day of [7, 10, 13]) assert.equal(iso(getPaymentDate(new Date(2026, 11, day))), '2026-12-21');
  assert.equal(iso(getPaymentDate(new Date(2026, 11, 14))), '2026-12-28');
  assert.equal(iso(getPaymentDate(new Date(2026, 11, 21))), '2027-1-4');
});

test('the money counts in the month it is received', () => {
  const day = (month, date, totalPay) => ({ startDate: new Date(2026, month - 1, date), totalPay });
  const received = getReceivedByMonth([day(11, 22, 10), day(11, 23, 20), day(12, 20, 30), day(12, 21, 40)]);
  assert.deepEqual([...received], [['2026-11', 10], ['2026-12', 50], ['2027-01', 40]]);
});

test('the weeks paid during a period follow each other without gap', () => {
  const span = (...months) => Object.values(getWorkSpan(months)).map(iso);
  assert.deepEqual(span('2026-11'), ['2026-10-19', '2026-11-22']);
  assert.deepEqual(span('2026-12'), ['2026-11-23', '2026-12-20']);
  assert.deepEqual(span('2026-10', '2026-11', '2026-12'), ['2026-9-21', '2026-12-20']);
  for (let date = new Date(2026, 0, 1); date.getFullYear() < 2028; date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)) {
    const payment = getPaymentDate(date);
    const { from, to } = getWorkSpan([`${payment.getFullYear()}-${String(payment.getMonth() + 1).padStart(2, '0')}`]);
    assert.ok(from <= date && date <= to, iso(date));
  }
});
