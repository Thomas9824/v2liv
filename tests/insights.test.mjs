import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { buildJoinedRuns, buildPeriodSummaries } = loadModule('analytics');
const {
  buildRateMoments,
  buildRateParts,
  buildServiceGrid,
  buildServices,
  buildShiftMoments,
  buildTimeSlots,
  buildWeekdayMoments,
  buildWorkedDays,
  findBestHour,
  findExtremes,
  mergeMoments,
  parseTime,
  selectPeriods,
} = loadModule('insights');

let nextId = 1;
const order = (Date, time, gain = 3, tip = 0) => ({
  id: nextId++,
  Date,
  'Code Course': `T-${nextId}`,
  Restaurant: 'Test',
  Type: 'Simple',
  'Gain réel (€)': gain + tip,
  'Distance réelle (km)': 1 + nextId / 1000,
  'Gain affiché (€)': gain + tip,
  'Distance affichée (km)': 1,
  'Pourboire (€)': tip,
  'Heure livraison': time,
});
const shift = (Date, Heure, TYPE = 'Semaine') => ({ id: nextId++, Date, Heure, TYPE });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('reads a time and rejects the rest', () => {
  assert.equal(parseTime('20:05'), 1205);
  for (const value of [null, undefined, '', 'soir', '25:00']) assert.equal(parseTime(value), null);
});

test('slots share out exactly the planned hours, lunch and dinner apart', () => {
  const runs = buildJoinedRuns([
    order('07/12/2026', '12:20'),
    order('07/12/2026', '13:00'),
    order('07/12/2026', '19:20'),
    order('07/12/2026', '21:00'),
  ]);
  const [day] = buildWorkedDays(runs, [shift('07/12/2026', 4.5)]);
  assert.deepEqual(day.services.map(({ shift, orders }) => [shift.key, orders.length]), [
    ['11:30-13:30', 2],
    ['19:00-21:30', 2],
  ]);
  const services = buildServices([day, day, day, day]);
  assert.deepEqual(services.map((service) => service.key), ['midi', 'soir']);
  close(services[0].hours + services[1].hours, 18);
});

test('an order without its time only counts when the day has a single shift', () => {
  const lunch = [order('07/12/2026', '12:20'), order('07/12/2026', '13:10'), order('07/12/2026', null)];
  const [day] = buildWorkedDays(buildJoinedRuns(lunch), [shift('07/12/2026', 2)]);
  assert.equal(day.services[0].orders.length, 3);
  assert.equal(day.timed, false);
  const both = buildJoinedRuns([...lunch, order('07/12/2026', '19:20'), order('07/12/2026', '21:00')]);
  assert.equal(buildWorkedDays(both, [shift('07/12/2026', 4.5)]).length, 0);
});

test('shifts are compared within the same kind of day', () => {
  const evening = (date) => ['19:20', '20:10', '21:00', '22:10'].map((time) => order(date, time, 4, 2));
  const dates = ['07/12/2026', '08/12/2026', '14/12/2026', '11/12/2026'];
  const days = buildWorkedDays(
    buildJoinedRuns(dates.flatMap(evening)),
    dates.map((date) => shift(date, 3.25, date === '11/12/2026' ? 'Week-End' : 'Semaine'))
  );
  const [week, ...others] = buildShiftMoments(days, 'semaine');
  assert.deepEqual(others, []);
  assert.deepEqual([week.key, week.services, week.ordersPerService], ['19:00-22:15', 3, 4]);
  close(week.payPerService, 3.25 * 7.5 + 16);
  assert.deepEqual(week.rhythm.map(({ orders }) => orders), [1, 1, 1, 1]);
  assert.equal(buildShiftMoments(days, 'vendredi')[0].services, 1);
  assert.deepEqual(buildServiceGrid(days), []);
});

test('tips never count in the yield', () => {
  const runs = buildJoinedRuns([order('07/12/2026', '12:20', 5, 10)]);
  const days = buildPeriodSummaries(runs, [shift('07/12/2026', 2)], 'day');
  close(mergeMoments('all', 'Total', days).payPerHour, (2 * 7.5 + 5) / 2);
});

test('a slot needs enough work to be ranked', () => {
  const dates = ['07/12/2026', '30/11/2026', '23/11/2026', '16/11/2026'];
  const build = (list) =>
    buildTimeSlots(
      buildWorkedDays(
        buildJoinedRuns(
          list.flatMap((date) => ['20:20', '20:40', '21:00', '21:20', '22:59'].map((time) => order(date, time)))
        ),
        list.map((date) => shift(date, 3))
      )
    );
  assert.deepEqual(build(dates).map((slot) => slot.label), ['Lundi 20 h – 21 h', 'Lundi 21 h – 22 h', 'Lundi 22 h – 23 h']);
  assert.equal(build(dates.slice(0, 2)).length, 0);
});

test('the best hour counts the orders within 60 minutes', () => {
  const runs = buildJoinedRuns(
    ['19:00', '19:30', '19:59', '20:00', '20:20', '21:25'].map((time) => order('07/12/2026', time))
  );
  const best = findBestHour(buildWorkedDays(runs, [shift('07/12/2026', 2.5)]));
  assert.equal(best.orders, 4);
  assert.equal(best.from, 19 * 60 + 30);
});

test('periods in progress or too short are not ranked', () => {
  const runs = buildJoinedRuns(
    ['07/12/2026', '08/12/2026', '09/12/2026', '10/12/2026'].map((date) => order(date, '12:20'))
  );
  const days = buildPeriodSummaries(
    runs,
    [shift('07/12/2026', 3), shift('08/12/2026', 2), shift('09/12/2026', 1), shift('10/12/2026', 4)],
    'day'
  );
  const moments = selectPeriods(days, 'day', '2026-12-10');
  assert.deepEqual(moments.map((moment) => moment.key), ['2026-12-07', '2026-12-08']);
  const { best, worst } = findExtremes(moments, 'payPerHour');
  assert.equal(best.key, '2026-12-08');
  assert.equal(worst.key, '2026-12-07');
  assert.equal(findExtremes(moments.slice(0, 1), 'payPerHour'), null);
  assert.equal(buildWeekdayMoments(days).length, 0);
});

test('Friday lunch counts with the weekdays and Friday evening with the weekend', () => {
  const runs = buildJoinedRuns([
    order('11/12/2026', '12:20', 2),
    order('11/12/2026', '13:00', 3),
    order('11/12/2026', '19:20', 6, 1),
    order('11/12/2026', '21:00', 7),
  ]);
  const parts = buildRateParts(runs, [shift('11/12/2026', 4.5, 'Week-End')]);
  assert.deepEqual(parts.map(({ rate, orders, deliveryPay, tips }) => [rate, orders, deliveryPay, tips]), [
    ['weekday', 2, 5, 0],
    ['weekend', 2, 14, 1],
  ]);
  close(parts[0].hours, 2);
  close(parts[1].hours, 2.5);
  const [weekday, weekend] = buildRateMoments(parts);
  close(weekday.payPerHour, (2 * 7.5 + 5) / 2);
  close(weekend.payPerHour, (2.5 * 7.5 + 13) / 2.5);
});

test('a Friday with one service goes to its side, and a public holiday is all weekend', () => {
  const rates = (date, times, hours) =>
    buildRateParts(buildJoinedRuns(times.map((time) => order(date, time))), [shift(date, hours)]).map(({ rate }) => rate);
  assert.deepEqual(rates('11/12/2026', ['12:20', '13:00'], 2), ['weekday']);
  assert.deepEqual(rates('11/12/2026', ['19:20', '21:00'], 2.5), ['weekend']);
  assert.deepEqual(rates('25/12/2026', ['12:20', '19:20', '21:00'], 4.5), ['weekend']);
  assert.deepEqual(rates('10/12/2026', ['19:20', '21:00'], 2.5), ['weekday']);
});

test('a Friday that cannot be split is left out', () => {
  const runs = buildJoinedRuns([order('11/12/2026', '12:20'), order('11/12/2026', null), order('11/12/2026', '19:20')]);
  assert.deepEqual(buildRateParts(runs, [shift('11/12/2026', 4.5)]), []);
});
