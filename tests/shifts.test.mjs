import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { SHIFT_TEMPLATES, getDayGroup, matchShifts } = loadModule('shifts');

const at = (...times) =>
  times.map((time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
const keys = (match) => match && match.shifts.map(({ key }) => key);

test('every shift runs between 11:00 and 23:00', () => {
  for (const templates of Object.values(SHIFT_TEMPLATES)) {
    for (const { start, end } of templates) {
      assert.ok(start >= 11 * 60 && end <= 23 * 60 && start < end);
    }
  }
});

test('the planned hours and the deliveries tell the shift', () => {
  assert.deepEqual(keys(matchShifts('semaine', 3.25, at('19:10', '20:30', '22:06'))), ['19:00-22:15']);
  assert.deepEqual(keys(matchShifts('semaine', 3, at('20:17', '21:30', '22:51'))), ['20:00-23:00']);
  assert.deepEqual(keys(matchShifts('semaine', 3, at('18:22', '19:54', '20:50'))), ['18:00-21:00']);
  assert.deepEqual(keys(matchShifts('samedi', 3.5, at('19:41', '21:00', '22:51'))), ['19:30-23:00']);
});

test('an afternoon without any order is found through the planned hours', () => {
  assert.deepEqual(keys(matchShifts('semaine', 8.75, at('12:15', '13:25', '14:20', '19:15', '20:30', '22:05'))), [
    '12:00-14:30',
    '15:00-18:00',
    '19:00-22:15',
  ]);
});

test('between equal answers the shortest wins, then the usual one', () => {
  const tie = matchShifts('semaine', 2.25, at('12:20', '13:20', '14:05'));
  assert.equal(tie.certain, false);
  assert.deepEqual(keys(tie), ['12:00-14:00']);
  const usual = new Map([['11:30-13:30', 9]]);
  assert.deepEqual(keys(matchShifts('semaine', 2, at('12:16', '12:50', '13:30'), usual)), ['11:30-13:30']);
});

test('hours that match no shift give no answer', () => {
  assert.equal(matchShifts('semaine', 9, at('12:20', '13:20')), null);
  assert.equal(matchShifts('semaine', 3, []), null);
});

test('public holidays follow the Sunday planning', () => {
  assert.equal(getDayGroup(new Date(2026, 10, 11), true), 'dimanche');
  assert.equal(getDayGroup(new Date(2026, 10, 11), false), 'semaine');
  assert.equal(getDayGroup(new Date(2026, 11, 18), true), 'vendredi');
});
