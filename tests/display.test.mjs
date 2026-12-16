import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { formatDayName, formatLongDay, splitAddress } = loadModule('display');
const now = new Date(2026, 11, 16, 23, 30);

test('days close to today are named after it', () => {
  assert.equal(formatDayName(new Date(2026, 11, 16), now), 'Aujourd’hui');
  assert.equal(formatDayName(new Date(2026, 11, 15), now), 'Hier');
  assert.equal(formatDayName(new Date(2026, 11, 17), now), 'Demain');
  assert.equal(formatDayName(new Date(2026, 11, 12), now), 'Samedi');
});

test('the year is written only when it is another one', () => {
  assert.equal(formatLongDay(new Date(2026, 11, 15), now), 'Mardi 15 décembre');
  assert.equal(formatLongDay(new Date(2025, 11, 15), now), 'Lundi 15 décembre 2025');
});

test('an address splits into street and town', () => {
  assert.deepEqual(splitAddress('8 Rue Test, 49100 Angers'), { street: '8 Rue Test', town: '49100 Angers' });
  assert.deepEqual(splitAddress('Place Test'), { street: 'Place Test', town: '' });
  assert.deepEqual(splitAddress(null), { street: '', town: '' });
});
