import type { PeriodSummary } from '../types/database';

/**
 * This month against the same days of the previous one, in percent: a month under way compared
 * with a whole month would always look bad. Null when there is nothing to compare with.
 */
export function getMonthToDateChange(
  days: Pick<PeriodSummary, 'startDate' | 'totalPay'>[],
  now = new Date()
): number | null {
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const sumUntilToday = (month: Date) =>
    days.reduce(
      (total, { startDate, totalPay }) =>
        startDate.getFullYear() === month.getFullYear() &&
        startDate.getMonth() === month.getMonth() &&
        startDate.getDate() <= now.getDate()
          ? total + totalPay
          : total,
      0
    );
  const before = sumUntilToday(previous);
  return before > 0 ? (sumUntilToday(now) / before - 1) * 100 : null;
}

const SMALL_WORDS = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'et', 'a', 'à']);

/** Two letters that stand for a restaurant: "Le Petit Bao" reads PB. */
export function getInitials(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const main = words.filter((word) => !SMALL_WORDS.has(word.toLowerCase()));
  const [first = '', second] = main.length > 0 ? main : words;
  return (second ? first[0] + second[0] : first.slice(0, 2)).toUpperCase();
}
