import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { buildJoinedRuns } = loadModule('analytics');
const { buildStats, findAddresses, findStats, getTotals, isInPeriod, matchRun, parseQuery, shiftPeriod } =
  loadModule('search');

const NOW = new Date(2026, 11, 16, 15, 30); // Wednesday
const parse = (text) => parseQuery(text, NOW);
const iso = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const range = (text) => {
  const { period } = parse(text);
  return period && `${period.kind} ${iso(period.from)} ${iso(period.to)}`;
};

test('understands the usual ways to name a day', () => {
  const day = (date) => `day ${date} ${date}`;
  assert.equal(range('aujourd’hui'), day('2026-12-16'));
  assert.equal(range("aujourd'hui"), day('2026-12-16'));
  assert.equal(range('Hier'), day('2026-12-15'));
  assert.equal(range('avant-hier'), day('2026-12-14'));
  assert.equal(range('26/04'), day('2026-04-26'));
  assert.equal(range('26/04/26'), day('2026-04-26'));
  assert.equal(range('26/04/2026'), day('2026-04-26'));
  assert.equal(range('2026-04-26'), day('2026-04-26'));
  assert.equal(range('1er août'), day('2026-08-01'));
  assert.equal(range('26 avril 2025'), day('2025-04-26'));
  assert.equal(range('vendredi dernier'), day('2026-12-11'));
  assert.equal(range('mercredi'), day('2026-12-16'));
});

test('understands weeks, months, years and last days', () => {
  assert.equal(range('cette semaine'), 'week 2026-12-14 2026-12-20');
  assert.equal(range('semaine dernière'), 'week 2026-12-07 2026-12-13');
  assert.equal(range('semaine 17'), 'week 2026-04-20 2026-04-26');
  assert.equal(range('S26'), 'week 2026-06-22 2026-06-28');
  assert.equal(range('mois dernier'), 'month 2026-11-01 2026-11-30');
  assert.equal(range('juin'), 'month 2026-06-01 2026-06-30');
  assert.equal(range('juil'), 'month 2026-07-01 2026-07-31');
  assert.equal(range('04/2026'), 'month 2026-04-01 2026-04-30');
  assert.equal(range('2026'), 'year 2026-01-01 2026-12-31');
  assert.equal(range('7 derniers jours'), 'range 2026-12-10 2026-12-16');
});

test('a date without its year is never far in the future', () => {
  const january = new Date(2027, 0, 5);
  assert.equal(iso(parseQuery('26 avril', january).period.from), '2026-04-26');
  assert.equal(iso(parseQuery('novembre', january).period.from), '2026-11-01');
  assert.equal(iso(parseQuery('semaine 50', january).period.from), '2026-12-07');
});

test('impossible dates, codes and restaurants are not periods', () => {
  for (const text of ['31/02', '45/13', 'semaine 60', 'BAC-147', 'N10-030', 'Numéro 10', 'marsala']) {
    assert.equal(parse(text).period, null, text);
  }
});

test('separates the figure, the period and the rest', () => {
  assert.equal(parse('pourboires avril').metric, 'tips');
  assert.equal(parse('taux horaire semaine 17').metric, 'hourlyRate');
  const { metric, period, words } = parse('Pokawa pourboires en avril');
  assert.equal(metric, 'tips');
  assert.equal(period.label, 'Avril 2026');
  assert.deepEqual(words, ['pokawa']);
});

test('asking for a record is not asking for last friday', () => {
  assert.equal(parse('meilleur vendredi').period, null);
  assert.equal(parse('créneau samedi').period, null);
});

test('the text of a period leads back to it, and periods can be browsed', () => {
  for (const text of ['26/04', 'semaine 17', 'avril', '2026', 'semaine 1 2026', '7 jours']) {
    const { period } = parse(text);
    assert.equal(range(period.query), range(text), text);
  }
  assert.equal(shiftPeriod(parse('31/12/2026').period, 1).query, '01/01/2027');
  assert.equal(shiftPeriod(parse('janvier 2026').period, -1).label, 'Décembre 2025');
  assert.equal(shiftPeriod(parse('7 jours').period, 1), null);
});

let id = 0;
const order = (Date, Restaurant, gain, tip, address) => ({
  id: ++id,
  Date,
  'Code Course': `TST-${100 + id}`,
  Restaurant,
  Type: 'Simple',
  'Gain réel (€)': gain,
  'Distance réelle (km)': 2 + id / 100,
  'Pourboire (€)': tip,
  'Adresse livraison': address,
});
const runs = buildJoinedRuns([
  order('20/04/2026', 'Crêperie Essai', 4, 0, '1 Rue Démo, Angers'),
  order('26/04/2026', 'Crêperie Essai', 10, 4.78, '1 rue démo, Angers'),
  order('26/04/2026', 'Wok Test', 5, 0, '2 Rue Autre, Angers'),
]);
const shifts = [
  { id: 1, Date: '20/04/2026', Heure: 2, TYPE: 'Semaine' },
  { id: 2, Date: '26/04/2026', Heure: 3, TYPE: 'Week-End' },
  { id: 3, Date: '27/04/2026', Heure: 9, TYPE: 'Semaine' },
];

test('totals of a day count its hours, tips and orders', () => {
  const { period } = parse('26/04');
  const day = runs.filter((run) => isInPeriod(run.parsedDate, period));
  const totals = getTotals(day, shifts);
  assert.equal(totals.total, 3 * 7.5 + 15);
  assert.equal(totals.tips, 4.78);
  assert.equal(totals.orders, 2);
});

test('words match without accents, across restaurant and address', () => {
  assert.equal(runs.filter((run) => matchRun(run, parse('creperie demo').words)).length, 2);
  assert.deepEqual(findAddresses(runs, ['demo']), [
    { address: findAddresses(runs, ['demo'])[0].address, count: 2, total: 14 },
  ]);
});

test('finds a figure by its name or a synonym', () => {
  const stats = buildStats(runs, shifts, NOW);
  const first = (text) => findStats(stats, text)[0]?.id;
  assert.equal(first('pourboires'), 'tips');
  assert.equal(first('meilleur jour'), 'best-weekday' in Object.fromEntries(stats.map((s) => [s.id, 1])) ? 'best-weekday' : 'best-day');
  assert.equal(first('meilleure journée'), 'best-day');
  assert.equal(first('jour le plus de pourboires'), 'tip-day');
  assert.equal(first('km'), 'distance');
  assert.equal(first('zzz'), undefined);
  assert.equal(stats.find((stat) => stat.id === 'best-day').query, '26/04/2026');
});

test('a shift is found by its hours or its day', () => {
  const dates = ['16/11/2026', '17/11/2026', '18/11/2026'];
  const evening = dates.flatMap((date) =>
    ['19:20', '20:30', '22:05'].map((time) => ({ ...order(date, 'Wok Test', 4, 0, ''), 'Heure livraison': time }))
  );
  const list = buildStats(
    buildJoinedRuns(evening),
    dates.map((Date, index) => ({ id: index, Date, Heure: 3.25, TYPE: 'Semaine' })),
    NOW
  );
  for (const text of ['19:00', 'créneau soir', 'créneau 22:15']) {
    assert.equal(findStats(list, text)[0]?.id, 'shift-semaine-19:00-22:15', text);
  }
});
