import type { DeliveryRun, PeriodSummary, PlanningEntry } from '../types/database';
import { ADJUSTMENT_TYPE, buildPeriodSummaries, getDayKey, getISOWeekInfo, getMonthKey } from './analytics';
import { parseTime } from './insights';
import type { ServiceStats } from './services';
import { SERVICE_LABELS } from './shifts';

export type RecordUnit = 'money' | 'rate' | 'orders' | 'distance' | 'hours' | 'days';
export type RecordGroup = 'Gains' | 'Rendement' | 'Volume' | 'Séries';

interface Entry {
  value: number;
  /** When it was reached. */
  date: Date;
  label: string;
  /** Period of the orders behind it, as named in the address. */
  periodKey: string;
}

export interface PersonalRecord extends Entry {
  id: string;
  group: RecordGroup;
  title: string;
  unit: RecordUnit;
  /** Average of every other entry. Null when it would mean nothing. */
  average: number | null;
  /** The record it replaced. */
  previous: Entry | null;
  /** Times it was beaten since the first entry. */
  beaten: number;
}

/** Below, the best of a few is not a record. */
const MIN_ENTRIES = 5;
const MIN_HOURS = { day: 2, week: 4, month: 10 } as const;

/**
 * Follows the entries in time order. A tie is not a new record: the first one to reach a value
 * keeps it.
 */
export function findRecord(entries: Entry[]): Pick<PersonalRecord, keyof Entry | 'average' | 'previous' | 'beaten'> | null {
  const sorted = entries.filter(({ value }) => value > 0).sort((a, b) => a.date.getTime() - b.date.getTime());
  if (sorted.length === 0) return null;
  let best = sorted[0];
  let previous: Entry | null = null;
  let beaten = 0;
  for (const entry of sorted.slice(1)) {
    if (entry.value <= best.value + 1e-9) continue;
    previous = best;
    best = entry;
    beaten += 1;
  }
  const others = sorted.filter((entry) => entry !== best);
  return {
    ...best,
    previous,
    beaten,
    average: others.length > 0 ? others.reduce((sum, { value }) => sum + value, 0) / others.length : null,
  };
}

const formatDate = (date: Date) =>
  date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const formatMinute = (minute: number) =>
  `${Math.floor(minute / 60)} h ${String(minute % 60).padStart(2, '0')}`;

/** Best 60 minutes of each day. The orders of a run count together, at its last delivery. */
function buildBestHours(runs: DeliveryRun[], read: (run: DeliveryRun) => number): Entry[] {
  const byDay = new Map<string, { date: Date; runs: { end: number; value: number }[] }>();
  for (const run of runs) {
    const minutes = run.orders.map((order) => parseTime(order['Heure livraison']));
    if (minutes.some((minute) => minute === null)) continue;
    const day = byDay.get(run.date) ?? { date: run.parsedDate, runs: [] };
    day.runs.push({ end: Math.max(...(minutes as number[])), value: read(run) });
    byDay.set(run.date, day);
  }
  return [...byDay.values()].map(({ date, runs: dayRuns }) => {
    const sorted = dayRuns.sort((a, b) => a.end - b.end);
    let best = { value: 0, from: 0 };
    let value = 0;
    for (let first = 0, last = 0; last < sorted.length; last += 1) {
      value += sorted[last].value;
      while (sorted[last].end - sorted[first].end >= 60) {
        value -= sorted[first].value;
        first += 1;
      }
      if (value > best.value) best = { value, from: sorted[first].end };
    }
    return {
      value: best.value,
      date,
      label: `${formatDate(date)}, dès ${formatMinute(best.from)}`,
      periodKey: getDayKey(date),
    };
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const getDayNumber = (date: Date) =>
  Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);

export interface Streak {
  length: number;
  from: Date;
  to: Date;
}

/** Runs of consecutive steps: days in a row, or weeks in a row. */
export function buildStreaks(dates: Date[], step = 1): Streak[] {
  const sorted = [...new Map(dates.map((date) => [getDayNumber(date), date])).entries()].sort(([a], [b]) => a - b);
  const streaks: Streak[] = [];
  let lastNumber = NaN;
  for (const [number, date] of sorted) {
    const current = streaks[streaks.length - 1];
    if (current && number - lastNumber === step) {
      current.length += 1;
      current.to = date;
    } else {
      streaks.push({ length: 1, from: date, to: date });
    }
    lastNumber = number;
  }
  return streaks;
}

const formatStreak = ({ from, to }: Streak) => `du ${formatDate(from)} au ${formatDate(to)}`;

/** Every personal best, with what it takes to judge it. `shifts` are the days already worked. */
export function buildRecords(
  runs: DeliveryRun[],
  shifts: PlanningEntry[],
  services: ServiceStats[]
): PersonalRecord[] {
  const real = runs.filter(({ type }) => type !== ADJUSTMENT_TYPE);
  const records: PersonalRecord[] = [];
  const add = (
    definition: Pick<PersonalRecord, 'id' | 'group' | 'title' | 'unit'>,
    entries: Entry[],
    withAverage = true
  ) => {
    const record = entries.length >= MIN_ENTRIES ? findRecord(entries) : null;
    if (record) records.push({ ...definition, ...record, average: withAverage ? record.average : null });
  };

  const periods = {
    day: buildPeriodSummaries(runs, shifts, 'day'),
    week: buildPeriodSummaries(runs, shifts, 'week'),
    month: buildPeriodSummaries(runs, shifts, 'month'),
  };
  const toEntry = (summary: PeriodSummary, value: number, granularity: keyof typeof periods): Entry => ({
    value,
    date: summary.startDate,
    label: granularity === 'day' ? formatDate(summary.startDate) : summary.subLabel,
    periodKey: summary.key,
  });
  const NAMES = {
    day: ['Meilleure journée', 'Meilleur taux sur une journée', 'Journée la plus chargée'],
    week: ['Meilleure semaine', 'Meilleur taux sur une semaine', 'Semaine la plus chargée'],
    month: ['Meilleur mois', 'Meilleur taux sur un mois', 'Mois le plus chargé'],
  } as const;
  for (const granularity of ['day', 'week', 'month'] as const) {
    const [pay, rate, orders] = NAMES[granularity];
    const summaries = periods[granularity].filter(({ ordersCount }) => ordersCount > 0);
    add({ id: `${granularity}-pay`, group: 'Gains', title: pay, unit: 'money' },
      summaries.map((summary) => toEntry(summary, summary.totalPay, granularity)));
    add({ id: `${granularity}-rate`, group: 'Rendement', title: rate, unit: 'rate' },
      summaries
        .filter(({ hoursWorked }) => hoursWorked >= MIN_HOURS[granularity])
        .map((summary) => toEntry(summary, (summary.totalPay - summary.tips) / summary.hoursWorked, granularity)));
    add({ id: `${granularity}-orders`, group: 'Volume', title: orders, unit: 'orders' },
      summaries.map((summary) => toEntry(summary, summary.ordersCount, granularity)));
  }

  for (const kind of ['midi', 'soir'] as const) {
    const own = services.filter((service) => service.kind === kind);
    const name = SERVICE_LABELS[kind].toLowerCase();
    const entries = (read: (service: ServiceStats) => number) =>
      own.map((service): Entry => ({
        value: read(service),
        date: service.date,
        label: formatDate(service.date),
        periodKey: getDayKey(service.date),
      }));
    add({ id: `${kind}-pay`, group: 'Gains', title: `Meilleur ${name}`, unit: 'money' }, entries(({ pay, tips }) => pay + tips));
    add({ id: `${kind}-rate`, group: 'Rendement', title: `Meilleur taux un ${name}`, unit: 'rate' },
      entries(({ payPerHour, hours }) => (hours >= MIN_HOURS.day ? payPerHour : 0)));
  }

  add({ id: 'hour-pay', group: 'Gains', title: 'Meilleure heure', unit: 'money' },
    buildBestHours(real, (run) => run.gainReal - run.tip));
  add({ id: 'hour-orders', group: 'Volume', title: 'Heure la plus chargée', unit: 'orders' },
    buildBestHours(real, (run) => run.orderCount));

  const toRunEntry = (run: DeliveryRun, value: number): Entry => ({
    value,
    date: run.parsedDate,
    label: `${[...new Set(run.restaurants)].join(' + ')}, ${formatDate(run.parsedDate)}`,
    periodKey: getDayKey(run.parsedDate),
  });
  add({ id: 'run-pay', group: 'Gains', title: 'Meilleur trajet', unit: 'money' }, real.map((run) => toRunEntry(run, run.gainReal)));
  add({ id: 'tip', group: 'Gains', title: 'Plus gros pourboire', unit: 'money' }, real.map((run) => toRunEntry(run, run.tip)));
  add({ id: 'run-distance', group: 'Volume', title: 'Plus long trajet', unit: 'distance' }, real.map((run) => toRunEntry(run, run.distanceReal)));
  add({ id: 'day-distance', group: 'Volume', title: 'Distance en un jour', unit: 'distance' },
    periods.day.map((summary) => toEntry(summary, summary.distanceKm, 'day')));
  add({ id: 'week-hours', group: 'Volume', title: 'Heures en une semaine', unit: 'hours' },
    periods.week.map((summary) => toEntry(summary, summary.hoursWorked, 'week')));

  const workedDates = periods.day.filter(({ ordersCount }) => ordersCount > 0).map(({ startDate }) => startDate);
  const addStreak = (id: string, title: string, streaks: Streak[]) =>
    add({ id, group: 'Séries', title, unit: 'days' },
      // One day alone is not a streak, and an average of streaks says nothing.
      streaks.filter(({ length }) => length > 1).map((streak) => ({
        value: streak.length,
        date: streak.to,
        label: formatStreak(streak),
        periodKey: getDayKey(streak.to),
      })), false);
  addStreak('streak-days', 'Jours d’affilée', buildStreaks(workedDates));
  addStreak('streak-good', 'Bons jours d’affilée', buildGoodStreaks(periods.day));
  return records;
}

/** Worked days in a row, rest days aside, that paid more per hour than the same weekday usually does. */
function buildGoodStreaks(days: PeriodSummary[]): Streak[] {
  const worked = days
    .filter(({ hoursWorked, ordersCount }) => hoursWorked > 0 && ordersCount > 0)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  const rate = (list: PeriodSummary[]) =>
    list.reduce((sum, { totalPay, tips }) => sum + totalPay - tips, 0) /
    list.reduce((sum, { hoursWorked }) => sum + hoursWorked, 0);
  const usual = Array.from({ length: 7 }, (_, dayIndex) =>
    rate(worked.filter(({ startDate }) => startDate.getDay() === dayIndex))
  );
  const streaks: Streak[] = [];
  let open = false;
  for (const day of worked) {
    const good = rate([day]) > usual[day.startDate.getDay()];
    const current = streaks[streaks.length - 1];
    if (good && open) {
      current.length += 1;
      current.to = day.startDate;
    } else if (good) {
      streaks.push({ length: 1, from: day.startDate, to: day.startDate });
    }
    open = good;
  }
  return streaks;
}

/** The record beaten last. At the same date, the one that had resisted the most attempts matters more. */
export function findLatestRecord(records: PersonalRecord[]): PersonalRecord | null {
  const beaten = records.filter(({ previous, group }) => previous !== null && group !== 'Séries');
  return beaten.reduce<PersonalRecord | null>(
    (latest, record) =>
      !latest ||
      record.date.getTime() > latest.date.getTime() ||
      (record.date.getTime() === latest.date.getTime() && record.beaten < latest.beaten)
        ? record
        : latest,
    null
  );
}

export interface Chase {
  id: 'week-pay' | 'month-pay';
  label: string;
  current: number;
  record: number;
}

/** How far the week and the month under way are from the best ones. */
export function getChases(records: PersonalRecord[], runs: DeliveryRun[], shifts: PlanningEntry[], now = new Date()): Chase[] {
  return (
    [
      { id: 'week-pay', label: 'Cette semaine', granularity: 'week', key: getISOWeekInfo(now).key },
      { id: 'month-pay', label: 'Ce mois-ci', granularity: 'month', key: getMonthKey(now) },
    ] as const
  ).flatMap(({ id, label, granularity, key }) => {
    const record = records.find((item) => item.id === id);
    if (!record) return [];
    const current = buildPeriodSummaries(runs, shifts, granularity).find((summary) => summary.key === key)?.totalPay ?? 0;
    return [{ id, label, current, record: record.value }];
  });
}
