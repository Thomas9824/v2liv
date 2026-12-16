import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { assembleScreenshots } = loadModule('screenshotAssembly');

const order = (code, completedAt, deliveryAddress = '1 Rue A') => ({
  code,
  completedAt,
  deliveryAddress,
  restaurant: 'Resto',
  restaurantAddress: '2 Rue B',
});
const card = (orders, options = {}) => ({
  kind: 'card',
  card: {
    orders,
    cutCode: null,
    distanceKm: 2,
    gain: 5,
    pay: { tip: 0, bonus: 0, bonusPerKm: 0 },
    hasHeader: true,
    hasFooter: true,
    ...options,
  },
});
const day = (date) => ({ kind: 'day', date });
const find = (result, code) =>
  result.courses.find(({ course }) => course.code === code)?.course;

test('each card takes the day separator above it', () => {
  const result = assembleScreenshots(
    [
      {
        name: 'a',
        items: [
          card([order('AAA-001', '12:00')]),
          day('04/12/2026'),
          card([order('BBB-002', '21:00')]),
        ],
      },
    ],
    '05/12/2026'
  );
  assert.equal(find(result, 'AAA-001').date, '05/12/2026');
  assert.equal(find(result, 'BBB-002').date, '04/12/2026');
});

test('a shared order carries the day to the next screenshot', () => {
  const shared = order('BBB-002', '20:00');
  const result = assembleScreenshots(
    [
      { name: 'a', items: [day('04/12/2026'), card([shared])] },
      { name: 'b', items: [card([shared]), card([order('CCC-003', '19:00')])] },
    ],
    ''
  );
  assert.equal(result.courses.length, 2);
  assert.equal(find(result, 'CCC-003').date, '04/12/2026');
});

test('both halves of a cut card are joined with the right type', () => {
  const result = assembleScreenshots(
    [
      {
        name: 'a',
        items: [card([order('AAA-001', '21:00')], { cutCode: 'N10-002', hasFooter: false })],
      },
      {
        name: 'b',
        items: [
          card([order('NIO-002', '20:50')], { hasHeader: false, distanceKm: null, gain: null }),
        ],
      },
    ],
    '05/12/2026'
  );
  assert.equal(result.courses.length, 2);
  for (const { course } of result.courses) {
    assert.deepEqual([course.type, course.distanceKm, course.gain], ['Double', 2, 5]);
  }
  assert.deepEqual(result.incompleteCodes, []);
});

test('an order that is never complete is reported instead of dropped', () => {
  const result = assembleScreenshots(
    [{ name: 'a', items: [card([], { cutCode: 'AAA-001', hasFooter: false })] }],
    ''
  );
  assert.deepEqual(result.courses, []);
  assert.deepEqual(result.incompleteCodes, ['AAA-001']);
});

test('the most complete state of a run wins', () => {
  const pending = card([order('AAA-001', '20:35', 'Dropoff inconnu')], { distanceKm: 0, gain: 1 });
  const final = card([order('AAA-001', '20:35')], { distanceKm: 3.17, gain: 6.43 });
  for (const items of [[pending, final], [final, pending]]) {
    const result = assembleScreenshots([{ name: 'a', items }], '05/12/2026');
    assert.equal(result.courses.length, 1);
    assert.equal(find(result, 'AAA-001').gain, 6.43);
  }
});

test('the earliest time is kept when the courier app changed it', () => {
  const read = (...times) =>
    assembleScreenshots(
      times.map((time, index) => ({
        name: String(index),
        items: [day('02/06/2026'), card([order('AAA-001', time)])],
      })),
      ''
    ).courses.map(({ course }) => course.completedAt);
  assert.deepEqual(read('12:23', '12:33'), ['12:23']);
  assert.deepEqual(read('13:02', '12:52'), ['12:52']);
});
