import type { DeliveryRun, PlanningEntry } from '../types/database';
import {
  ADJUSTMENT_TYPE,
  HOURLY_BASE_RATE,
  WEEKDAYS_ORDERED,
  aggregateRestaurants,
  buildPeriodSummaries,
  getDayKey,
  getISOWeekInfo,
  parseFrenchDate,
} from './analytics';
import {
  MIN_SERVICES,
  buildServiceGrid,
  buildShiftMoments,
  buildWeekdayMoments,
  buildWorkedDays,
  findExtremes,
  mergeMoments,
  selectPeriods,
} from './insights';
import { DAY_GROUPS } from './shifts';

export interface Period {
  kind: 'day' | 'week' | 'month' | 'year' | 'range';
  from: Date;
  /** Last day, included. */
  to: Date;
  label: string;
  /** Text that leads back to this period. */
  query: string;
}

export type SearchMetric =
  | 'total'
  | 'tips'
  | 'bonuses'
  | 'hours'
  | 'orders'
  | 'distance'
  | 'hourlyRate'
  | 'euroPerKm';

export interface ParsedQuery {
  period: Period | null;
  metric: SearchMetric | null;
  /** What is neither a date nor a figure: a restaurant, a code, an address. */
  words: string[];
}

const MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
];
const MONTH_LABELS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTH_PATTERN =
  'janv(?:ier)?|fevr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?';

const METRICS: [SearchMetric, RegExp][] = [
  ['hourlyRate', /\b(taux horaires?|par heure|rendements?|€ ?\/ ?h)(?=\s|$)/],
  ['euroPerKm', /(€ ?\/ ?km|\bpar km\b)/],
  ['tips', /\b(pourboires?|tips?)\b/],
  ['bonuses', /\b(primes?|bonus)\b/],
  ['hours', /\b(heures?|temps)\b/],
  ['orders', /\b(commandes?|cmd|courses|livraisons?|trajets?)\b/],
  ['distance', /\b(distances?|km|kilometres?)\b/],
  ['total', /\b(revenus?|gains?|total|combien|argent|salaire)\b/],
];
const FILLERS = new Set(['de', 'du', 'des', 'le', 'la', 'les', 'en', 'au', 'a', 'mes', 'mon', 'ma', 'd', 'l', 'pour', 'sur', 'dans', 'et']);

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export function dayPeriod(date: Date): Period {
  const label = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return {
    kind: 'day',
    from: date,
    to: date,
    label: label[0].toUpperCase() + label.slice(1),
    query: date.toLocaleDateString('fr-FR'),
  };
}

export function weekPeriod(date: Date): Period {
  const { weekNumber, isoYear, monday, sunday } = getISOWeekInfo(date);
  const format = (day: Date) =>
    day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return {
    kind: 'week',
    from: monday,
    to: sunday,
    label: `Semaine ${weekNumber} · ${format(monday)} – ${format(sunday)} ${sunday.getFullYear()}`,
    query: `semaine ${weekNumber} ${isoYear}`,
  };
}

export function monthPeriod(year: number, month: number): Period {
  const from = new Date(year, month, 1);
  const label = `${MONTH_LABELS[from.getMonth()]} ${from.getFullYear()}`;
  return {
    kind: 'month',
    from,
    to: new Date(year, month + 1, 0),
    label,
    query: label.toLowerCase(),
  };
}

export function yearPeriod(year: number): Period {
  return {
    kind: 'year',
    from: new Date(year, 0, 1),
    to: new Date(year, 11, 31),
    label: `Année ${year}`,
    query: String(year),
  };
}

/** The period just before or after. */
export function shiftPeriod(period: Period, step: 1 | -1): Period | null {
  const { kind, from } = period;
  if (kind === 'day') return dayPeriod(addDays(from, step));
  if (kind === 'week') return weekPeriod(addDays(from, 7 * step));
  if (kind === 'month') return monthPeriod(from.getFullYear(), from.getMonth() + step);
  if (kind === 'year') return yearPeriod(from.getFullYear() + step);
  return null;
}

function validDay(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  return date.getMonth() === month && date.getDate() === day ? date : null;
}

const readYear = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text));
const readMonth = (text: string) => MONTHS.findIndex((month) => month.startsWith(text.slice(0, 4)));

/** Without a year, the planning reaches a few weeks ahead; beyond, it is last year's date. */
function guessYear(today: Date, build: (year: number) => Date | null): Date | null {
  const date = build(today.getFullYear());
  return date && date > addDays(today, 45) ? build(today.getFullYear() - 1) : date;
}

type Rule = [RegExp, (match: RegExpMatchArray, today: Date) => Period | null];

const RULES: Rule[] = [
  [/\baujourd ?hui\b/, (_, today) => dayPeriod(today)],
  [/\bavant[ -]?hier\b/, (_, today) => dayPeriod(addDays(today, -2))],
  [/\bhier\b/, (_, today) => dayPeriod(addDays(today, -1))],
  [/\bdemain\b/, (_, today) => dayPeriod(addDays(today, 1))],
  [/\bcette semaine\b/, (_, today) => weekPeriod(today)],
  [/\bsemaine (?:derniere|passee)\b/, (_, today) => weekPeriod(addDays(today, -7))],
  [/\bce mois(?:[ -]ci)?\b/, (_, today) => monthPeriod(today.getFullYear(), today.getMonth())],
  [/\bmois (?:dernier|passe)\b/, (_, today) => monthPeriod(today.getFullYear(), today.getMonth() - 1)],
  [/\bcette annee\b/, (_, today) => yearPeriod(today.getFullYear())],
  [/\bannee (?:derniere|passee)\b/, (_, today) => yearPeriod(today.getFullYear() - 1)],
  [
    /\b(\d{1,3}) (?:derniers )?jours\b/,
    ([, count], today) =>
      Number(count) > 0
        ? {
            kind: 'range',
            from: addDays(today, 1 - Number(count)),
            to: today,
            label: `${Number(count)} derniers jours`,
            query: `${Number(count)} derniers jours`,
          }
        : null,
  ],
  [
    /\b(\d{4})-(\d{2})-(\d{2})\b/,
    ([, year, month, day]) => {
      const date = validDay(Number(year), Number(month) - 1, Number(day));
      return date && dayPeriod(date);
    },
  ],
  [
    /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})\b/,
    ([, day, month, year]) => {
      const date = validDay(readYear(year), Number(month) - 1, Number(day));
      return date && dayPeriod(date);
    },
  ],
  [
    /\b(\d{1,2})\/(\d{4})\b/,
    ([, month, year]) =>
      Number(month) >= 1 && Number(month) <= 12 ? monthPeriod(Number(year), Number(month) - 1) : null,
  ],
  [
    /\b(\d{1,2})\/(\d{1,2})\b/,
    ([, day, month], today) => {
      const date = guessYear(today, (year) => validDay(year, Number(month) - 1, Number(day)));
      return date && dayPeriod(date);
    },
  ],
  [
    new RegExp(`\\b(\\d{1,2})(?:er)? (${MONTH_PATTERN})\\b(?: (\\d{4}))?`),
    ([, day, month, year], today) => {
      const build = (value: number) => validDay(value, readMonth(month), Number(day));
      const date = year ? build(Number(year)) : guessYear(today, build);
      return date && dayPeriod(date);
    },
  ],
  [
    new RegExp(`\\b(${MONTH_PATTERN})\\b(?: (\\d{4}))?`),
    ([, name, year], today) => {
      const month = readMonth(name);
      if (year) return monthPeriod(Number(year), month);
      const late = month > today.getMonth() + 1;
      return monthPeriod(today.getFullYear() - (late ? 1 : 0), month);
    },
  ],
  [
    /\b(?:semaine |s)(\d{1,2})\b(?: (\d{4}))?/,
    ([, number, year], today) => {
      const week = Number(number);
      if (week < 1 || week > 53) return null;
      const build = (value: number) => {
        // 4 January is always in week 1.
        const period = weekPeriod(addDays(new Date(value, 0, 4), (week - 1) * 7));
        return getISOWeekInfo(period.from).weekNumber === week ? period : null;
      };
      if (year) return build(Number(year));
      const { isoYear } = getISOWeekInfo(today);
      const period = build(isoYear);
      return period && period.from > addDays(today, 45) ? build(isoYear - 1) : period;
    },
  ],
  [
    new RegExp(`\\b(${WEEKDAYS.join('|')})\\b(?: dernier)?`),
    ([, name], today) => {
      const back = (today.getDay() - WEEKDAYS.indexOf(name) + 7) % 7;
      return dayPeriod(addDays(today, -back));
    },
  ],
  [/\b(20\d{2})\b/, ([, year]) => yearPeriod(Number(year))],
];

const MODIFIERS =
  /\b(meilleure?s?|records?|pires?|plus|max(?:imum)?|top|creux|creuses?|moyen(?:ne)?s?|creneaux?)\b/;

export function parseQuery(text: string, now = new Date()): ParsedQuery {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let rest = normalizeText(text);
  let period: Period | null = null;
  let metric: SearchMetric | null = null;

  // "Meilleur vendredi" asks for a record, not for last Friday.
  const asksRecord = MODIFIERS.test(rest);
  for (const [pattern, build] of RULES) {
    const match = rest.match(pattern);
    const found = match && build(match, today);
    if (!match || !found) continue;
    if (asksRecord && found.kind === 'day' && WEEKDAYS.includes(match[1])) continue;
    period = found;
    rest = rest.replace(match[0], ' ');
    break;
  }
  for (const [name, pattern] of METRICS) {
    if (!pattern.test(rest)) continue;
    metric = name;
    rest = rest.replace(pattern, ' ');
    break;
  }
  return {
    period,
    metric,
    words: rest.split(/\s+/).filter((word) => word && !FILLERS.has(word)),
  };
}

export function isInPeriod(date: Date | null, period: Period): boolean {
  return date !== null && date >= period.from && date < addDays(period.to, 1);
}

const matchesAll = (text: string, words: string[]) => words.every((word) => text.includes(word));

export function matchRun(run: DeliveryRun, words: string[]): boolean {
  return matchesAll(
    normalizeText(
      [
        ...run.restaurants,
        ...run.codes,
        run.type,
        run.date,
        ...run.orders.map((order) => order['Adresse livraison'] ?? ''),
      ].join(' ')
    ),
    words
  );
}

export interface PeriodTotals {
  total: number;
  deliveryPay: number;
  tips: number;
  bonuses: number;
  hours: number;
  orders: number;
  runs: number;
  distance: number;
  hourlyRate: number;
  euroPerKm: number;
}

/** Same totals as the dashboard: only the hours of days with at least one run count. */
export function getTotals(runs: DeliveryRun[], shifts: PlanningEntry[]): PeriodTotals {
  const sum = (read: (run: DeliveryRun) => number) =>
    runs.reduce((total, run) => total + read(run), 0);
  const dates = new Set(runs.map((run) => run.date));
  const hours = shifts
    .filter((shift) => dates.has(shift.Date))
    .reduce((total, shift) => total + Number(shift.Heure ?? 0), 0);
  const deliveryPay = sum((run) => run.gainReal);
  const distance = sum((run) => run.distanceReal);
  const total = hours * HOURLY_BASE_RATE + deliveryPay;
  return {
    total,
    deliveryPay,
    tips: sum((run) => run.tip),
    bonuses: sum((run) => run.bonus),
    hours,
    orders: sum((run) => run.orderCount),
    runs: runs.filter((run) => run.type !== ADJUSTMENT_TYPE).length,
    distance,
    hourlyRate: hours > 0 ? total / hours : 0,
    euroPerKm: distance > 0 ? deliveryPay / distance : 0,
  };
}

export type StatUnit = 'money' | 'rate' | 'hours' | 'distance' | 'orders' | 'perKm' | 'perHour';

export interface SearchStat {
  id: string;
  label: string;
  keywords: string;
  value: number;
  unit: StatUnit;
  detail: string;
  /** New search that shows more, when there is one. */
  query?: string;
}

/** Every figure the search can answer on its own. */
export function buildStats(runs: DeliveryRun[], shifts: PlanningEntry[], now = new Date()): SearchStat[] {
  if (runs.length === 0) return [];
  const dates = new Set(runs.map((run) => run.date));
  const worked = shifts.filter((shift) => dates.has(shift.Date));
  const totals = getTotals(runs, worked);
  const days = buildPeriodSummaries(runs, worked, 'day');
  const stats: SearchStat[] = [];
  const add = (stat: Omit<SearchStat, 'keywords'> & { keywords?: string }) =>
    stats.push({ ...stat, keywords: normalizeText(`${stat.label} ${stat.keywords ?? ''}`) });

  add({ id: 'total', label: 'Revenu total', keywords: 'gain argent combien salaire', value: totals.total, unit: 'money', detail: `${days.length} jours` });
  add({ id: 'rate', label: 'Taux horaire moyen', keywords: 'gain par heure rendement', value: totals.hourlyRate, unit: 'rate', detail: 'pourboires compris' });
  const total = mergeMoments('all', '', days);
  add({ id: 'rate-no-tips', label: 'Rendement hors pourboires', keywords: 'taux horaire par heure sans', value: total.payPerHour, unit: 'rate', detail: 'base et courses' });
  add({ id: 'orders-hour', label: 'Commandes par heure', keywords: 'cadence moyenne', value: total.ordersPerHour, unit: 'perHour', detail: 'en moyenne' });
  add({ id: 'orders', label: 'Commandes livrées', keywords: 'courses livraisons nombre trajets', value: totals.orders, unit: 'orders', detail: `${totals.runs} trajets` });
  add({ id: 'hours', label: 'Heures travaillées', keywords: 'temps total', value: totals.hours, unit: 'hours', detail: `${days.length} jours` });
  add({ id: 'distance', label: 'Distance totale', keywords: 'km kilometres parcourus', value: totals.distance, unit: 'distance', detail: `${(totals.distance / Math.max(1, totals.runs)).toFixed(1).replace('.', ',')} km par trajet` });
  add({ id: 'per-km', label: 'Gain par kilomètre', keywords: '€/km par km moyen', value: totals.euroPerKm, unit: 'perKm', detail: 'courses seules' });
  add({ id: 'per-run', label: 'Gain moyen par trajet', keywords: 'course moyenne', value: totals.deliveryPay / Math.max(1, totals.runs), unit: 'money', detail: 'courses seules' });
  const tipped = runs.filter((run) => run.tip > 0);
  if (tipped.length > 0) {
    add({ id: 'tips', label: 'Pourboires', keywords: 'tips total', value: totals.tips, unit: 'money', detail: `${tipped.length} trajets` });
    const best = tipped.reduce((a, b) => (b.tip > a.tip ? b : a));
    add({ id: 'best-tip', label: 'Plus gros pourboire', keywords: 'meilleur record tip', value: best.tip, unit: 'money', detail: `${best.restaurants.join(' + ')} · ${best.date}`, query: best.date });
  }
  if (totals.bonuses > 0) {
    add({ id: 'bonuses', label: 'Primes', keywords: 'bonus total', value: totals.bonuses, unit: 'money', detail: `${new Set(runs.filter((run) => run.bonus > 0).map((run) => run.date)).size} jours` });
  }

  const toDay = (day: (typeof days)[number]) => ({
    detail: day.subLabel,
    query: dayPeriod(day.startDate).query,
  });
  const top = (read: (day: (typeof days)[number]) => number) =>
    days.reduce((a, b) => (read(b) > read(a) ? b : a));
  const bestDay = top((day) => day.totalPay);
  add({ id: 'best-day', label: 'Meilleure journée', keywords: 'meilleur jour record gain revenu', value: bestDay.totalPay, unit: 'money', ...toDay(bestDay) });
  const busiest = top((day) => day.ordersCount);
  add({ id: 'busiest-day', label: 'Journée la plus chargée', keywords: 'record commandes jour plus', value: busiest.ordersCount, unit: 'orders', ...toDay(busiest) });
  const tipDay = top((day) => day.tips);
  if (tipDay.tips > 0) add({ id: 'tip-day', label: 'Jour avec le plus de pourboires', keywords: 'record meilleur', value: tipDay.tips, unit: 'money', ...toDay(tipDay) });
  const bonusDay = top((day) => day.bonuses);
  if (bonusDay.bonuses > 0) add({ id: 'bonus-day', label: 'Jour avec le plus de primes', keywords: 'record meilleur bonus', value: bonusDay.bonuses, unit: 'money', ...toDay(bonusDay) });

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const { granularity, best, worst, current } of [
    { granularity: 'day', best: 'Meilleur rendement sur une journée', worst: 'Journée la plus creuse', current: getDayKey(today) },
    { granularity: 'week', best: 'Meilleure semaine', worst: 'Semaine la plus creuse', current: getISOWeekInfo(today).key },
    { granularity: 'month', best: 'Meilleur mois', worst: 'Mois le plus creux', current: getDayKey(today).slice(0, 7) },
  ] as const) {
    const summaries = buildPeriodSummaries(runs, worked, granularity);
    const extremes = findExtremes(selectPeriods(summaries, granularity, current), 'payPerHour');
    if (!extremes) continue;
    for (const [id, label, moment, keywords] of [
      ['best', best, extremes.best, 'record rendement taux horaire periode jour'],
      ['worst', worst, extremes.worst, 'pire creux creuse faible periode jour'],
    ] as const) {
      const start = summaries.find((summary) => summary.key === moment.key)!.startDate;
      const period =
        granularity === 'day'
          ? dayPeriod(start)
          : granularity === 'week'
            ? weekPeriod(start)
            : monthPeriod(start.getFullYear(), start.getMonth());
      add({ id: `${id}-${granularity}-rate`, label, keywords, value: moment.payPerHour, unit: 'rate', detail: `${moment.label} · hors pourboires`, query: period.query });
    }
  }
  const weekday = findExtremes(buildWeekdayMoments(days), 'payPerHour');
  if (weekday) {
    add({ id: 'best-weekday', label: 'Meilleur jour de la semaine', keywords: `record rendement ${weekday.best.label}`, value: weekday.best.payPerHour, unit: 'rate', detail: `${weekday.best.label} · hors pourboires` });
    add({ id: 'worst-weekday', label: 'Jour de la semaine le plus creux', keywords: `pire ${weekday.worst.label}`, value: weekday.worst.payPerHour, unit: 'rate', detail: `${weekday.worst.label} · hors pourboires` });
  }
  const workedDays = buildWorkedDays(runs, worked);
  const service = findExtremes(buildServiceGrid(workedDays), 'payPerHour');
  if (service) {
    for (const [id, label, moment] of [
      ['best-service', 'Meilleur service de la semaine', service.best],
      ['worst-service', 'Service le plus creux', service.worst],
    ] as const) {
      add({ id, label, keywords: 'record pire midi soir creneau', value: moment.payPerHour, unit: 'rate', detail: `${moment.label} · ${moment.detail}` });
    }
  }
  // Compared within the same days: a weekend shift always looks better than a weekday one.
  for (const { id: group, label } of DAY_GROUPS) {
    const ranked = buildShiftMoments(workedDays, group).filter(({ services }) => services >= MIN_SERVICES);
    ranked.forEach((moment, index) => {
      const best = index === 0 && ranked.length > 1;
      add({
        id: `shift-${group}-${moment.key}`,
        label: best ? `Meilleur créneau · ${label}` : `Créneau ${moment.label} · ${label}`,
        keywords: `horaire heure ${moment.kind} ${moment.key.replace('-', ' ')}${best ? ' record' : ''}`,
        value: moment.payPerHour,
        unit: 'rate',
        detail: `${best ? `${moment.label} · ` : ''}${moment.detail}`,
      });
    });
  }
  for (const { dayIndex, dayName } of WEEKDAYS_ORDERED) {
    const same = days.filter((day) => day.startDate.getDay() === dayIndex);
    const moment = mergeMoments(String(dayIndex), dayName, same);
    if (moment.hours === 0) continue;
    add({ id: `weekday-${dayIndex}`, label: `${dayName} en moyenne`, keywords: 'jour semaine moyen rendement', value: moment.payPerHour, unit: 'rate', detail: `${same.length} jours · hors pourboires` });
  }

  const real = runs.filter((run) => run.type !== ADJUSTMENT_TYPE);
  if (real.length > 0) {
    const bestRun = real.reduce((a, b) => (b.gainReal > a.gainReal ? b : a));
    add({ id: 'best-run', label: 'Plus gros trajet', keywords: 'meilleure course record gain', value: bestRun.gainReal, unit: 'money', detail: `${bestRun.restaurants.join(' + ')} · ${bestRun.date}`, query: bestRun.date });
    const longest = real.reduce((a, b) => (b.distanceReal > a.distanceReal ? b : a));
    add({ id: 'longest-run', label: 'Trajet le plus long', keywords: 'course record distance km plus longue', value: longest.distanceReal, unit: 'distance', detail: `${longest.restaurants.join(' + ')} · ${longest.date}`, query: longest.date });
    const [favourite] = aggregateRestaurants(real.flatMap((run) => run.orders));
    if (favourite) add({ id: 'top-restaurant', label: 'Restaurant le plus fréquent', keywords: 'meilleur top', value: favourite.count, unit: 'orders', detail: favourite.name, query: favourite.name });
  }
  return stats;
}

/** "Meilleure" and "meilleur", "jours" and "jour" are the same word. */
function getStem(word: string): string {
  return word.length > 4 ? word.replace(/(es|e|s)$/, '') : word;
}

/** Best matches first: the label starts with the search, then contains it, then its synonyms. */
export function findStats(stats: SearchStat[], query: string, limit = 5): SearchStat[] {
  const text = normalizeText(query);
  const words = text.split(' ').filter((word) => word && !FILLERS.has(word));
  if (words.length === 0) return [];
  const rank = (stat: SearchStat) => {
    const label = normalizeText(stat.label);
    return label.startsWith(text) ? 0 : matchesAll(label, words) ? 1 : 2;
  };
  return stats
    .filter((stat) => {
      const known = stat.keywords.split(/[^a-z0-9€/:]+/);
      return words.every((word) => known.some((other) => other.startsWith(getStem(word))));
    })
    .map((stat, index) => ({ stat, index }))
    .sort((a, b) => rank(a.stat) - rank(b.stat) || a.index - b.index)
    .slice(0, limit)
    .map(({ stat }) => stat);
}

export interface AddressResult {
  address: string;
  count: number;
  total: number;
}

/** What a view shows when it is opened from the search. */
export interface ViewFocus {
  query: string;
  period: Period | null;
}

export function findAddresses(runs: DeliveryRun[], words: string[], limit = 4): AddressResult[] {
  const found = new Map<string, AddressResult>();
  if (words.join('').length < 3) return [];
  for (const run of runs) {
    for (const order of run.orders) {
      const address = order['Adresse livraison']?.trim();
      if (!address) continue;
      const key = normalizeText(address);
      if (!matchesAll(key, words)) continue;
      const entry = found.get(key) ?? { address, count: 0, total: 0 };
      entry.count += 1;
      entry.total += Number(order['Gain réel (€)'] ?? 0);
      found.set(key, entry);
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

/** Shifts not worked yet, the next one first. */
export function findUpcomingShifts(shifts: PlanningEntry[], now = new Date()): { date: Date; hours: number }[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return shifts
    .flatMap((shift) => {
      const date = parseFrenchDate(shift.Date);
      return date && date >= today ? [{ date, hours: Number(shift.Heure ?? 0) }] : [];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}
