import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { findPayIssue, getDayType, getHolidayName, getRunBonus, hasPayDetail, isPlausibleTip, parsePayDetails } = loadModule('pay');
const none = { tip: 0, bonus: 0, bonusPerKm: 0 };
const bonus = (gain, distanceKm, type, date, pay = {}, time = null) =>
  getRunBonus({ gain, distanceKm, type, date, time, pay: { ...none, ...pay } });

test('reads every detail written under a gain', () => {
  assert.deepEqual(parsePayDetails(['+3.82 €']), none);
  assert.deepEqual(parsePayDetails(['+8.18 €', '(dont 4.78 € de pourboire)']), { ...none, tip: 4.78 });
  assert.deepEqual(
    parsePayDetails(['+10.46 €', "(dont 0.70 € d'évènement)", '(dont 4.78 € de pourboire)']),
    { tip: 4.78, bonus: 0, bonusPerKm: 0.7 }
  );
  assert.deepEqual(parsePayDetails(['+9.39 € (dont bonus 3.50 €)']), { ...none, bonus: 3.5 });
  assert.deepEqual(parsePayDetails(["[dant 0.70 € d'évènement)"]), { ...none, bonusPerKm: 0.7 });
});

test('an event adds its rate for each kilometre', () => {
  assert.equal(bonus(5.23, 3.02, 'Simple', '23/06/2026', { bonusPerKm: 0.7 }), 2.11);
  assert.equal(bonus(12.23, 4.16, 'Double', '17/05/2026', { bonusPerKm: 0.7, bonus: 1.5 }), 4.41);
});

test('the usual rates are not a bonus', () => {
  assert.equal(bonus(1.75, 1.07, 'Simple', '09/07/2026'), 0);
  assert.equal(bonus(5.8, 2.71, 'Double', '05/12/2026'), 0);
  // Friday lunch is paid the weekday rate.
  assert.equal(bonus(2.15, 1.64, 'Simple', '15/05/2026'), 0);
  assert.equal(bonus(8.18, 3.42, 'Simple', '09/07/2026', { tip: 4.78 }), 0);
});

test('a doubled rate on a weekday is a bonus even when the card does not say so', () => {
  assert.equal(bonus(3.38, 1.7, 'Simple', '07/04/2026'), 1.19);
});

test('public holidays are paid like weekends', () => {
  for (const date of ['06/04/2026', '14/05/2026', '25/05/2026', '14/07/2026', '11/11/2026', '29/03/2027']) {
    assert.equal(bonus(3.38, 1.7, 'Simple', date), 0, date);
  }
});

test('a tip is a whole amount minus a 0.22 fee', () => {
  for (const tip of [0, 0.78, 1.78, 4.78, 9.78]) assert.ok(isPlausibleTip(tip, 1), String(tip));
  for (const tip of [1.73, 1.7, 4.79, 2, 0.22, 17.8]) assert.ok(!isPlausibleTip(tip, 1), String(tip));
});

test('each tip of a grouped run has its own fee', () => {
  assert.ok(isPlausibleTip(2.56, 2));
  assert.ok(isPlausibleTip(3.56, 3));
  assert.ok(!isPlausibleTip(2.56, 1));
  // Two tips are at least 2 € before fees.
  assert.ok(!isPlausibleTip(0.56, 2));
});

test('amounts that do not add up are reported', () => {
  const run = (gain, distanceKm, orderCount, pay = {}) =>
    findPayIssue({ gain, distanceKm, orderCount, pay: { ...none, ...pay } });
  assert.equal(run(8.18, 3.42, 1, { tip: 4.78 }), null);
  assert.equal(run(14.63, 5.17, 2, { tip: 1.78, bonusPerKm: 0.7 }), null);
  assert.equal(run(12.23, 4.16, 2, { bonusPerKm: 0.7, bonus: 1.5 }), null);
  assert.equal(run(8.18, 3.42, 1, { tip: 4.73 }), 'tip');
  assert.equal(run(8.18, 3.42, 1, { tip: 1.78 }), 'total');
  assert.equal(run(6.18, 3.42, 1, { tip: 4.78 }), 'total');
});

test('an unread detail line is not mistaken for an absent one', () => {
  assert.ok(hasPayDetail('(dont 1.78 € de pourboire)'));
  assert.ok(!hasPayDetail('(dont |.7B € de pourboire)'));
});

test('Friday to Sunday and public holidays are the weekend', () => {
  const type = (day, month, year = 2026) => getDayType(new Date(year, month - 1, day));
  assert.deepEqual([14, 15, 16, 17].map((day) => type(day, 12)), Array(4).fill('Semaine'));
  assert.deepEqual([18, 19, 20].map((day) => type(day, 12)), Array(3).fill('Week-End'));
  assert.equal(type(11, 11), 'Week-End');
  assert.equal(type(14, 5), 'Week-End');
  assert.equal(type(24, 12), 'Semaine');
});

test('the eleven public holidays are named', () => {
  const names = [];
  for (let date = new Date(2027, 0, 1); date.getFullYear() === 2027; date = new Date(2027, date.getMonth(), date.getDate() + 1)) {
    const name = getHolidayName(date);
    if (name) names.push(`${date.getDate()}/${date.getMonth() + 1} ${name}`);
  }
  assert.deepEqual(names, [
    '1/1 Jour de l’an', '29/3 Lundi de Pâques', '1/5 Fête du Travail', '6/5 Ascension', '8/5 Victoire de 1945',
    '17/5 Lundi de Pentecôte', '14/7 Fête nationale', '15/8 Assomption', '1/11 Toussaint', '11/11 Armistice', '25/12 Noël',
  ]);
});

test('on Fridays the weekend rate starts at 18:00', () => {
  // 3.38 € for 1.7 km is the doubled rate: usual in the evening, a bonus at lunch.
  const friday = (time, date = '11/12/2026') => bonus(3.38, 1.7, 'Simple', date, {}, time);
  assert.equal(friday('12:40'), 1.19);
  assert.equal(friday('17:59'), 1.19);
  assert.equal(friday('18:00'), 0);
  assert.equal(friday('21:10'), 0);
  assert.equal(friday(null), 0);
  // Christmas Day 2026 is a Friday.
  assert.equal(friday('12:40', '25/12/2026'), 0);
});
