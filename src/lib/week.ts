import type { DeliveryRun, PlanningEntry } from '../types/database';
import { HOURLY_BASE_RATE, getDayKey, getISOWeekInfo, parseFrenchDate } from './analytics';
import { buildRateParts } from './insights';
import { isSplitFriday } from './pay';
import { getShiftDayType } from './planningDuration';

export interface ShiftRates {
  weekday: number;
  weekend: number;
  /** A planned Friday does not say if it is lunch or dinner: the average of the past ones. */
  friday: number;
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

/**
 * Average pay of one hour, by rate: only the days with imported deliveries count. Friday lunch is
 * a weekday and Friday evening the weekend.
 */
export function getShiftRates(runs: DeliveryRun[], planning: PlanningEntry[]): ShiftRates {
  const payByDate = new Map<string, number>();
  for (const run of runs) payByDate.set(run.date, (payByDate.get(run.date) ?? 0) + run.gainReal);

  const totals = {
    weekday: { hours: 0, pay: 0 },
    weekend: { hours: 0, pay: 0 },
    friday: { hours: 0, pay: 0 },
  };
  const add = (total: { hours: number; pay: number }, hours: number, deliveries: number) => {
    total.hours += hours;
    total.pay += hours * HOURLY_BASE_RATE + deliveries;
  };
  for (const part of buildRateParts(runs, planning)) add(totals[part.rate], part.hours, part.deliveryPay);
  const fridayHours = new Map<string, number>();
  for (const shift of planning) {
    if (!payByDate.has(shift.Date) || !isFridayShift(shift)) continue;
    fridayHours.set(shift.Date, (fridayHours.get(shift.Date) ?? 0) + Number(shift.Heure ?? 0));
  }
  for (const [date, hours] of fridayHours) add(totals.friday, hours, payByDate.get(date) ?? 0);

  const rate = ({ hours, pay }: { hours: number; pay: number }, fallback = HOURLY_BASE_RATE) =>
    hours > 0 ? pay / hours : fallback;
  const weekend = rate(totals.weekend);
  return { weekday: rate(totals.weekday), weekend, friday: rate(totals.friday, weekend) };
}

function isFridayShift(shift: PlanningEntry): boolean {
  const date = parseFrenchDate(shift.Date);
  return date !== null && isSplitFriday(date);
}

/** What a planned shift should bring, at the usual rate of its day. */
export function estimateShift(shift: PlanningEntry, rates: ShiftRates): number {
  const rate = isFridayShift(shift)
    ? rates.friday
    : rates[getShiftDayType(shift.Date) === 'Week-End' ? 'weekend' : 'weekday'];
  return Number(shift.Heure ?? 0) * rate;
}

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
