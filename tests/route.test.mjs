import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { buildHash, parsePeriod, serializePeriod, splitHash, withParam, joinAddresses, splitAddresses } = loadModule('route');
const { dayPeriod, monthPeriod, weekPeriod, yearPeriod } = loadModule('search');

test('an address keeps its filters, accents and spaces included', () => {
  const hash = buildHash('courses', { q: 'La Crêpe & Co', periode: '2026-12', filtre: '' });
  const { path, params } = splitHash(hash);
  assert.deepEqual(path, ['courses']);
  assert.equal(params.get('q'), 'La Crêpe & Co');
  assert.equal(params.get('periode'), '2026-12');
  assert.equal(params.has('filtre'), false);
});

test('an address without filter stays the one of the previous versions', () => {
  assert.equal(buildHash('analytics/creneaux'), '#/analytics/creneaux');
  assert.deepEqual(splitHash('#/analytics/creneaux').path, ['analytics', 'creneaux']);
  assert.deepEqual(splitHash('').path, []);
});

test('changing one filter keeps the others', () => {
  assert.equal(withParam('#/courses?q=bao&periode=2026', 'q', ''), '#/courses?periode=2026');
  assert.equal(withParam('#/courses?periode=2026', 'q', 'bao'), '#/courses?periode=2026&q=bao');
});

test('a period survives the address', () => {
  const periods = [
    dayPeriod(new Date(2026, 11, 13)),
    weekPeriod(new Date(2026, 11, 13)),
    // Week 53 of 2026 ends in January 2027.
    weekPeriod(new Date(2027, 0, 2)),
    monthPeriod(2026, 1),
    yearPeriod(2026),
    { kind: 'range', from: new Date(2026, 5, 1), to: new Date(2026, 5, 9), label: '', query: '' },
  ];
  for (const period of periods) {
    const read = parsePeriod(serializePeriod(period));
    assert.equal(read.kind, period.kind);
    assert.equal(read.from.getTime(), period.from.getTime());
    assert.equal(read.to.getTime(), period.to.getTime());
  }
});

test('an address typed by hand never breaks the page', () => {
  for (const text of [null, '', 'hier', '2026-13', '2026-02-30', '2025-W53', '2026-06-09..2026-06-01']) {
    assert.equal(parsePeriod(text), null);
  }
});

test('a place keeps every spelling of its address', () => {
  const spellings = ['2 Rue Test, 49100 Angers', '2 r. Test & cour, Angers'];
  const { params } = splitHash(buildHash('courses', { lieu: joinAddresses(spellings) }));
  assert.deepEqual(splitAddresses(params.get('lieu')), spellings);
  assert.deepEqual(splitAddresses(''), []);
});
