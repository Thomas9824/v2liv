import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { getInitials, getMonthToDateChange } = loadModule('compare');
const day = (month, date, totalPay) => ({ startDate: new Date(2026, month, date), totalPay });

test('a month under way is compared with the same days of the previous one', () => {
  const days = [day(10, 3, 100), day(10, 28, 900), day(11, 2, 150)];
  assert.equal(getMonthToDateChange(days, new Date(2026, 11, 16)), 50);
});

test('January looks back at December', () => {
  assert.equal(getMonthToDateChange([day(-1, 5, 200), day(0, 4, 100)], new Date(2026, 0, 10)), -50);
});

test('nothing to compare with gives no figure', () => {
  assert.equal(getMonthToDateChange([day(11, 2, 150)], new Date(2026, 11, 16)), null);
});

test('initials skip the small words', () => {
  assert.equal(getInitials('Le Petit Bao'), 'PB');
  assert.equal(getInitials('Wok & Co'), 'WC');
  assert.equal(getInitials('Sushi'), 'SU');
  assert.equal(getInitials(''), '');
});
