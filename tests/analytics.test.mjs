import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { aggregateRestaurants, buildJoinedRuns, buildPeriodSummaries } = loadModule('analytics');
const row = (id, Type, gain, distance, extra = {}) => ({
  id,
  Date: '13/08/2026',
  'Code Course': `T-${id}`,
  Restaurant: 'Resto',
  Type,
  'Gain réel (€)': gain,
  'Distance réelle (km)': distance,
  'Gain affiché (€)': null,
  'Adresse livraison': null,
  'Distance calculée (km)': null,
  ...extra,
});

test('two identical simple orders stay two runs', () => {
  const runs = buildJoinedRuns([row(1, 'Simple', 2.04, 0.74), row(2, 'Simple', 2.04, 0.74)]);
  assert.deepEqual(runs.map((run) => run.type), ['Simple', 'Simple']);
});

test('a double is joined even when its orders do not follow each other', () => {
  const runs = buildJoinedRuns([
    row(1, 'Double', 2.57, 1.125),
    row(2, 'Simple', 5.52, 3.23),
    row(9, 'Double', 2.57, 1.125),
  ]);
  assert.deepEqual(runs.map((run) => run.orders.map(({ id }) => id)), [[2], [1, 9]]);
});

test('two identical doubles stay two runs', () => {
  const runs = buildJoinedRuns([1, 2, 3, 4].map((id) => row(id, 'Double', 2, 1)));
  assert.deepEqual(runs.map((run) => run.orderCount), [2, 2]);
});

test('tips and bonuses add up without changing the gains', () => {
  const pay = { 'Pourboire (€)': 2.39, 'Prime (€)': 0.92 };
  const orders = [row(1, 'Double', 5.23, 1.315, pay), row(2, 'Double', 5.23, 1.315, pay), row(3, 'Simple', 3, 1)];
  const runs = buildJoinedRuns(orders);
  const [day] = buildPeriodSummaries(runs, [], 'day');
  assert.deepEqual([day.tips, day.bonuses, day.deliveryPay], [4.78, 1.84, 13.46]);
  assert.equal(aggregateRestaurants(orders)[0].tips, 4.78);
});

test('an invoice adjustment changes the pay, not the number of runs', () => {
  const orders = [row(1, 'Simple', 5, 2), row(2, 'Régularisation', -1.5, 0, { Restaurant: 'Frères Toque' })];
  const runs = buildJoinedRuns(orders);
  const [day] = buildPeriodSummaries(runs, [], 'day');
  assert.deepEqual([day.deliveryPay, day.runsCount, day.ordersCount], [3.5, 1, 1]);
  assert.equal(aggregateRestaurants(orders).length, 1);
});
