import type { DeliveryRun, PeriodSummary, PlanningEntry } from '../types/database';
import { ADJUSTMENT_TYPE, HOURLY_BASE_RATE, WEEKDAYS_ORDERED, parseFrenchDate } from './analytics';
import { EVENING_START, getDayType, isSplitFriday } from './pay';
import {
  SERVICE_LABELS,
  getDayGroup,
  matchShifts,
  splitByShift,
  type DayGroup,
  type ServiceKind,
  type ShiftMatch,
  type ShiftTemplate,
} from './shifts';

/** Pay and volume of a moment. Tips never count here: they depend on customers, not on the moment. */
export interface Yield {
  hours: number;
  orders: number;
  /** Base pay and deliveries, without tips. */
  pay: number;
  payPerHour: number;
  ordersPerHour: number;
}

export interface Moment extends Yield {
  key: string;
  label: string;
  detail: string;
}

export interface TimeSlot extends Moment {
  dayIndex: number;
  hour: number;
  days: number;
}

export type Metric = 'payPerHour' | 'ordersPerHour';

const MIN_SLOT_HOURS = 4;
const MIN_SLOT_DAYS = 3;
/** Below half an hour a day, a slot only holds the last delivery: its yield means nothing. */
const MIN_SLOT_SHARE = 0.5;
/** Below, a shift was not worked often enough to be ranked. */
export const MIN_SERVICES = 3;
const MIN_HOURS = { day: 2, week: 4, month: 10, weekday: 10 } as const;

function toYield(hours: number, orders: number, deliveryPay: number): Yield {
  const pay = hours * HOURLY_BASE_RATE + deliveryPay;
  return {
    hours,
    orders,
    pay,
    payPerHour: hours > 0 ? pay / hours : 0,
    ordersPerHour: hours > 0 ? orders / hours : 0,
  };
}

export function parseTime(time: string | null | undefined): number | null {
  const match = time?.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes < 24 * 60 ? minutes : null;
}

export interface TimedOrder {
  /** Null when the screenshot did not show the time. */
  minute: number | null;
  pay: number;
}

export interface WorkedService {
  shift: ShiftTemplate;
  /** Worked time: a last delivery often ends after the shift. */
  start: number;
  end: number;
  hours: number;
  orders: TimedOrder[];
}

export interface WorkedDay {
  date: Date;
  group: DayGroup;
  services: WorkedService[];
  /** Other shifts fit the day just as well. */
  certain: boolean;
  /** Every order has its time. */
  timed: boolean;
}

/**
 * The planning only gives the hours of a day: the shifts are found from these hours and from the
 * delivery times. The planned hours are then shared out according to the length of each shift. A
 * day with several shifts and an order without its time is left out: that order could be in any.
 */
export function buildWorkedDays(runs: DeliveryRun[], shifts: PlanningEntry[]): WorkedDay[] {
  const planned = new Map<string, { hours: number; weekend: boolean }>();
  for (const shift of shifts) {
    const day = planned.get(shift.Date);
    planned.set(shift.Date, {
      hours: (day?.hours ?? 0) + Number(shift.Heure ?? 0),
      weekend: (day?.weekend ?? false) || shift.TYPE !== 'Semaine',
    });
  }
  const ordersByDate = new Map<string, TimedOrder[]>();
  for (const run of runs) {
    if (run.type === ADJUSTMENT_TYPE) continue;
    const orders = run.orders.map((order) => ({
      minute: parseTime(order['Heure livraison']),
      pay: Number(order['Gain réel (€)'] ?? 0) - Number(order['Pourboire (€)'] ?? 0),
    }));
    ordersByDate.set(run.date, [...(ordersByDate.get(run.date) ?? []), ...orders]);
  }

  const candidates = [...ordersByDate].flatMap(([date, orders]) => {
    const parsed = parseFrenchDate(date);
    const day = planned.get(date);
    if (!parsed || !day) return [];
    const minutes = orders
      .flatMap(({ minute }) => (minute === null ? [] : [minute]))
      .sort((a, b) => a - b);
    const group = getDayGroup(parsed, day.weekend);
    return [{ date: parsed, group, hours: day.hours, orders, minutes }];
  });
  const usual = new Map<string, number>();
  for (const { group, hours, minutes } of candidates) {
    const match = matchShifts(group, hours, minutes);
    if (!match?.certain) continue;
    for (const { key } of match.shifts) usual.set(key, (usual.get(key) ?? 0) + 1);
  }

  return candidates.flatMap(({ date, group, hours, orders, minutes }) => {
    const match = matchShifts(group, hours, minutes, usual);
    const timed = minutes.length === orders.length;
    if (!match || (!timed && match.shifts.length > 1)) return [];
    return [
      {
        date,
        group,
        certain: match.certain,
        timed,
        services: shareOut(match, hours, orders, minutes),
      },
    ];
  });
}

function shareOut(
  { shifts }: ShiftMatch,
  hours: number,
  orders: TimedOrder[],
  minutes: number[]
): WorkedService[] {
  const length = shifts.reduce((sum, { start, end }) => sum + end - start, 0);
  const split = splitByShift(shifts, minutes);
  return shifts.map((shift, index) => {
    const own = split[index];
    return {
      shift,
      start: Math.min(shift.start, own[0] ?? shift.start),
      end: Math.max(shift.end, own[own.length - 1] ?? shift.end),
      hours: (hours * (shift.end - shift.start)) / length,
      orders:
        shifts.length === 1
          ? orders
          : orders.filter(({ minute }) => minute !== null && own.includes(minute)),
    };
  });
}

/** Work paid at one rate: a whole day, or one side of a Friday. */
export interface RatePart {
  rate: 'weekday' | 'weekend';
  hours: number;
  orders: number;
  /** Tips and bonuses included. */
  deliveryPay: number;
  tips: number;
}

const sumOrders = (orders: { gain: number; tip: number; count: number }[]) => ({
  orders: orders.reduce((sum, { count }) => sum + count, 0),
  deliveryPay: orders.reduce((sum, { gain }) => sum + gain, 0),
  tips: orders.reduce((sum, { tip }) => sum + tip, 0),
});

/**
 * Sorts the imported days by rate. Friday lunch goes with the weekdays and Friday evening, from
 * 18:00, with the weekend: the hours come from the shifts found for the day, the pay from the time
 * of each delivery. A Friday that cannot be split safely is left out rather than guessed.
 */
export function buildRateParts(runs: DeliveryRun[], shifts: PlanningEntry[]): RatePart[] {
  const hoursByDate = new Map<string, number>();
  for (const { Date: date, Heure } of shifts) {
    hoursByDate.set(date, (hoursByDate.get(date) ?? 0) + Number(Heure ?? 0));
  }
  const runsByDate = new Map<string, DeliveryRun[]>();
  for (const run of runs) {
    if (hoursByDate.has(run.date)) runsByDate.set(run.date, [...(runsByDate.get(run.date) ?? []), run]);
  }
  let worked: Map<number, WorkedDay> | null = null;
  const findWorkedDay = (date: Date) => {
    worked ??= new Map(buildWorkedDays(runs, shifts).map((day) => [day.date.getTime(), day]));
    return worked.get(date.getTime());
  };

  return [...runsByDate].flatMap(([text, dayRuns]): RatePart[] => {
    const date = parseFrenchDate(text);
    const hours = hoursByDate.get(text) ?? 0;
    if (!date) return [];
    const whole = (rate: RatePart['rate']): RatePart => ({
      rate,
      hours,
      ...sumOrders(
        dayRuns.map(({ gainReal, tip, orderCount }) => ({ gain: gainReal, tip, count: orderCount }))
      ),
    });
    if (!isSplitFriday(date)) return [whole(getDayType(date) === 'Week-End' ? 'weekend' : 'weekday')];

    const orders = dayRuns.flatMap((run) =>
      run.orders.map((order) => ({
        minute: parseTime(order['Heure livraison']),
        gain: Number(order['Gain réel (€)'] ?? 0),
        tip: Number(order['Pourboire (€)'] ?? 0),
        count: run.type === ADJUSTMENT_TYPE ? 0 : 1,
      }))
    );
    const day = findWorkedDay(date);
    if (!day) {
      // No known shift fits, but deliveries all on one side are enough.
      const deliveries = orders.filter(({ count }) => count > 0);
      if (deliveries.length === 0 || deliveries.some(({ minute }) => minute === null)) return [];
      const evening = deliveries.filter(({ minute }) => minute! >= EVENING_START).length;
      if (evening === 0) return [whole('weekday')];
      return evening === deliveries.length ? [whole('weekend')] : [];
    }
    const eveningHours = day.services
      .filter(({ shift }) => shift.start >= EVENING_START)
      .reduce((sum, service) => sum + service.hours, 0);
    if (eveningHours === 0) return [whole('weekday')];
    if (day.services.every(({ shift }) => shift.start >= EVENING_START)) return [whole('weekend')];
    // An invoice adjustment has no time: it belongs to neither side.
    const isEvening = ({ minute }: { minute: number | null }) => minute !== null && minute >= EVENING_START;
    const timed = orders.filter(({ minute }) => minute !== null);
    return [
      { rate: 'weekday', hours: hours - eveningHours, ...sumOrders(timed.filter((order) => !isEvening(order))) },
      { rate: 'weekend', hours: eveningHours, ...sumOrders(timed.filter(isEvening)) },
    ];
  });
}

/** Weekdays against the weekend, with each side of a Friday where it belongs. */
export function buildRateMoments(parts: RatePart[]): Moment[] {
  return (['weekday', 'weekend'] as const).map((rate) => {
    const own = parts.filter((part) => part.rate === rate && part.hours > 0);
    const sum = (read: (part: RatePart) => number) => own.reduce((total, part) => total + read(part), 0);
    return {
      ...toYield(
        sum(({ hours }) => hours),
        sum(({ orders }) => orders),
        sum(({ deliveryPay, tips }) => deliveryPay - tips)
      ),
      key: rate,
      label: rate === 'weekday' ? 'En semaine' : 'Week-end',
      detail: `${own.length} jours`,
    };
  });
}

/** Every hour of the week with enough work to be compared. */
export function buildTimeSlots(days: WorkedDay[]): TimeSlot[] {
  const slots = new Map<string, { hours: number; orders: number; pay: number; days: number }>();
  for (const day of days) {
    if (!day.timed) continue;
    for (let hour = 0; hour < 24; hour += 1) {
      const orders = day.services.flatMap((service) =>
        service.orders.filter(({ minute }) => minute !== null && Math.floor(minute / 60) === hour)
      );
      const hours = day.services.reduce((sum, { start, end, hours: worked }) => {
        const minutes = Math.min(end, (hour + 1) * 60) - Math.max(start, hour * 60);
        return sum + (Math.max(0, minutes) * worked) / (end - start);
      }, 0);
      if (hours === 0) continue;
      const key = `${day.date.getDay()}-${hour}`;
      const slot = slots.get(key) ?? { hours: 0, orders: 0, pay: 0, days: 0 };
      slot.hours += hours;
      slot.orders += orders.length;
      slot.pay += sumPay(orders);
      slot.days += 1;
      slots.set(key, slot);
    }
  }

  return WEEKDAYS_ORDERED.flatMap(({ dayIndex, dayName }) =>
    Array.from({ length: 24 }, (_, hour) => ({ dayIndex, dayName, hour }))
  ).flatMap(({ dayIndex, dayName, hour }) => {
    const slot = slots.get(`${dayIndex}-${hour}`);
    if (!slot || slot.hours < MIN_SLOT_HOURS || slot.days < MIN_SLOT_DAYS) return [];
    if (slot.hours / slot.days < MIN_SLOT_SHARE) return [];
    return [
      {
        ...toYield(slot.hours, slot.orders, slot.pay),
        key: `${dayIndex}-${hour}`,
        label: `${dayName} ${hour} h – ${hour + 1} h`,
        detail: `${slot.days} jours`,
        dayIndex,
        hour,
        days: slot.days,
      },
    ];
  });
}

const sumPay = (orders: TimedOrder[]) => orders.reduce((sum, order) => sum + order.pay, 0);

function sumServices(services: WorkedService[]): Yield {
  return toYield(
    services.reduce((sum, { hours }) => sum + hours, 0),
    services.reduce((sum, { orders }) => sum + orders.length, 0),
    services.reduce((sum, { orders }) => sum + sumPay(orders), 0)
  );
}

const countServices = (count: number) => `${count} service${count > 1 ? 's' : ''}`;

export interface ShiftMoment extends Moment {
  kind: ServiceKind;
  services: number;
  payPerService: number;
  ordersPerService: number;
  /** Lowest and highest pay of one service. */
  range: [number, number];
  /** Orders per service, for each hour of the shift. */
  rhythm: { hour: number; orders: number }[];
  /** Weekdays where the shift was worked at least twice, the best first. */
  weekdays: Moment[];
}

/** Yield of every shift worked, the best first, whatever the number of times it was worked. */
export function buildShiftMoments(days: WorkedDay[], group: DayGroup | null = null): ShiftMoment[] {
  const byShift = new Map<string, { date: Date; service: WorkedService }[]>();
  for (const day of days) {
    if (group && day.group !== group) continue;
    for (const service of day.services) {
      const { key } = service.shift;
      byShift.set(key, [...(byShift.get(key) ?? []), { date: day.date, service }]);
    }
  }
  return [...byShift]
    .map(([key, worked]) => {
      const services = worked.map(({ service }) => service);
      const { shift } = services[0];
      const total = sumServices(services);
      const pays = services.map((service) => sumServices([service]).pay);
      const minutes = services.flatMap(({ orders }) =>
        orders.flatMap(({ minute }) => (minute === null ? [] : [minute]))
      );
      const firstHour = Math.floor(shift.start / 60);
      const lastHour = Math.ceil(shift.end / 60) - 1;
      return {
        ...total,
        key,
        kind: shift.kind,
        label: key.replace('-', ' – '),
        detail: countServices(services.length),
        services: services.length,
        payPerService: total.pay / services.length,
        ordersPerService: total.orders / services.length,
        range: [Math.min(...pays), Math.max(...pays)] as [number, number],
        rhythm: Array.from({ length: lastHour - firstHour + 1 }, (_, index) => {
          const hour = firstHour + index;
          const count = minutes.filter((minute) => {
            // What ends just outside the shift belongs to its first or last hour.
            const own = Math.floor(minute / 60);
            return Math.min(lastHour, Math.max(firstHour, own)) === hour;
          }).length;
          return { hour, orders: count / services.length };
        }),
        weekdays: WEEKDAYS_ORDERED.flatMap(({ dayIndex, dayName }) => {
          const same = worked.filter(({ date }) => date.getDay() === dayIndex);
          if (same.length < 2) return [];
          return [
            {
              ...sumServices(same.map(({ service }) => service)),
              key: String(dayIndex),
              label: dayName,
              detail: countServices(same.length),
            },
          ];
        }).sort((a, b) => b.payPerHour - a.payPerHour),
      };
    })
    .sort((a, b) => b.payPerHour - a.payPerHour);
}

const SERVICE_KINDS = Object.keys(SERVICE_LABELS) as ServiceKind[];

/** Lunch, afternoon and evening against each other. */
export function buildServices(days: WorkedDay[]): Moment[] {
  return SERVICE_KINDS.flatMap((kind) => {
    const services = days.flatMap((day) => day.services.filter(({ shift }) => shift.kind === kind));
    if (services.length < MIN_SERVICES) return [];
    return [
      {
        ...sumServices(services),
        key: kind,
        label: SERVICE_LABELS[kind],
        detail: countServices(services.length),
      },
    ];
  });
}

export interface ServiceCell extends Moment {
  dayIndex: number;
  kind: ServiceKind;
}

/** Lunch, afternoon and evening of every weekday worked often enough. */
export function buildServiceGrid(days: WorkedDay[]): ServiceCell[] {
  return WEEKDAYS_ORDERED.flatMap(({ dayIndex, dayName }) =>
    buildServices(days.filter((day) => day.date.getDay() === dayIndex)).map((moment) => ({
      ...moment,
      kind: moment.key as ServiceKind,
      key: `${dayIndex}-${moment.key}`,
      label: `${dayName} ${moment.label.toLowerCase()}`,
      dayIndex,
    }))
  );
}

/** Most orders delivered within 60 minutes. */
export function findBestHour(days: WorkedDay[]): { orders: number; date: Date; from: number; to: number } | null {
  let best: { orders: number; date: Date; from: number; to: number } | null = null;
  for (const { date, services } of days) {
    const minutes = services
      .flatMap(({ orders }) => orders.flatMap(({ minute }) => (minute === null ? [] : [minute])))
      .sort((a, b) => a - b);
    for (let first = 0, last = 0; last < minutes.length; last += 1) {
      while (minutes[last] - minutes[first] >= 60) first += 1;
      const count = last - first + 1;
      if (!best || count > best.orders) {
        best = { orders: count, date, from: minutes[first], to: minutes[last] };
      }
    }
  }
  return best;
}

export function toMoment(summary: PeriodSummary): Moment {
  return {
    ...toYield(summary.hoursWorked, summary.ordersCount, summary.deliveryPay - summary.tips),
    key: summary.key,
    label: summary.subLabel,
    detail: '',
  };
}

/** Periods long enough to be compared; the one in progress is not over yet. */
export function selectPeriods(
  summaries: PeriodSummary[],
  granularity: 'day' | 'week' | 'month',
  currentKey: string
): Moment[] {
  return summaries
    .filter(
      (summary) =>
        summary.key !== currentKey &&
        summary.ordersCount > 0 &&
        summary.hoursWorked >= MIN_HOURS[granularity]
    )
    .map(toMoment);
}

export function buildWeekdayMoments(days: PeriodSummary[]): Moment[] {
  return WEEKDAYS_ORDERED.map(({ dayIndex, dayName }) => {
    const same = days.filter((day) => day.startDate.getDay() === dayIndex);
    return mergeMoments(String(dayIndex), dayName, same);
  }).filter((moment) => moment.hours >= MIN_HOURS.weekday);
}

/** Adds up several days. Days without hours would inflate the yield: they are skipped. */
export function mergeMoments(key: string, label: string, days: PeriodSummary[]): Moment {
  const worked = days.filter((day) => day.hoursWorked > 0);
  const sum = (read: (day: PeriodSummary) => number) =>
    worked.reduce((total, day) => total + read(day), 0);
  return {
    ...toYield(
      sum((day) => day.hoursWorked),
      sum((day) => day.ordersCount),
      sum((day) => day.deliveryPay - day.tips)
    ),
    key,
    label,
    detail: `${worked.length} jours`,
  };
}

export function findExtremes<T extends Moment>(
  moments: T[],
  metric: Metric
): { best: T; worst: T } | null {
  if (moments.length < 2) return null;
  const sorted = [...moments].sort((a, b) => b[metric] - a[metric]);
  return { best: sorted[0], worst: sorted[sorted.length - 1] };
}

/** The yield reached on nine days out of ten. */
export function getUsualMinimum(days: Moment[]): number | null {
  if (days.length < 10) return null;
  const sorted = days.map((day) => day.payPerHour).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.1)];
}
