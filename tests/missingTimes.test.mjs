import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { findMissingTimes } = loadModule('missingTimes');
const { assembleScreenshots } = loadModule('screenshotAssembly');

const row = (id, Date, code, gain, time = null) => ({
  id,
  Date,
  'Code Course': code,
  'Gain affiché (€)': gain,
  'Distance affichée (km)': 2,
  'Heure livraison': time,
});
const cut = (code, completedAt, gain = 5, date = '') => ({ code, completedAt, gain, date, distanceKm: 2 });

test('a card cut under its time still gives that time', () => {
  const order = { code: 'TST-001', completedAt: '19:30', restaurant: '', restaurantAddress: '', deliveryAddress: '' };
  const { courses, partialOrders } = assembleScreenshots(
    [
      {
        name: 'a',
        items: [
          { kind: 'day', date: '04/12/2026' },
          {
            kind: 'card',
            card: {
              orders: [order],
              cutCode: null,
              distanceKm: 2,
              gain: 5,
              pay: { tip: 0, bonus: 0, bonusPerKm: 0 },
              hasHeader: true,
              hasFooter: false,
            },
          },
        ],
      },
    ],
    ''
  );
  assert.deepEqual(courses, []);
  assert.deepEqual(findMissingTimes(partialOrders, [row(7, '04/12/2026', '#TST-001', 5)]).times, [
    { id: 7, code: '#TST-001', date: '04/12/2026', time: '19:30' },
  ]);
});

test('a reused code is told apart by its amounts', () => {
  const rows = [row(1, '12/04/2026', 'TST-001', 5), row(2, '28/11/2026', 'TST-001', 9)];
  assert.deepEqual(findMissingTimes([cut('TST-001', '19:02', 9)], rows).times.map(({ id }) => id), [2]);
});

test('nothing is guessed when two runs match, or none', () => {
  const twins = [row(1, '12/04/2026', 'TST-001', 5), row(2, '28/11/2026', 'TST-001', 5)];
  assert.deepEqual(findMissingTimes([cut('TST-001', '19:02')], twins).times, []);
  assert.deepEqual(findMissingTimes([cut('TST-001', '19:02', null)], [twins[0]]).times, []);
  assert.deepEqual(findMissingTimes([cut('TST-001', '19:02', 5, '01/01/2026')], twins).times, []);
});

test('a stored time is never replaced, and the earliest capture wins', () => {
  const stored = findMissingTimes([cut('TST-001', '19:02')], [row(1, '12/04/2026', 'TST-001', 5, '18:50')]);
  assert.deepEqual(stored.times, []);
  assert.equal(stored.knownCodes.size, 1);
  const twice = findMissingTimes([cut('TST-001', '19:07'), cut('TST-001', '19:02')], [row(1, '12/04/2026', 'TST-001', 5)]);
  assert.deepEqual(twice.times.map(({ time }) => time), ['19:02']);
});
