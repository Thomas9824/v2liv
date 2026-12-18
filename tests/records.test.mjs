import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { buildJoinedRuns } = loadModule('analytics');
const { buildWorkedDays } = loadModule('insights');
const { buildServiceStats, splitHour, buildLevers, buildTypeYields, buildRestaurantYields, getProgress } = loadModule('services');
const { findRecord, buildStreaks, buildRecords, findLatestRecord, getChases } = loadModule('records');

let nextId = 1;
const order = (Date, time, gain = 3, extra = {}) => ({
  id: nextId++,
  Date,
  'Code Course': `T-${nextId}`,
  Restaurant: 'Test',
  Type: 'Simple',
  'Gain réel (€)': gain,
  'Distance réelle (km)': 1 + nextId / 1000,
  'Gain affiché (€)': gain,
  'Heure livraison': time,
  ...extra,
});
const shift = (Date, Heure) => ({ id: nextId++, Date, Heure, TYPE: 'Semaine' });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const entry = (day, value) => ({ value, date: new Date(2026, 0, day), label: '', periodKey: '' });
const service = (index, payPerHour, orders, extra = {}) => ({
  date: new Date(2026, 8, 1 + index),
  kind: 'soir',
  rate: 'weekday',
  hours: 2,
  runs: Array.from({ length: orders }, () => ({ run: { orderCount: 1 }, end: null, minutes: null })),
  orders,
  distance: orders,
  deliveryPay: 0,
  bonuses: 0,
  tips: 0,
  pay: payPerHour * 2,
  payPerHour,
  ...extra,
});

test('a record keeps the one it replaced, and a tie beats nothing', () => {
  const record = findRecord([entry(4, 12), entry(1, 10), entry(2, 12), entry(3, 8)]);
  assert.equal(record.date.getDate(), 2);
  assert.equal(record.previous.value, 10);
  assert.equal(record.beaten, 1);
  close(record.average, 10);
  assert.equal(findRecord([]), null);
});

test('streaks follow the calendar through a month end and the clock change', () => {
  const dates = [new Date(2026, 2, 28), new Date(2026, 2, 29), new Date(2026, 2, 30), new Date(2026, 2, 31), new Date(2026, 3, 1), new Date(2026, 3, 3)];
  assert.deepEqual(buildStreaks(dates).map(({ length }) => length), [5, 1]);
});

test('a Friday is split: lunch at the weekday rate, evening at the weekend rate', () => {
  const runs = buildJoinedRuns([
    order('04/12/2026', '12:20'), order('04/12/2026', '13:00'),
    order('04/12/2026', '19:20', 5, { 'Pourboire (€)': 2 }), order('04/12/2026', '21:00'),
  ]);
  const services = buildServiceStats(runs, buildWorkedDays(runs, [shift('04/12/2026', 4.5)]));
  assert.deepEqual(services.map(({ kind, rate, orders }) => [kind, rate, orders]), [['midi', 'weekday', 2], ['soir', 'weekend', 2]]);
  // Tips are left out of the pay of a service.
  close(services[1].deliveryPay, 6);
  close(services[1].tips, 2);
  assert.deepEqual(services[0].runs.map(({ minutes }) => minutes), [null, 40]);
  // 100 minutes without a delivery are not one run.
  assert.deepEqual(services[1].runs.map(({ minutes }) => minutes), [null, null]);
  const parts = splitHour(services);
  const hours = services.reduce((sum, { hours }) => sum + hours, 0);
  close(parts.reduce((sum, { perHour }) => sum + perHour, 0), 7.5 + 14 / hours);
});

test('a lever is clear only when the gap is larger than the noise', () => {
  const strong = Array.from({ length: 20 }, (_, i) => service(i, (i < 10 ? 12 : 16) + (i % 3) * 0.2, i < 10 ? 4 : 8));
  const pace = buildLevers(strong).find(({ id }) => id === 'pace');
  assert.equal(pace.clear, true);
  assert.ok(pace.gain > 3.5);
  const noise = Array.from({ length: 20 }, (_, i) => service(i, 10 + ((i * 7) % 10), i < 10 ? 4 : 8));
  assert.equal(buildLevers(noise).find(({ id }) => id === 'pace').clear, false);
  assert.deepEqual(buildLevers(strong.slice(0, 10)), []);
});

test('run yields need ten timed runs, and ignore runs from two restaurants', () => {
  const timed = (count, restaurants) =>
    Array.from({ length: count }, () => ({ run: { type: 'Simple', orderCount: 1, gainReal: 5, tip: 1, restaurants }, end: 0, minutes: 20 }));
  const [simple] = buildTypeYields([service(0, 10, 1, { runs: timed(10, ['A']) })]);
  close(simple.payPerHour, 12);
  assert.equal(buildTypeYields([service(0, 10, 1, { runs: timed(9, ['A']) })]).length, 0);
  assert.equal(buildRestaurantYields([service(0, 10, 1, { runs: timed(12, ['A', 'B']) })]).length, 0);
});

test('a restaurant is judged at its own rate, and only clear gaps count', () => {
  const runs = (name, gain, count) =>
    Array.from({ length: count }, (_, i) => ({ run: { type: 'Simple', orderCount: 1, gainReal: gain + (i % 3) * 0.1, tip: 0, restaurants: [name] }, end: 0, minutes: 20 }));
  const services = [
    service(0, 10, 1, { runs: [...runs('Bon', 8, 10), ...runs('Autre', 4, 40)] }),
    service(1, 10, 1, { rate: 'weekend', runs: [...runs('Bon', 16, 10), ...runs('Autre', 8, 40)] }),
    // Same pay as anyone at the weekend: working there more on weekends is no merit.
    service(2, 10, 1, { rate: 'weekend', runs: runs('Week-end', 9.6, 12) }),
  ];
  const byName = new Map(buildRestaurantYields(services).map((item) => [item.name, item]));
  assert.equal(byName.get('Bon').clear, true);
  assert.ok(byName.get('Bon').advantage > 50);
  assert.ok(Math.abs(byName.get('Week-end').advantage) < 5);
});

test('more weekends alone are not progress', () => {
  const now = new Date(2026, 11, 17);
  const at = (daysAgo, rate) =>
    service(0, rate === 'weekend' ? 18 : 14, 4, { date: new Date(2026, 11, 17 - daysAgo), rate });
  const services = [
    ...[60, 65, 70, 75, 80, 85].map((day) => at(day, 'weekday')), ...[61, 68, 75].map((day) => at(day, 'weekend')),
    ...[5, 10, 15].map((day) => at(day, 'weekday')), ...[6, 13, 20, 27, 34, 41].map((day) => at(day, 'weekend')),
  ];
  const progress = getProgress(services, now);
  close(progress.change, 0);
  assert.ok(progress.rawChange > 5);
  assert.equal(progress.clear, false);
  assert.equal(getProgress(services.slice(0, 9), now), null);
});

test('records come from real runs, and the week under way is measured against the best', () => {
  const dates = ['02/11/2026', '09/11/2026', '16/11/2026', '23/11/2026', '30/11/2026', '07/12/2026'];
  const orders = dates.flatMap((date, i) => Array.from({ length: i + 1 }, (_, j) => order(date, `19:${10 + j * 7}`, 4)));
  orders.push(order('02/11/2026', null, 500, { Type: 'Régularisation' }));
  const shifts = dates.map((date) => shift(date, 2.5));
  const runs = buildJoinedRuns(orders);
  const records = buildRecords(runs, shifts, buildServiceStats(runs, buildWorkedDays(runs, shifts)));
  const byId = new Map(records.map((record) => [record.id, record]));
  assert.equal(byId.get('run-pay').value, 4);
  assert.equal(byId.get('hour-orders').value, 6);
  assert.equal(byId.get('day-orders').value, 6);
  assert.equal(byId.get('month-pay'), undefined);
  assert.equal(findLatestRecord(records).date.getDate(), 7);
  const [week] = getChases(records, runs, shifts, new Date(2026, 11, 9));
  close(week.current, 2.5 * 7.5 + 24);
});
