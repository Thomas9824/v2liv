import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { findShiftOn, getPlanningDuration, getPlanningDurationParts, isDuplicateShiftError, withDayType } =
  loadModule('planningDuration');

test('converts selected hours and five-minute increments to decimal hours', () => {
  assert.deepEqual(getPlanningDuration('2', '5'), {
    minutes: 125,
    decimalHours: 125 / 60,
  });
  assert.deepEqual(getPlanningDuration('5', '30'), {
    minutes: 330,
    decimalHours: 5.5,
  });
});

test('rejects zero, invalid minute increments, and durations over 12 hours', () => {
  assert.equal(getPlanningDuration('0', '0'), null);
  assert.equal(getPlanningDuration('2', '7'), null);
  assert.equal(getPlanningDuration('12', '5'), null);
  assert.equal(getPlanningDuration('13', '0'), null);
  assert.deepEqual(getPlanningDuration('12', '0'), {
    minutes: 720,
    decimalHours: 12,
  });
});

test('converts stored decimal hours back to selectable five-minute parts', () => {
  assert.deepEqual(getPlanningDurationParts(5.5), {
    hours: '5',
    minutes: '30',
  });
  assert.deepEqual(getPlanningDurationParts(7.9166666667), {
    hours: '7',
    minutes: '55',
  });
});

test('a day holds one shift, whatever its type or length', () => {
  const planning = [
    { id: 1, Date: '15/12/2026', Heure: 3, TYPE: 'Semaine' },
    { id: 2, Date: '16/12/2026', Heure: 2, TYPE: 'Semaine' },
  ];
  assert.equal(findShiftOn(planning, '15/12/2026').id, 1);
  assert.equal(findShiftOn(planning, '17/12/2026'), null);
  // A shift being edited does not clash with itself.
  assert.equal(findShiftOn(planning, '15/12/2026', 1), null);
  assert.equal(findShiftOn(planning, '16/12/2026', 1).id, 2);
});

test('the refusal of the database is recognised', () => {
  assert.ok(isDuplicateShiftError({ code: '23505', message: '' }));
  assert.ok(!isDuplicateShiftError({ code: '42501' }));
  assert.ok(!isDuplicateShiftError(null));
});

test('the date corrects the type of older shifts', () => {
  const type = (Date, TYPE) => withDayType({ id: 1, Date, Heure: 2, TYPE }).TYPE;
  assert.equal(type('18/12/2026', 'Semaine'), 'Week-End');
  assert.equal(type('11/11/2026', 'Semaine'), 'Week-End');
  assert.equal(type('16/12/2026', 'Week-End'), 'Semaine');
  assert.equal(type('illisible', 'Semaine'), 'Semaine');
});
