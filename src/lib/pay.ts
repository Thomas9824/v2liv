import type { ExtractedCourse } from './screenshotImport';

/** Pay of a run: a fixed amount per order, plus a rate per kilometre doubled on weekends. */
export const PER_ORDER = 1;
const PER_KM = 0.7;
/** Displayed distances are rounded: cents cannot always match. */
const TOLERANCE = 0.04;

export interface PayDetails {
  /** Tip of the whole run, included in its gain. */
  tip: number;
  /** Fixed bonus of the whole run, included in its gain. */
  bonus: number;
  /** Event bonus: an extra rate for each kilometre, not a fixed amount. */
  bonusPerKm: number;
}

/** Collection fee kept on each tip: customers give whole euros, 2 € is paid 1.78 €. */
const TIP_FEE = 0.22;

export const ORDER_COUNT = { Simple: 1, Double: 2, Triple: 3 } as const;

const toCents = (value: number) => Math.round(value * 100) / 100;

/** Reads "(dont 4.78 € de pourboire)", "(dont 0.70 € d'évènement)" and "(dont bonus 3.50 €)". */
export function parsePayDetails(lines: string[]): PayDetails {
  const details: PayDetails = { tip: 0, bonus: 0, bonusPerKm: 0 };
  const text = lines.join(' ').replace(/\s+/g, ' ');
  for (const [, before, units, cents, after] of text.matchAll(
    /[([]\s?d[ao]nt (bonus |prime )?(\d{1,3})[.,](\d{2}) ?€?([^)(]*)/gi
  )) {
    const amount = Number(`${units}.${cents}`);
    if (/pourboire/i.test(after)) details.tip += amount;
    else if (/v[èéeê]nement/i.test(after)) details.bonusPerKm += amount;
    else if (before || /bonus|prime/i.test(after)) details.bonus += amount;
  }
  return details;
}

/** Whether a line under the total was understood. */
export function hasPayDetail(line: string): boolean {
  const { tip, bonus, bonusPerKm } = parsePayDetails([line]);
  return tip + bonus + bonusPerKm > 0;
}

/** A run can hold one tip per order, each with its own fee: 2.56 € is 3 € minus two fees. */
export function isPlausibleTip(tip: number, orderCount: number): boolean {
  if (tip === 0) return true;
  for (let tips = 1; tips <= orderCount; tips += 1) {
    const given = Math.round(tip * 100) + tips * Math.round(TIP_FEE * 100);
    if (given % 100 === 0 && given >= tips * 100) return true;
  }
  return false;
}

export type PayIssue = 'tip' | 'total';

/**
 * Compares the amounts of a card with the way runs are paid. The day does not matter:
 * both kilometre rates are accepted, as public holidays are paid like weekends.
 */
export function findPayIssue(run: {
  gain: number;
  distanceKm: number;
  orderCount: number;
  pay: PayDetails;
}): PayIssue | null {
  const { gain, distanceKm, orderCount, pay } = run;
  if (!isPlausibleTip(pay.tip, orderCount)) return 'tip';
  const kilometres =
    gain - pay.tip - pay.bonus - pay.bonusPerKm * distanceKm - orderCount * PER_ORDER;
  const matches = [PER_KM, 2 * PER_KM].some(
    (rate) => Math.abs(kilometres - rate * distanceKm) <= TOLERANCE
  );
  return matches ? null : 'total';
}

/** Day and month of Easter Sunday (Gregorian computus). */
function getEaster(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return new Date(year, Math.floor(f / 31) - 1, (f % 31) + 1);
}

const FIXED_HOLIDAYS: Record<string, string> = {
  '1/1': 'Jour de l’an',
  '1/5': 'Fête du Travail',
  '8/5': 'Victoire de 1945',
  '14/7': 'Fête nationale',
  '15/8': 'Assomption',
  '1/11': 'Toussaint',
  '11/11': 'Armistice',
  '25/12': 'Noël',
};
/** Days after Easter Sunday. */
const EASTER_HOLIDAYS: [number, string][] = [
  [1, 'Lundi de Pâques'],
  [39, 'Ascension'],
  [50, 'Lundi de Pentecôte'],
];

/** Name of the French public holiday, or null on any other day. */
export function getHolidayName(date: Date): string | null {
  const fixed = FIXED_HOLIDAYS[`${date.getDate()}/${date.getMonth() + 1}`];
  if (fixed) return fixed;
  const easter = getEaster(date.getFullYear());
  const moving = EASTER_HOLIDAYS.find(([days]) => {
    const holiday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + days);
    return holiday.getMonth() === date.getMonth() && holiday.getDate() === date.getDate();
  });
  return moving?.[1] ?? null;
}

export type DayType = 'Semaine' | 'Week-End';

/**
 * Type of a whole day, as shown in the planning. Public holidays count as the weekend. Friday
 * does too, but its lunch is paid like a weekday: see `isSplitFriday`.
 */
export function getDayType(date: Date): DayType {
  const day = date.getDay();
  return day === 0 || day >= 5 || getHolidayName(date) !== null ? 'Week-End' : 'Semaine';
}

/** On Fridays the weekend rate starts in the evening, at 18:00. */
export const EVENING_START = 18 * 60;

/** A Friday paid in two parts. On a public holiday, the whole day has the weekend rate. */
export const isSplitFriday = (date: Date): boolean =>
  date.getDay() === 5 && getHolidayName(date) === null;

/** Whether a run has the weekend rate. A Friday run without its time gets the benefit of the doubt. */
export function hasWeekendRate(date: string, time: string | null | undefined): boolean {
  const match = date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const day = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  if (!isSplitFriday(day)) return getDayType(day) === 'Week-End';
  const hour = time?.match(/^(\d{1,2}):\d{2}/);
  return !hour || Number(hour[1]) * 60 >= EVENING_START;
}

/**
 * Bonus of a whole run: what the card announces, or what exceeds the usual rate of
 * the day when the card only shows a higher total.
 */
export function getRunBonus(run: {
  gain: number;
  distanceKm: number;
  type: ExtractedCourse['type'];
  date: string;
  /** "HH:MM" of the delivery, when the card shows it. */
  time?: string | null;
  pay: PayDetails;
}): number {
  const { gain, distanceKm, type, date, time, pay } = run;
  const extra = gain - pay.tip - ORDER_COUNT[type] * PER_ORDER - distanceKm * PER_KM;
  const announced = pay.bonus + pay.bonusPerKm * distanceKm;
  if (announced > 0) return toCents(announced);
  const unexplained = extra - (hasWeekendRate(date, time) ? distanceKm * PER_KM : 0);
  return unexplained > TOLERANCE ? toCents(unexplained) : 0;
}
