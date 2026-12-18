import type { PlanningEntry } from '../types/database';
import { getDayKey, parseFrenchDate } from './analytics';
import { getDayType, type DayType } from './pay';

const MAX_PLANNING_DURATION_MINUTES = 12 * 60;

export function getPlanningDuration(
  hours: string,
  minutes: string
): { minutes: number; decimalHours: number } | null {
  if (!/^\d+$/.test(hours) || !/^\d+$/.test(minutes)) return null;

  const parsedHours = Number(hours);
  const parsedMinutes = Number(minutes);
  if (
    parsedHours > 12 ||
    parsedMinutes > 55 ||
    parsedMinutes % 5 !== 0 ||
    (parsedHours === 12 && parsedMinutes !== 0)
  ) {
    return null;
  }

  const totalMinutes = parsedHours * 60 + parsedMinutes;
  if (totalMinutes <= 0 || totalMinutes > MAX_PLANNING_DURATION_MINUTES) {
    return null;
  }

  return {
    minutes: totalMinutes,
    decimalHours: totalMinutes / 60,
  };
}

export function getPlanningDurationParts(decimalHours: number): {
  hours: string;
  minutes: string;
} {
  const roundedMinutes = Number.isFinite(decimalHours)
    ? Math.round((decimalHours * 60) / 5) * 5
    : 0;
  const totalMinutes = Math.min(
    MAX_PLANNING_DURATION_MINUTES,
    Math.max(0, roundedMinutes)
  );

  return {
    hours: String(Math.floor(totalMinutes / 60)),
    minutes: String(totalMinutes % 60),
  };
}

/** A day holds one shift, with all its hours: the captures are imported by whole days. */
export function findShiftOn(
  planning: PlanningEntry[],
  date: string,
  exceptId?: number
): PlanningEntry | null {
  const wanted = parseFrenchDate(date);
  if (!wanted) return null;
  const key = getDayKey(wanted);
  return (
    planning.find((entry) => {
      const day = entry.id === exceptId ? null : parseFrenchDate(entry.Date);
      return day !== null && getDayKey(day) === key;
    }) ?? null
  );
}

/** The database refuses a second shift too, for instance when another device has just added one. */
export const isDuplicateShiftError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';

/** Type of a "JJ/MM/AAAA" day, saved with each shift. Nobody chooses it: the date decides. */
export function getShiftDayType(date: string): DayType {
  const parsed = parseFrenchDate(date);
  return parsed ? getDayType(parsed) : 'Semaine';
}

/** Older shifts were typed by hand, with Fridays and holidays as weekdays. */
export const withDayType = (entry: PlanningEntry): PlanningEntry => ({
  ...entry,
  TYPE: getShiftDayType(entry.Date),
});
