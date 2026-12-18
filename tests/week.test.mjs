import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { buildWeek, estimateShift, formatDuration, getShiftRates, getWeekBounds } = loadModule('week');

const run = (date, gainReal, orderCount = 1) => {
  const [day, month, year] = date.split('/').map(Number);
  return { date, parsedDate: new Date(year, month - 1, day), gainReal, orderCount };
};
const shift = (Date, Heure, TYPE = 'Semaine') => ({ id: 1, Date, Heure, TYPE });
// Wednesday of week 24 of 2026 (8 to 14 June).
const NOW = new Date(2026, 5, 10, 15);
const RATES = { weekday: 15, weekend: 20, friday: 18 };

test('the week adds what is earned and what is still planned', () => {
  const week = buildWeek(
    [run('08/06/2026', 20, 2), run('08/06/2026', 10)],
    [shift('08/06/2026', 2), shift('10/06/2026', 3), shift('13/06/2026', 4, 'Week-End')],
    RATES,
    NOW,
    NOW
  );
  assert.equal(week.weekNumber, 24);
  assert.equal(week.earned, 45);
  assert.equal(week.forecast, 45 + 3 * 15 + 4 * 20);
  assert.equal(week.hoursDone, 2);
  assert.equal(week.hoursPlanned, 7);
  assert.equal(week.orders, 3);
  assert.deepEqual(
    week.days.map(({ status }) => status),
    ['done', 'off', 'planned', 'off', 'off', 'planned', 'off']
  );
  assert.deepEqual(week.days.map(({ isToday }) => isToday).indexOf(true), 2);
});

test('a worked day without import is reported, and does not count', () => {
  const week = buildWeek([], [shift('09/06/2026', 3)], RATES, NOW, NOW);
  assert.equal(week.days[1].status, 'missing');
  assert.equal(week.missingDays, 1);
  assert.equal(week.earned, 0);
  assert.equal(week.forecast, 0);
});

test('several shifts on one day add up', () => {
  const week = buildWeek(
    [run('08/06/2026', 10)],
    [shift('08/06/2026', 2), shift('08/06/2026', 1)],
    RATES,
    NOW,
    NOW
  );
  assert.equal(week.days[0].hours, 3);
  assert.equal(week.days[0].earned, 10 + 3 * 7.5);
});

test('hourly rates only use imported days', () => {
  const rates = getShiftRates(
    [run('08/06/2026', 15)],
    [shift('08/06/2026', 2), shift('09/06/2026', 5)]
  );
  assert.equal(rates.weekday, (15 + 15) / 2);
  assert.equal(rates.weekend, 7.5);
});

test('weeks can be browsed from the first delivery to the last planned shift', () => {
  const { first, last } = getWeekBounds([run('20/05/2026', 5)], [shift('24/06/2026', 2)], NOW);
  assert.equal(first.getTime(), new Date(2026, 4, 18).getTime());
  assert.equal(last.getTime(), new Date(2026, 5, 22).getTime());
  const empty = getWeekBounds([], [], NOW);
  assert.equal(empty.first.getTime(), empty.last.getTime());
});

test('hours read as on a clock', () => {
  assert.equal(formatDuration(6.4167), '6 h 25');
  assert.equal(formatDuration(3), '3 h');
  assert.equal(formatDuration(2.0833), '2 h 05');
  assert.equal(formatDuration(1.9999), '2 h');
});

test('a planned Friday is estimated from past Fridays, unless it is a public holiday', () => {
  assert.equal(estimateShift(shift('18/12/2026', 2), RATES), 36);
  assert.equal(estimateShift(shift('25/12/2026', 2), RATES), 40);
  assert.equal(estimateShift(shift('17/12/2026', 2), RATES), 30);
  assert.equal(estimateShift(shift('19/12/2026', 2), RATES), 40);
});
