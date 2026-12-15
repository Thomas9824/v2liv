import type { ExtractedCourse } from './screenshotImport';

/** Pay of a run: a fixed amount per order, plus a rate per kilometre doubled on weekends. */
const PER_ORDER = 1;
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

function isPublicHoliday(date: Date): boolean {
  const fixed = ['1/1', '1/5', '8/5', '14/7', '15/8', '1/11', '11/11', '25/12'];
  if (fixed.includes(`${date.getDate()}/${date.getMonth() + 1}`)) return true;
  const easter = getEaster(date.getFullYear());
  // Easter Monday, Ascension and Whit Monday.
  return [1, 39, 50].some(
    (days) =>
      new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + days).getTime() ===
      date.getTime()
  );
}

/** Invoices pay public holidays at the weekend rate. Friday counts as the weekend, lunch included. */
function isWeekend(date: string): boolean {
  const match = date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const parsed = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  const day = parsed.getDay();
  return day === 0 || day >= 5 || isPublicHoliday(parsed);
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
  pay: PayDetails;
}): number {
  const { gain, distanceKm, type, date, pay } = run;
  const extra = gain - pay.tip - ORDER_COUNT[type] * PER_ORDER - distanceKm * PER_KM;
  const announced = pay.bonus + pay.bonusPerKm * distanceKm;
  if (announced > 0) return toCents(announced);
  const unexplained = extra - (isWeekend(date) ? distanceKm * PER_KM : 0);
  return unexplained > TOLERANCE ? toCents(unexplained) : 0;
}
