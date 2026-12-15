import type {
  AnalyticsRecords,
  DeliveryCoordinate,
  DeliveryMapPoint,
  DeliveryRun,
  GeocodeCache,
  Livraison,
  PeriodGranularity,
  PeriodSummary,
  PlanningEntry,
  WeekdayStat,
} from '../types/database';

export const HOURLY_BASE_RATE = 7.5;

const MONTHS_SHORT = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Jun',
  'Jul',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

const MONTHS_FULL = [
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

const WEEKDAYS_ORDERED = [
  { dayIndex: 1, dayName: 'Lundi', shortName: 'Lun' },
  { dayIndex: 2, dayName: 'Mardi', shortName: 'Mar' },
  { dayIndex: 3, dayName: 'Mercredi', shortName: 'Mer' },
  { dayIndex: 4, dayName: 'Jeudi', shortName: 'Jeu' },
  { dayIndex: 5, dayName: 'Vendredi', shortName: 'Ven' },
  { dayIndex: 6, dayName: 'Samedi', shortName: 'Sam' },
  { dayIndex: 0, dayName: 'Dimanche', shortName: 'Dim' },
];

export function parseFrenchDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const parts = dateStr.trim().split('/');
  if (parts.length !== 3) return null;
  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);
  if (!day || !month || !year) return null;
  const d = new Date(year, month - 1, day);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${MONTHS_FULL[m - 1]} ${y}`;
}

export function getISOWeekInfo(date: Date): {
  key: string;
  weekNumber: number;
  isoYear: number;
  monday: Date;
  sunday: Date;
} {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNumber = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  const localDay = date.getDay() || 7;
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (localDay - 1));
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);

  return {
    key: `${isoYear}-W${String(weekNumber).padStart(2, '0')}`,
    weekNumber,
    isoYear,
    monday,
    sunday,
  };
}

export function formatCurrency(value: number, hide = false): string {
  if (hide) return '•••• €';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number, decimals = 1): string {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** Invoice line that is not a delivery: it only changes the pay. */
export const ADJUSTMENT_TYPE = 'Régularisation';

export function isValidLivraison(l: Livraison): boolean {
  return Boolean(
    l.Date &&
      l.Date.trim() !== '' &&
      l['Gain réel (€)'] !== null &&
      l['Gain réel (€)'] !== undefined &&
      parseFrenchDate(l.Date) !== null
  );
}

export function splitPlanningByDate(
  planning: PlanningEntry[],
  referenceDate = new Date()
): { realized: PlanningEntry[]; upcoming: PlanningEntry[] } {
  const endOfToday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    23,
    59,
    59,
    999
  );
  const realized: PlanningEntry[] = [];
  const upcoming: PlanningEntry[] = [];

  for (const p of planning) {
    const d = parseFrenchDate(p.Date);
    if (!d) continue;
    if (d <= endOfToday) realized.push(p);
    else upcoming.push(p);
  }
  return { realized, upcoming };
}

function sumOf(orders: Livraison[], key: 'Pourboire (€)' | 'Prime (€)'): number {
  return Number(orders.reduce((sum, order) => sum + Number(order[key] ?? 0), 0).toFixed(2));
}

/**
 * Group the orders of a day sharing the same type, gain and distance, up to the size of
 * that type, into single courier runs (Simple, Double, Triple) and join with planning & geocode_cache.
 */
export function buildJoinedRuns(
  livraisons: Livraison[],
  planning: PlanningEntry[] = [],
  geocodeCache: GeocodeCache[] = []
): DeliveryRun[] {
  const valid = livraisons
    .filter(isValidLivraison)
    .slice()
    .sort((a, b) => a.id - b.id);

  const planningByDate = new Map<string, { type: string; hours: number }>();
  for (const p of planning) {
    const prev = planningByDate.get(p.Date);
    planningByDate.set(p.Date, {
      type: p.TYPE,
      hours: (prev?.hours ?? 0) + Number(p.Heure ?? 0),
    });
  }

  const geoMap = new Map<string, GeocodeCache>();
  for (const g of geocodeCache) {
    geoMap.set(g.adresse, g);
  }

  const runs: DeliveryRun[] = [];
  const byDate = new Map<string, Livraison[]>();
  for (const order of valid) {
    byDate.set(order.Date, [...(byDate.get(order.Date) ?? []), order]);
  }
  const grouped = new Set<number>();

  for (const first of valid) {
    if (grouped.has(first.id)) continue;
    const group: Livraison[] = [first];
    const isAdjustment = first.Type === ADJUSTMENT_TYPE;
    const size = isAdjustment || first.Type === 'Simple' ? 1 : first.Type === 'Double' ? 2 : 3;
    const gainFirst = Number(first['Gain réel (€)'] ?? 0);
    const distFirst = Number(first['Distance réelle (km)'] ?? 0);

    // Orders of one run usually follow each other, unless one was added later.
    for (const candidate of byDate.get(first.Date) ?? []) {
      if (group.length >= size) break;
      if (candidate.id <= first.id || grouped.has(candidate.id)) continue;
      const gainCand = Number(candidate['Gain réel (€)'] ?? 0);
      const distCand = Number(candidate['Distance réelle (km)'] ?? 0);
      const sameType = candidate.Type === first.Type;
      const sameGain = Math.abs(gainCand - gainFirst) < 0.0005;
      const sameDist = Math.abs(distCand - distFirst) < 0.0005;

      if (sameType && sameGain && sameDist) {
        group.push(candidate);
        grouped.add(candidate.id);
      }
    }

    const totalGain = group.reduce(
      (sum, o) => sum + Number(o['Gain réel (€)'] ?? 0),
      0
    );
    const totalDist = group.reduce(
      (sum, o) => sum + Number(o['Distance réelle (km)'] ?? 0),
      0
    );
    const gainDisplayed = Number(
      first['Gain affiché (€)'] ?? totalGain
    );
    const calcValues = group
      .map((o) => o['Distance calculée (km)'])
      .filter((v): v is number => v !== null && v !== undefined);
    const distanceCalculated =
      calcValues.length > 0
        ? calcValues.reduce((s, v) => s + Number(v), 0)
        : null;

    const parsedDate = parseFrenchDate(first.Date)!;
    const count = isAdjustment ? 0 : group.length;
    const runType: DeliveryRun['type'] = isAdjustment
      ? ADJUSTMENT_TYPE
      : count === 1 ? 'Simple' : count === 2 ? 'Double' : 'Triple';

    const shift = planningByDate.get(first.Date);
    const deliveryPoints: DeliveryCoordinate[] = [];
    for (const o of group) {
      const addr = o['Adresse livraison']?.trim();
      if (!addr) continue;
      const coords = geoMap.get(addr);
      if (coords) {
        deliveryPoints.push({
          address: addr,
          lat: coords.lat,
          lng: coords.lng,
        });
      }
    }

    runs.push({
      id: group.map((g) => g.id).join('-'),
      date: first.Date,
      parsedDate,
      monthKey: getMonthKey(parsedDate),
      type: runType,
      orders: group,
      orderCount: count,
      restaurants: group.map((o) => o.Restaurant?.trim() || 'Inconnu'),
      codes: group.map((o) => o['Code Course']?.trim() || `#${o.id}`),
      gainReal: Number(totalGain.toFixed(2)),
      gainDisplayed: Number(gainDisplayed.toFixed(2)),
      tip: sumOf(group, 'Pourboire (€)'),
      bonus: sumOf(group, 'Prime (€)'),
      distanceReal: Number(totalDist.toFixed(2)),
      distanceCalculated:
        distanceCalculated !== null ? Number(distanceCalculated.toFixed(2)) : null,
      euroPerKm: totalDist > 0 ? totalGain / totalDist : 0,
      shiftType: shift?.type ?? null,
      shiftHours: shift ? Number(shift.hours.toFixed(2)) : null,
      deliveryPoints,
    });
  }

  return runs.reverse();
}

export function buildDeliveryMapPoints(
  livraisons: Livraison[],
  geocodeCache: GeocodeCache[]
): DeliveryMapPoint[] {
  const geoMap = new Map<string, GeocodeCache>();
  for (const g of geocodeCache) {
    geoMap.set(g.adresse, g);
  }

  const byAddr = new Map<
    string,
    {
      lat: number;
      lng: number;
      count: number;
      totalGain: number;
      restaurants: Set<string>;
      lastDate: string;
      lastTime: number;
    }
  >();

  for (const l of livraisons) {
    if (!isValidLivraison(l)) continue;
    const addr = l['Adresse livraison']?.trim();
    if (!addr) continue;
    const geo = geoMap.get(addr);
    if (!geo) continue;

    const parsed = parseFrenchDate(l.Date)?.getTime() ?? 0;
    const existing = byAddr.get(addr);
    if (!existing) {
      byAddr.set(addr, {
        lat: geo.lat,
        lng: geo.lng,
        count: 1,
        totalGain: Number(l['Gain réel (€)'] ?? 0),
        restaurants: new Set(l.Restaurant ? [l.Restaurant.trim()] : []),
        lastDate: l.Date,
        lastTime: parsed,
      });
    } else {
      existing.count += 1;
      existing.totalGain += Number(l['Gain réel (€)'] ?? 0);
      if (l.Restaurant) existing.restaurants.add(l.Restaurant.trim());
      if (parsed >= existing.lastTime) {
        existing.lastTime = parsed;
        existing.lastDate = l.Date;
      }
    }
  }

  return Array.from(byAddr.entries())
    .map(([address, val]) => ({
      address,
      lat: val.lat,
      lng: val.lng,
      count: val.count,
      totalGain: Number(val.totalGain.toFixed(2)),
      restaurants: Array.from(val.restaurants),
      lastDate: val.lastDate,
      isAngersArea:
        val.lat >= 47.35 &&
        val.lat <= 47.60 &&
        val.lng >= -0.75 &&
        val.lng <= -0.35,
    }))
    .sort((a, b) => b.count - a.count);
}

export function buildPeriodSummaries(
  runs: DeliveryRun[],
  realizedPlanning: PlanningEntry[],
  granularity: PeriodGranularity
): PeriodSummary[] {
  const map = new Map<string, PeriodSummary>();

  const getBucket = (
    date: Date
  ): { key: string; label: string; subLabel: string; start: Date } => {
    if (granularity === 'day') {
      const key = getDayKey(date);
      const label = `${String(date.getDate()).padStart(2, '0')} ${MONTHS_SHORT[date.getMonth()]}`;
      const subLabel = date.toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      return {
        key,
        label,
        subLabel,
        start: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
      };
    }
    if (granularity === 'week') {
      const { key, weekNumber, monday, sunday } = getISOWeekInfo(date);
      const mStr = `${String(monday.getDate()).padStart(2, '0')} ${MONTHS_SHORT[monday.getMonth()]}`;
      const sStr = `${String(sunday.getDate()).padStart(2, '0')} ${MONTHS_SHORT[sunday.getMonth()]}`;
      return {
        key,
        label: `S${String(weekNumber).padStart(2, '0')}`,
        subLabel: `${mStr} – ${sStr} ${sunday.getFullYear()}`,
        start: monday,
      };
    }
    if (granularity === 'month') {
      const key = getMonthKey(date);
      return {
        key,
        label: MONTHS_SHORT[date.getMonth()],
        subLabel: `${MONTHS_FULL[date.getMonth()]} ${date.getFullYear()}`,
        start: new Date(date.getFullYear(), date.getMonth(), 1),
      };
    }
    const y = date.getFullYear();
    return {
      key: String(y),
      label: String(y),
      subLabel: `Année ${y}`,
      start: new Date(y, 0, 1),
    };
  };

  const ensure = (date: Date) => {
    const info = getBucket(date);
    let entry = map.get(info.key);
    if (!entry) {
      entry = {
        key: info.key,
        label: info.label,
        subLabel: info.subLabel,
        startDate: info.start,
        hoursWorked: 0,
        shiftsCount: 0,
        basePay: 0,
        deliveryPay: 0,
        tips: 0,
        bonuses: 0,
        totalPay: 0,
        hourlyRate: 0,
        runsCount: 0,
        ordersCount: 0,
        distanceKm: 0,
        euroPerKm: 0,
        simpleRuns: 0,
        doubleRuns: 0,
        tripleRuns: 0,
      };
      map.set(info.key, entry);
    }
    return entry;
  };

  for (const r of runs) {
    const entry = ensure(r.parsedDate);
    entry.deliveryPay += r.gainReal;
    entry.tips += r.tip;
    entry.bonuses += r.bonus;
    if (r.type !== ADJUSTMENT_TYPE) entry.runsCount += 1;
    entry.ordersCount += r.orderCount;
    entry.distanceKm += r.distanceReal;
    if (r.type === 'Simple') entry.simpleRuns += 1;
    else if (r.type === 'Double') entry.doubleRuns += 1;
    else if (r.type === 'Triple') entry.tripleRuns += 1;
  }

  for (const p of realizedPlanning) {
    const d = parseFrenchDate(p.Date);
    if (!d) continue;
    const entry = ensure(d);
    entry.hoursWorked += Number(p.Heure ?? 0);
    entry.shiftsCount += 1;
  }

  return Array.from(map.values())
    .map((e) => {
      const basePay = e.hoursWorked * HOURLY_BASE_RATE;
      const totalPay = basePay + e.deliveryPay;
      return {
        ...e,
        hoursWorked: Number(e.hoursWorked.toFixed(2)),
        basePay: Number(basePay.toFixed(2)),
        deliveryPay: Number(e.deliveryPay.toFixed(2)),
        tips: Number(e.tips.toFixed(2)),
        bonuses: Number(e.bonuses.toFixed(2)),
        totalPay: Number(totalPay.toFixed(2)),
        hourlyRate: e.hoursWorked > 0 ? totalPay / e.hoursWorked : 0,
        distanceKm: Number(e.distanceKm.toFixed(2)),
        euroPerKm: e.distanceKm > 0 ? e.deliveryPay / e.distanceKm : 0,
      };
    })
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
}

export function buildWeekdayStats(
  runs: DeliveryRun[],
  realizedPlanning: PlanningEntry[]
): WeekdayStat[] {
  const map = new Map<
    number,
    { hours: number; deliveryPay: number; runs: number; orders: number; dist: number }
  >();

  for (const w of WEEKDAYS_ORDERED) {
    map.set(w.dayIndex, { hours: 0, deliveryPay: 0, runs: 0, orders: 0, dist: 0 });
  }

  for (const r of runs) {
    const slot = map.get(r.parsedDate.getDay());
    if (!slot) continue;
    slot.deliveryPay += r.gainReal;
    if (r.type !== ADJUSTMENT_TYPE) slot.runs += 1;
    slot.orders += r.orderCount;
    slot.dist += r.distanceReal;
  }

  for (const p of realizedPlanning) {
    const d = parseFrenchDate(p.Date);
    if (!d) continue;
    const slot = map.get(d.getDay());
    if (!slot) continue;
    slot.hours += Number(p.Heure ?? 0);
  }

  return WEEKDAYS_ORDERED.map((w) => {
    const s = map.get(w.dayIndex)!;
    const totalPay = s.hours * HOURLY_BASE_RATE + s.deliveryPay;
    return {
      dayIndex: w.dayIndex,
      dayName: w.dayName,
      shortName: w.shortName,
      hoursWorked: Number(s.hours.toFixed(1)),
      deliveryPay: Number(s.deliveryPay.toFixed(2)),
      totalPay: Number(totalPay.toFixed(2)),
      hourlyRate: s.hours > 0 ? Number((totalPay / s.hours).toFixed(2)) : 0,
      runsCount: s.runs,
      ordersCount: s.orders,
      euroPerKm: s.dist > 0 ? Number((s.deliveryPay / s.dist).toFixed(2)) : 0,
    };
  });
}

export function computeAnalyticsRecords(
  runs: DeliveryRun[],
  daySummaries: PeriodSummary[]
): AnalyticsRecords {
  const simples = runs.filter((r) => r.type === 'Simple');
  const doubles = runs.filter((r) => r.type === 'Double');
  const triples = runs.filter((r) => r.type === 'Triple');

  const maxBy = <T>(arr: T[], getter: (item: T) => number): T | null => {
    if (arr.length === 0) return null;
    let best = arr[0];
    let bestVal = getter(best);
    for (let i = 1; i < arr.length; i++) {
      const val = getter(arr[i]);
      if (val > bestVal) {
        best = arr[i];
        bestVal = val;
      }
    }
    return best;
  };

  return {
    bestSimple: maxBy(simples, (r) => r.gainReal),
    bestDouble: maxBy(doubles, (r) => r.gainReal),
    bestTriple: maxBy(triples, (r) => r.gainReal),
    bestEuroPerKm: maxBy(
      runs.filter((r) => r.distanceReal >= 0.3),
      (r) => r.euroPerKm
    ),
    longestRun: maxBy(runs, (r) => r.distanceReal),
    bestDayByPay: maxBy(daySummaries, (d) => d.totalPay),
    bestDayByHourly: maxBy(
      daySummaries.filter((d) => d.hoursWorked >= 1),
      (d) => d.hourlyRate
    ),
    busiestDay: maxBy(daySummaries, (d) => d.ordersCount),
  };
}

export interface RestaurantStats {
  name: string;
  count: number;
  groupedCount: number;
  groupedSharePct: number;
  totalRevenue: number;
  tips: number;
  revenueSharePct: number;
  avgRevenue: number;
  totalDistance: number;
  avgDistance: number;
  euroPerKm: number;
  uniqueAddresses: number;
}

export function getAvailableMonths(livraisons: Livraison[]): string[] {
  const months = new Set<string>();
  for (const l of livraisons) {
    const d = parseFrenchDate(l.Date);
    if (d && isValidLivraison(l)) months.add(getMonthKey(d));
  }
  return Array.from(months).sort().reverse();
}

export function aggregateRestaurants(
  livraisons: Livraison[],
  monthFilter = 'ALL'
): RestaurantStats[] {
  const map = new Map<
    string,
    {
      count: number;
      groupedCount: number;
      totalRevenue: number;
      tips: number;
      totalDistance: number;
      addresses: Set<string>;
    }
  >();

  let periodTotalRevenue = 0;

  for (const l of livraisons) {
    if (!isValidLivraison(l) || l.Type === ADJUSTMENT_TYPE) continue;
    const d = parseFrenchDate(l.Date)!;
    if (monthFilter !== 'ALL' && getMonthKey(d) !== monthFilter) continue;

    const name = (l.Restaurant || 'Inconnu').trim();
    const entry = map.get(name) ?? {
      count: 0,
      groupedCount: 0,
      totalRevenue: 0,
      tips: 0,
      totalDistance: 0,
      addresses: new Set<string>(),
    };

    const gain = Number(l['Gain réel (€)'] ?? 0);
    entry.count += 1;
    if (l.Type === 'Double' || l.Type === 'Triple') {
      entry.groupedCount += 1;
    }
    entry.totalRevenue += gain;
    entry.tips += Number(l['Pourboire (€)'] ?? 0);
    entry.totalDistance += Number(l['Distance réelle (km)'] ?? 0);
    if (l['Adresse livraison']) {
      entry.addresses.add(l['Adresse livraison'].trim());
    }
    periodTotalRevenue += gain;
    map.set(name, entry);
  }

  return Array.from(map.entries())
    .map(([name, s]) => ({
      name,
      count: s.count,
      groupedCount: s.groupedCount,
      groupedSharePct: s.count > 0 ? (s.groupedCount / s.count) * 100 : 0,
      totalRevenue: s.totalRevenue,
      tips: s.tips,
      revenueSharePct:
        periodTotalRevenue > 0 ? (s.totalRevenue / periodTotalRevenue) * 100 : 0,
      avgRevenue: s.count > 0 ? s.totalRevenue / s.count : 0,
      totalDistance: s.totalDistance,
      avgDistance: s.count > 0 ? s.totalDistance / s.count : 0,
      euroPerKm: s.totalDistance > 0 ? s.totalRevenue / s.totalDistance : 0,
      uniqueAddresses: s.addresses.size,
    }))
    .sort((a, b) => b.count - a.count || b.totalRevenue - a.totalRevenue);
}

export function exportLivraisonsCSV(livraisons: Livraison[]) {
  const valid = livraisons.filter(isValidLivraison);
  const csvText = (value: string | null) => {
    const text = value ?? '';
    const safeText = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };
  const headers = [
    'id',
    'Date',
    'Code Course',
    'Restaurant',
    'Type',
    'Gain réel (€)',
    'Distance réelle (km)',
    'Gain affiché (€)',
    'Distance affichée (km)',
    'Pourboire (€)',
    'Prime (€)',
    'Adresse livraison',
  ];
  const rows = valid.map((l) =>
    [
      l.id,
      csvText(l.Date),
      csvText(l['Code Course']),
      csvText(l.Restaurant),
      csvText(l.Type),
      l['Gain réel (€)'] ?? '',
      l['Distance réelle (km)'] ?? '',
      l['Gain affiché (€)'] ?? '',
      l['Distance affichée (km)'] ?? '',
      l['Pourboire (€)'] ?? '',
      l['Prime (€)'] ?? '',
      csvText(l['Adresse livraison']),
    ].join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `v2liv-livraisons-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
