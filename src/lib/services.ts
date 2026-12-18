import type { DeliveryRun } from '../types/database';
import { ADJUSTMENT_TYPE, HOURLY_BASE_RATE } from './analytics';
import { parseTime, type WorkedDay } from './insights';
import { PER_ORDER, hasWeekendRate } from './pay';
import { SERVICE_LABELS, type ServiceKind } from './shifts';

export type RateName = 'weekday' | 'weekend';

/** A run inside its service. */
export interface TimedRun {
  run: DeliveryRun;
  /** Last delivery of the run, in minutes. */
  end: number | null;
  /**
   * Minutes since the previous delivery of the service: the wait, the way to the restaurant and the
   * ride. Null for the first run, whose start is unknown, and after a gap too long to be one run.
   */
  minutes: number | null;
}

/** One service worked: a lunch, an afternoon or an evening. */
export interface ServiceStats {
  date: Date;
  kind: ServiceKind;
  rate: RateName;
  hours: number;
  runs: TimedRun[];
  orders: number;
  distance: number;
  /** Deliveries only, bonuses included and tips left out. */
  deliveryPay: number;
  bonuses: number;
  tips: number;
  /** Base and deliveries, without tips, as everywhere in the analyses. */
  pay: number;
  payPerHour: number;
}

/** Beyond, the courier was waiting or resting: the time says nothing about the run. */
const MAX_RUN_MINUTES = 60;

/** Links the runs, which know their distance and type, to the services, which know their hours. */
export function buildServiceStats(runs: DeliveryRun[], worked: WorkedDay[]): ServiceStats[] {
  const runsByDay = new Map<number, DeliveryRun[]>();
  for (const run of runs) {
    if (run.type === ADJUSTMENT_TYPE) continue;
    const key = run.parsedDate.getTime();
    runsByDay.set(key, [...(runsByDay.get(key) ?? []), run]);
  }
  return worked
    .flatMap(({ date, services }) => {
      const dayRuns = (runsByDay.get(date.getTime()) ?? []).map((run) => {
        const minutes = run.orders
          .map((order) => parseTime(order['Heure livraison']))
          .filter((minute) => minute !== null);
        return { run, end: minutes.length > 0 ? Math.max(...minutes) : null };
      });
      return services.map((service): ServiceStats => {
        const own = dayRuns
          .filter(
            ({ end }) => services.length === 1 || service.orders.some(({ minute }) => minute !== null && minute === end)
          )
          .sort((a, b) => (a.end ?? 0) - (b.end ?? 0));
        const timed = own.map(({ run, end }, index): TimedRun => {
          const previous = index > 0 ? own[index - 1].end : null;
          const gap = end !== null && previous !== null ? end - previous : null;
          return { run, end, minutes: gap !== null && gap <= MAX_RUN_MINUTES ? gap : null };
        });
        const sum = (read: (run: DeliveryRun) => number) => own.reduce((total, { run }) => total + read(run), 0);
        const tips = sum((run) => run.tip);
        const deliveryPay = sum((run) => run.gainReal) - tips;
        const pay = service.hours * HOURLY_BASE_RATE + deliveryPay;
        const day = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
        return {
          date,
          kind: service.shift.kind,
          rate: hasWeekendRate(day, service.shift.key) ? 'weekend' : 'weekday',
          hours: service.hours,
          runs: timed,
          orders: sum((run) => run.orderCount),
          distance: sum((run) => run.distanceReal),
          deliveryPay,
          bonuses: sum((run) => run.bonus),
          tips,
          pay,
          payPerHour: service.hours > 0 ? pay / service.hours : 0,
        };
      });
    })
    .filter(({ hours, orders }) => hours > 0 && orders > 0)
    .sort((a, b) => a.date.getTime() - b.date.getTime() || (a.runs[0]?.end ?? 0) - (b.runs[0]?.end ?? 0));
}

const total = <T>(items: T[], read: (item: T) => number) => items.reduce((sum, item) => sum + read(item), 0);

export interface PayPart {
  id: 'base' | 'orders' | 'distance' | 'bonuses' | 'tips';
  label: string;
  perHour: number;
}

/** What one hour is made of. The parts add up to what the hour really pays, tips included. */
export function splitHour(services: ServiceStats[]): PayPart[] {
  const hours = total(services, (service) => service.hours);
  if (hours === 0) return [];
  const orders = total(services, (service) => service.orders) * PER_ORDER;
  const bonuses = total(services, (service) => service.bonuses);
  const deliveryPay = total(services, (service) => service.deliveryPay);
  return [
    { id: 'base', label: 'Base horaire', perHour: HOURLY_BASE_RATE },
    { id: 'orders', label: 'Commandes', perHour: orders / hours },
    { id: 'distance', label: 'Kilomètres', perHour: (deliveryPay - orders - bonuses) / hours },
    { id: 'bonuses', label: 'Primes', perHour: bonuses / hours },
    { id: 'tips', label: 'Pourboires', perHour: total(services, (service) => service.tips) / hours },
  ];
}

export interface Lever {
  id: string;
  label: string;
  unit: 'perHour' | 'percent' | 'km' | 'hours';
  /** The value that splits the services in two halves. */
  threshold: number;
  /** Pay per hour above it, minus below it. */
  gain: number;
  above: number;
  below: number;
  services: number;
  /** False when chance alone could explain the gap. */
  clear: boolean;
}

/** Below, two halves are too small to be compared. */
export const MIN_LEVER_SERVICES = 16;
/** About one chance in twenty of calling clear a gap that is not. */
const CLEAR_T = 2;

const mean = (values: number[]) => total(values, (value) => value) / values.length;
const variance = (values: number[]) => {
  const average = mean(values);
  return total(values, (value) => (value - average) ** 2) / (values.length - 1);
};

/** Whether the averages of two groups differ by more than their own noise (Welch). */
function isClear(first: number[], second: number[]): boolean {
  if (first.length < 2 || second.length < 2) return false;
  const error = Math.sqrt(variance(first) / first.length + variance(second) / second.length);
  return error > 0 && Math.abs(mean(first) - mean(second)) / error >= CLEAR_T;
}

const getMiddle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const LEVERS: { id: string; label: string; unit: Lever['unit']; read: (service: ServiceStats) => number }[] = [
  { id: 'pace', label: 'Commandes par heure', unit: 'perHour', read: ({ orders, hours }) => orders / hours },
  {
    id: 'grouped',
    label: 'Trajets groupés',
    unit: 'percent',
    read: ({ runs }) => (runs.filter(({ run }) => run.orderCount > 1).length / runs.length) * 100,
  },
  { id: 'distance', label: 'Distance par commande', unit: 'km', read: ({ distance, orders }) => distance / orders },
  { id: 'length', label: 'Durée du service', unit: 'hours', read: ({ hours }) => hours },
];

/**
 * Splits the services in two halves, for each habit, and compares what an hour pays in each. Give
 * it services paid at the same rate, or the weekend would explain everything.
 */
export function buildLevers(services: ServiceStats[]): Lever[] {
  if (services.length < MIN_LEVER_SERVICES) return [];
  return LEVERS.flatMap(({ id, label, unit, read }) => {
    const threshold = getMiddle(services.map(read));
    const above = services.filter((service) => read(service) > threshold).map(({ payPerHour }) => payPerHour);
    const below = services.filter((service) => read(service) <= threshold).map(({ payPerHour }) => payPerHour);
    // Many services share the same length: the halves may be too uneven to mean anything.
    if (Math.min(above.length, below.length) < services.length / 4) return [];
    return [
      {
        id,
        label,
        unit,
        threshold,
        gain: mean(above) - mean(below),
        above: mean(above),
        below: mean(below),
        services: services.length,
        clear: isClear(above, below),
      },
    ];
  }).sort((a, b) => Number(b.clear) - Number(a.clear) || Math.abs(b.gain) - Math.abs(a.gain));
}

export interface RunYield {
  key: string;
  label: string;
  runs: number;
  /** Usual time of one run, the wait included. */
  minutes: number;
  /** What an hour spent on these runs brings, without the base nor the tips. */
  payPerHour: number;
  payPerRun: number;
}

export const MIN_YIELD_RUNS = 10;

function toRunYield(key: string, label: string, runs: TimedRun[]): RunYield[] {
  const timed = runs.filter(({ minutes }) => minutes !== null);
  const minutes = total(timed, (run) => run.minutes ?? 0);
  if (timed.length < MIN_YIELD_RUNS || minutes === 0) return [];
  const pay = total(timed, ({ run }) => run.gainReal - run.tip);
  return [
    {
      key,
      label,
      runs: timed.length,
      minutes: getMiddle(timed.map((run) => run.minutes ?? 0)),
      payPerHour: (pay / minutes) * 60,
      payPerRun: pay / timed.length,
    },
  ];
}

const getRuns = (services: ServiceStats[]) => services.flatMap(({ runs }) => runs);

export const buildTypeYields = (services: ServiceStats[]): RunYield[] =>
  (['Simple', 'Double', 'Triple'] as const).flatMap((type) =>
    toRunYield(type, type, getRuns(services).filter(({ run }) => run.type === type))
  );

const DISTANCE_BANDS = [
  { key: 'short', label: 'Moins de 1,5 km', from: 0, to: 1.5 },
  { key: 'medium', label: '1,5 à 3 km', from: 1.5, to: 3 },
  { key: 'long', label: '3 km et plus', from: 3, to: Infinity },
];

/** Single orders only: the distance of a grouped run covers several customers. */
export const buildDistanceYields = (services: ServiceStats[]): RunYield[] =>
  DISTANCE_BANDS.flatMap(({ key, label, from, to }) =>
    toRunYield(
      key,
      label,
      getRuns(services).filter(
        ({ run }) => run.type === 'Simple' && run.distanceReal >= from && run.distanceReal < to
      )
    )
  );

export interface RestaurantYield {
  name: string;
  runs: number;
  minutes: number;
  /** Percent above or below what the same time usually brings, at the same rate. */
  advantage: number;
  /** False when chance alone could explain the gap. */
  clear: boolean;
}

/** Dozens of restaurants are tested at once: a stricter bar than for a single comparison. */
const CLEAR_RESTAURANT_T = 2.5;

/**
 * Each run against what its minutes usually bring at its own rate, so that weekday and weekend runs
 * count together. The time includes the wait: a slow kitchen shows here. Best first.
 */
export function buildRestaurantYields(services: ServiceStats[]): RestaurantYield[] {
  const byRestaurant = new Map<string, { pay: number; minutes: number; expected: number }[]>();
  for (const rate of ['weekday', 'weekend'] as const) {
    const timed = getRuns(services.filter((service) => service.rate === rate)).flatMap(({ run, minutes }) =>
      // With two restaurants, nothing tells which one took the time. These runs pay more: they are
      // left out of the reference too, or every restaurant would look bad.
      minutes === null || new Set(run.restaurants).size !== 1
        ? []
        : [{ name: run.restaurants[0], minutes, pay: run.gainReal - run.tip }]
    );
    const perMinute = total(timed, ({ pay }) => pay) / total(timed, ({ minutes }) => minutes);
    for (const { name, minutes, pay } of timed) {
      if (name === 'Inconnu') continue;
      const entry = { pay, minutes, expected: minutes * perMinute };
      byRestaurant.set(name, [...(byRestaurant.get(name) ?? []), entry]);
    }
  }
  return [...byRestaurant]
    .filter(([, runs]) => runs.length >= MIN_YIELD_RUNS)
    .map(([name, runs]) => {
      const gaps = runs.map(({ pay, expected }) => pay - expected);
      const error = Math.sqrt(variance(gaps) / gaps.length);
      return {
        name,
        runs: runs.length,
        minutes: getMiddle(runs.map(({ minutes }) => minutes)),
        advantage: (total(runs, ({ pay }) => pay) / total(runs, ({ expected }) => expected) - 1) * 100,
        clear: error > 0 && Math.abs(mean(gaps)) / error >= CLEAR_RESTAURANT_T,
      };
    })
    .sort((a, b) => b.advantage - a.advantage);
}

export interface Progress {
  /** Change in percent, each service against its own kind. */
  change: number;
  /** The same without this care: a month with more weekends looks better. */
  rawChange: number;
  clear: boolean;
  recentServices: number;
  kinds: { label: string; before: number; after: number; services: number }[];
}

const PROGRESS_WEEKS = 8;
const MIN_KIND_SERVICES = 3;

/**
 * The last weeks against the ones before, like with like: a weekday lunch is only compared with
 * weekday lunches. Null when too few kinds of services were worked in both periods.
 */
export function getProgress(services: ServiceStats[], now = new Date()): Progress | null {
  const weeksAgo = (weeks: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - weeks * 7).getTime();
  const within = (from: number, to: number) =>
    services.filter(({ date }) => date.getTime() > from && date.getTime() <= to);
  const recent = within(weeksAgo(PROGRESS_WEEKS), now.getTime());
  const before = within(weeksAgo(2 * PROGRESS_WEEKS), weeksAgo(PROGRESS_WEEKS));
  const kindOf = ({ rate, kind }: ServiceStats) => `${rate}-${kind}`;
  const perHour = (list: ServiceStats[]) => total(list, ({ pay }) => pay) / total(list, ({ hours }) => hours);

  const groups = [...new Set(recent.map(kindOf))].flatMap((key) => {
    const after = recent.filter((service) => kindOf(service) === key);
    const past = before.filter((service) => kindOf(service) === key);
    if (after.length < MIN_KIND_SERVICES || past.length < MIN_KIND_SERVICES) return [];
    const { rate, kind } = after[0];
    const label = `${SERVICE_LABELS[kind]}, ${rate === 'weekend' ? 'week-end' : 'semaine'}`;
    return [{ label, after, past, hours: total(after, ({ hours }) => hours) }];
  });
  if (groups.length === 0) return null;
  // Both periods are weighted by the recent hours: only the pay can differ.
  const weighted = (read: (group: (typeof groups)[number]) => ServiceStats[]) =>
    total(groups, (group) => perHour(read(group)) * group.hours);
  const relative = (read: (group: (typeof groups)[number]) => ServiceStats[]) =>
    groups.flatMap((group) => {
      const reference = perHour(group.past);
      return read(group).map(({ payPerHour }) => payPerHour / reference);
    });
  return {
    change: (weighted(({ after }) => after) / weighted(({ past }) => past) - 1) * 100,
    rawChange: (perHour(recent) / perHour(before) - 1) * 100,
    clear: isClear(relative(({ after }) => after), relative(({ past }) => past)),
    recentServices: total(groups, ({ after }) => after.length),
    kinds: groups
      .map(({ label, after, past }) => ({
        label,
        before: perHour(past),
        after: perHour(after),
        services: after.length,
      }))
      .sort((a, b) => b.services - a.services),
  };
}

/** What a service usually pays per hour: one in ten is below `low`, one in ten above `high`. */
export function getUsualRange(services: ServiceStats[]): { low: number; middle: number; high: number } | null {
  if (services.length < 10) return null;
  const sorted = services.map(({ payPerHour }) => payPerHour).sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.round((sorted.length - 1) * share)];
  return { low: at(0.1), middle: at(0.5), high: at(0.9) };
}
