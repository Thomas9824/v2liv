import type { DeliveryRun, PlanningEntry } from '../types/database';
import { HOURLY_BASE_RATE, getDayKey, getISOWeekInfo, parseFrenchDate } from './analytics';

export interface ShiftRates {
  weekday: number;
  weekend: number;
}

/**
 * - `done`: deliveries were imported for this day
 * - `planned`: hours to come, today included
 * - `missing`: hours worked according to the planning, but no delivery imported
 * - `off`: nothing
 */
export type DayStatus = 'done' | 'planned' | 'missing' | 'off';

export interface WeekDay {
  key: string;
  date: Date;
  isToday: boolean;
  status: DayStatus;
  /** Base and deliveries of an imported day. */
  earned: number;
  /** Estimate for planned hours. */
  expected: number;
  hours: number;
  orders: number;
}

export interface WeekOverview {
  key: string;
  weekNumber: number;
  monday: Date;
  sunday: Date;
  days: WeekDay[];
  earned: number;
  /** What is earned, plus the estimate for the hours still planned. */
  forecast: number;
  hoursDone: number;
  hoursPlanned: number;
  orders: number;
  missingDays: number;
}

/** 6.42 reads as 6 h 25. */
export function formatDuration(hours: number): string {
  const minutes = Math.round(hours * 60);
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest > 0 ? ` ${String(rest).padStart(2, '0')}` : ''}`;
}

const isWeekendShift = (shift: PlanningEntry) => shift.TYPE.toLowerCase().includes('week');

/** Average pay of one hour, by type of shift: only the days with imported deliveries count. */
export function getShiftRates(runs: DeliveryRun[], planning: PlanningEntry[]): ShiftRates {
  const payByDate = new Map<string, number>();
  for (const run of runs) payByDate.set(run.date, (payByDate.get(run.date) ?? 0) + run.gainReal);

  const totals = { weekday: { hours: 0, pay: 0 }, weekend: { hours: 0, pay: 0 } };
  for (const shift of planning) {
    const deliveries = payByDate.get(shift.Date);
    if (deliveries === undefined) continue;
    const total = totals[isWeekendShift(shift) ? 'weekend' : 'weekday'];
    const hours = Number(shift.Heure ?? 0);
    total.hours += hours;
    total.pay += hours * HOURLY_BASE_RATE + deliveries;
  }
  const rate = ({ hours, pay }: { hours: number; pay: number }) =>
    hours > 0 ? pay / hours : HOURLY_BASE_RATE;
  return { weekday: rate(totals.weekday), weekend: rate(totals.weekend) };
}

/** What a planned shift should bring, at the usual rate of its type. */
export const estimateShift = (shift: PlanningEntry, rates: ShiftRates) =>
  Number(shift.Heure ?? 0) * rates[isWeekendShift(shift) ? 'weekend' : 'weekday'];

export function buildWeek(
  runs: DeliveryRun[],
  planning: PlanningEntry[],
  rates: ShiftRates,
  date: Date,
  now = new Date()
): WeekOverview {
  const { key, weekNumber, monday, sunday } = getISOWeekInfo(date);
  const todayKey = getDayKey(now);
  const days = Array.from({ length: 7 }, (_, index): WeekDay => {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
    const dayKey = getDayKey(day);
    return {
      key: dayKey,
      date: day,
      isToday: dayKey === todayKey,
      status: 'off',
      earned: 0,
      expected: 0,
      hours: 0,
      orders: 0,
    };
  });
  const byKey = new Map(days.map((day) => [day.key, day]));

  for (const run of runs) {
    const day = byKey.get(getDayKey(run.parsedDate));
    if (!day) continue;
    day.status = 'done';
    day.earned += run.gainReal;
    day.orders += run.orderCount;
  }
  for (const shift of planning) {
    const shiftDate = parseFrenchDate(shift.Date);
    const day = shiftDate && byKey.get(getDayKey(shiftDate));
    if (!day) continue;
    const hours = Number(shift.Heure ?? 0);
    day.hours += hours;
    if (day.status === 'done') {
      day.earned += hours * HOURLY_BASE_RATE;
    } else if (day.key >= todayKey) {
      day.status = 'planned';
      day.expected += estimateShift(shift, rates);
    } else {
      day.status = 'missing';
    }
  }

  const sum = (pick: (day: WeekDay) => number) => days.reduce((total, day) => total + pick(day), 0);
  const earned = sum((day) => day.earned);
  return {
    key,
    weekNumber,
    monday,
    sunday,
    days,
    earned,
    forecast: earned + sum((day) => day.expected),
    hoursDone: sum((day) => (day.status === 'done' ? day.hours : 0)),
    hoursPlanned: sum((day) => (day.status === 'planned' ? day.hours : 0)),
    orders: sum((day) => day.orders),
    missingDays: days.filter((day) => day.status === 'missing').length,
  };
}

/** Mondays of the first and last weeks that hold something, the current one included. */
export function getWeekBounds(
  runs: DeliveryRun[],
  planning: PlanningEntry[],
  now = new Date()
): { first: Date; last: Date } {
  let first = now;
  let last = now;
  const dates = [
    ...runs.map((run) => run.parsedDate),
    ...planning.map((shift) => parseFrenchDate(shift.Date)),
  ];
  for (const date of dates) {
    if (!date) continue;
    if (date < first) first = date;
    if (date > last) last = date;
  }
  return { first: getISOWeekInfo(first).monday, last: getISOWeekInfo(last).monday };
}
