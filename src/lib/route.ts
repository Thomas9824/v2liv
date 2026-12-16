import {
  dayPeriod,
  monthPeriod,
  weekPeriod,
  yearPeriod,
  type Period,
} from './search';
import { getDayKey, getISOWeekInfo, getMonthKey } from './analytics';

/** The address of a page: `#/courses?q=sushi&periode=2026-W50`. Filters live there, so that the back button keeps them. */
export type RouteParams = Record<string, string | null | undefined>;

export function splitHash(hash: string): { path: string[]; params: URLSearchParams } {
  const [path, search = ''] = hash.replace(/^#?\/?/, '').split('?');
  return { path: path.split('/').filter(Boolean), params: new URLSearchParams(search) };
}

export function buildHash(path: string, params: RouteParams = {}): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value) search.set(name, value);
  }
  const text = search.toString();
  return `#/${path}${text ? `?${text}` : ''}`;
}

/** Same address with one filter changed. */
export function withParam(hash: string, name: string, value: string): string {
  const { path, params } = splitHash(hash);
  return buildHash(path.join('/'), { ...Object.fromEntries(params), [name]: value });
}

export function serializePeriod(period: Period): string {
  if (period.kind === 'day') return getDayKey(period.from);
  if (period.kind === 'week') return getISOWeekInfo(period.from).key;
  if (period.kind === 'month') return getMonthKey(period.from);
  if (period.kind === 'year') return String(period.from.getFullYear());
  return `${getDayKey(period.from)}..${getDayKey(period.to)}`;
}

function parseDay(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** Null for anything that is not a period: an address can be typed by hand. */
export function parsePeriod(text: string | null): Period | null {
  if (!text) return null;
  const day = parseDay(text);
  if (day) return dayPeriod(day);

  const week = /^(\d{4})-W(\d{2})$/.exec(text);
  if (week) {
    const period = weekPeriod(new Date(Number(week[1]), 0, 4 + (Number(week[2]) - 1) * 7));
    return serializePeriod(period) === text ? period : null;
  }
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(text);
  if (month) return monthPeriod(Number(month[1]), Number(month[2]) - 1);
  if (/^\d{4}$/.test(text)) return yearPeriod(Number(text));

  const [from, to] = text.split('..').map(parseDay);
  if (!from || !to || from > to) return null;
  const format = (date: Date) => date.toLocaleDateString('fr-FR');
  return { kind: 'range', from, to, label: `${format(from)} – ${format(to)}`, query: '' };
}

const ADDRESS_SEPARATOR = '|';

/** One place may be written in several ways on the orders: the filter keeps them all. */
export const joinAddresses = (addresses: string[]) => addresses.join(ADDRESS_SEPARATOR);

export const splitAddresses = (text: string) => text.split(ADDRESS_SEPARATOR).filter(Boolean);
