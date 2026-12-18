import type { Repair, TaxProfile } from '../types/database';
import { formatMonthKeyLabel, getISOWeekInfo, getMonthKey } from './analytics';

/**
 * Rates of 2026, in percent of the turnover.
 * https://entreprendre.service-public.gouv.fr/vosdroits/F36232 (contributions)
 * https://entreprendre.service-public.gouv.fr/vosdroits/F23267 (income tax)
 * https://entreprendre.service-public.gouv.fr/vosdroits/F11677 (Acre)
 */
export const RATES_YEAR = 2026;

interface Regime {
  label: string;
  social: number;
  /** "Contribution à la formation professionnelle", never reduced. */
  training: number;
  /** "Versement libératoire": income tax paid with the contributions. */
  flatTax: number;
  /** Share of the turnover that is taxed without the flat tax. */
  taxable: number;
}

export const REGIMES: Record<Exclude<TaxProfile['regime'], 'autre'>, Regime> = {
  bic_commercial: { label: 'Micro-entreprise, commerçant', social: 21.2, training: 0.1, flatTax: 1.7, taxable: 0.5 },
  bic_artisan: { label: 'Micro-entreprise, artisan', social: 21.2, training: 0.3, flatTax: 1.7, taxable: 0.5 },
  bnc: { label: 'Micro-entreprise, profession libérale', social: 25.6, training: 0.2, flatTax: 2.2, taxable: 0.66 },
};

export const getRegimeLabel = (regime: TaxProfile['regime']) =>
  regime === 'autre' ? 'Autre régime' : REGIMES[regime].label;

const ACRE_REFORM = '2026-07-01';

const monthIndex = (year: number, month: number) => year * 12 + month;
const keyToIndex = (monthKey: string) => {
  const [year, month] = monthKey.split('-').map(Number);
  return monthIndex(year, month - 1);
};
const indexToDate = (index: number) => new Date(Math.floor(index / 12), index % 12, 1);

/** The Acre stops at the end of the third full quarter after the one of the start: 12 months from its first day. */
function getAcreEnd(start: string): number {
  const index = keyToIndex(start.slice(0, 7));
  return index - (index % 3) + 12;
}

/** First day without the Acre, or null when the courier does not have it. */
export const getAcreEndDate = ({ acre, debut_activite }: TaxProfile): Date | null =>
  acre && debut_activite ? indexToDate(getAcreEnd(debut_activite)) : null;

export interface Rates {
  social: number;
  training: number;
  tax: number;
  acre: boolean;
}

/** Percentages applied to the turnover of a month. */
export function getRates(profile: TaxProfile, monthKey: string): Rates {
  if (profile.regime === 'autre') {
    return { social: Number(profile.taux_autre ?? 0), training: 0, tax: 0, acre: false };
  }
  const regime = REGIMES[profile.regime];
  const start = profile.debut_activite;
  const acre = profile.acre && start !== null && keyToIndex(monthKey) < getAcreEnd(start);
  const share = !acre ? 1 : start < ACRE_REFORM ? 0.5 : 0.75;
  return {
    social: Math.round(regime.social * share * 10) / 10,
    training: regime.training,
    tax: profile.impot === 'liberatoire' ? regime.flatTax : Number(profile.impot) * regime.taxable,
    acre,
  };
}

const toCents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export interface NetResult {
  turnover: number;
  /** Social contributions and training. */
  contributions: number;
  tax: number;
  /** What the Urssaf takes: the income tax is in it only with the "versement libératoire". */
  urssaf: number;
  afterUrssaf: number;
  repairs: number;
  net: number;
}

/** The rates can change within a period, so each month is counted with its own. */
export function computeNet(
  profile: TaxProfile,
  months: string[],
  turnoverByMonth: Map<string, number>,
  repairs: Repair[] = []
): NetResult {
  let turnover = 0;
  let contributions = 0;
  let tax = 0;
  for (const month of months) {
    const amount = turnoverByMonth.get(month) ?? 0;
    const rates = getRates(profile, month);
    turnover += amount;
    contributions += (amount * (rates.social + rates.training)) / 100;
    tax += (amount * rates.tax) / 100;
  }
  turnover = toCents(turnover);
  contributions = toCents(contributions);
  tax = toCents(tax);
  const spent = toCents(getRepairsIn(repairs, months).reduce((sum, { montant }) => sum + Number(montant), 0));
  const urssaf = toCents(contributions + (profile.impot === 'liberatoire' ? tax : 0));
  return {
    turnover,
    contributions,
    tax,
    urssaf,
    afterUrssaf: toCents(turnover - urssaf),
    repairs: spent,
    net: toCents(turnover - contributions - tax - spent),
  };
}

/** Latest first. */
export const getRepairsIn = (repairs: Repair[], months: string[]): Repair[] =>
  repairs
    .filter(({ date }) => months.includes(date.slice(0, 7)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

/**
 * A week of work, from Monday to Sunday, is paid on the second Monday after it: the week of
 * 7 December is paid on the 21st. The Urssaf wants the money on the date it is received.
 */
const PAYMENT_DELAY_DAYS = 14;

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const getPaymentDate = (worked: Date): Date =>
  addDays(getISOWeekInfo(worked).monday, PAYMENT_DELAY_DAYS);

/** What was earned each day, grouped by the month it is received in. */
export function getReceivedByMonth(days: { startDate: Date; totalPay: number }[]): Map<string, number> {
  const received = new Map<string, number>();
  for (const { startDate, totalPay } of days) {
    const month = getMonthKey(getPaymentDate(startDate));
    received.set(month, (received.get(month) ?? 0) + totalPay);
  }
  return received;
}

/** First and last day of the weeks paid during these months. */
export function getWorkSpan(months: string[]): { from: Date; to: Date } {
  const first = indexToDate(keyToIndex(months[0]));
  const last = addDays(indexToDate(keyToIndex(months[months.length - 1]) + 1), -1);
  const firstMonday = addDays(first, (8 - first.getDay()) % 7);
  const lastMonday = addDays(last, -((last.getDay() + 6) % 7));
  return {
    from: addDays(firstMonday, -PAYMENT_DELAY_DAYS),
    to: addDays(lastMonday, 6 - PAYMENT_DELAY_DAYS),
  };
}

export type NetPeriodKind = 'month' | 'quarter' | 'year';

const LENGTHS: Record<NetPeriodKind, number> = { month: 1, quarter: 3, year: 12 };

export interface NetPeriod {
  label: string;
  months: string[];
}

/** The period around a date, or `offset` periods away from it. */
export function getNetPeriod(kind: NetPeriodKind, date: Date, offset = 0): NetPeriod {
  const length = LENGTHS[kind];
  const index = monthIndex(date.getFullYear(), date.getMonth());
  const first = index - (index % length) + offset * length;
  const months = Array.from({ length }, (_, step) => getMonthKey(indexToDate(first + step)));
  const year = Math.floor(first / 12);
  if (kind === 'month') return { label: formatMonthKeyLabel(months[0]), months };
  if (kind === 'year') return { label: String(year), months };
  const quarter = (first % 12) / 3 + 1;
  return { label: `${quarter === 1 ? '1er' : `${quarter}e`} trimestre ${year}`, months };
}

export interface Declaration extends NetPeriod {
  deadline: Date;
  /** Still running: its amount will grow. */
  ongoing: boolean;
}

/** The next turnover to declare. Both rhythms leave until the end of the month that follows. */
export function getNextDeclaration(profile: TaxProfile, today: Date): Declaration {
  const kind = profile.frequence === 'mensuelle' ? 'month' : 'quarter';
  const withDeadline = (offset: number) => {
    const period = getNetPeriod(kind, today, offset);
    const last = keyToIndex(period.months[period.months.length - 1]);
    const after = indexToDate(last + 2);
    return { ...period, deadline: new Date(after.getFullYear(), after.getMonth(), 0) };
  };
  const previous = withDeadline(-1);
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return day <= previous.deadline
    ? { ...previous, ongoing: false }
    : { ...withDeadline(0), ongoing: true };
}

/** Reads "45", "45,9" or "1 045,90". */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[\s€]/g, '').replace(',', '.');
  return /^\d{1,6}(\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
}
