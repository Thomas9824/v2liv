import { useMemo, useState } from 'react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import type {
  DeliveryRun,
  PeriodGranularity,
  PlanningEntry,
} from '../types/database';
import {
  buildPeriodSummaries,
  buildWeekdayStats,
  computeAnalyticsRecords,
  formatCurrency,
  formatNumber,
  splitPlanningByDate,
} from '../lib/analytics';
import type { ChartPreferences } from '../lib/chartPreferences';
import { PeriodBarChart } from './PeriodBarChart';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Badge } from './ui/badge';

interface AnalyticsViewProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
  chartPreferences: ChartPreferences;
}

const HOURLY_SERIES = [
  { dataKey: 'value', label: 'Taux horaire', color: 'var(--chart-secondary)' },
];

const EXTRA_SERIES = [
  { dataKey: 'bonuses', label: 'Primes', color: 'var(--chart-primary)' },
  { dataKey: 'tips', label: 'Pourboires', color: 'var(--chart-secondary)' },
];

const TYPE_COLORS: Record<string, string> = {
  Simple: 'var(--chart-run-simple)',
  Double: 'var(--chart-run-double)',
  Triple: 'var(--chart-run-triple)',
};

export function AnalyticsView({
  runs,
  planning,
  hideAmounts,
  chartPreferences,
}: AnalyticsViewProps) {
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');

  const { realized } = useMemo(() => splitPlanningByDate(planning), [planning]);
  const courseDates = useMemo(
    () => new Set(runs.map((run) => run.date)),
    [runs]
  );
  const realizedCourseShifts = useMemo(
    () => realized.filter((shift) => courseDates.has(shift.Date)),
    [realized, courseDates]
  );

  const periodSummaries = useMemo(
    () => buildPeriodSummaries(runs, realizedCourseShifts, granularity),
    [runs, realizedCourseShifts, granularity]
  );

  const daySummaries = useMemo(
    () => buildPeriodSummaries(runs, realizedCourseShifts, 'day'),
    [runs, realizedCourseShifts]
  );

  const weekdayStats = useMemo(
    () => buildWeekdayStats(runs, realizedCourseShifts),
    [runs, realizedCourseShifts]
  );

  const records = useMemo(
    () => computeAnalyticsRecords(runs, daySummaries),
    [runs, daySummaries]
  );

  const byRunType = useMemo(() => {
    const map = new Map<
      string,
      { count: number; orders: number; revenue: number; distance: number }
    >();

    for (const r of runs) {
      const entry = map.get(r.type) ?? {
        count: 0,
        orders: 0,
        revenue: 0,
        distance: 0,
      };
      entry.count += 1;
      entry.orders += r.orderCount;
      entry.revenue += r.gainReal;
      entry.distance += r.distanceReal;
      map.set(r.type, entry);
    }

    return ['Simple', 'Double', 'Triple']
      .map((name) => {
        const val = map.get(name) ?? {
          count: 0,
          orders: 0,
          revenue: 0,
          distance: 0,
        };
        return {
          name,
          count: val.count,
          orders: val.orders,
          revenue: Number(val.revenue.toFixed(2)),
          avgGain: val.count > 0 ? val.revenue / val.count : 0,
          euroPerKm: val.distance > 0 ? val.revenue / val.distance : 0,
        };
      })
      .filter((x) => x.count > 0);
  }, [runs]);

  const chartData = useMemo(() => {
    const visible =
      chartPreferences.scroll || granularity === 'month' || granularity === 'year'
        ? periodSummaries
        : periodSummaries.slice(granularity === 'day' ? -21 : -16);
    return visible.map((s) => ({
      id: s.key,
      label: s.label,
      subLabel: s.subLabel,
      value: s.hourlyRate,
      totalPay: s.totalPay,
      hours: s.hoursWorked,
      tips: s.tips,
      bonuses: s.bonuses,
    }));
  }, [periodSummaries, granularity, chartPreferences.scroll]);

  const extraData = useMemo(
    () => chartData.map((point) => ({ ...point, value: point.tips + point.bonuses })),
    [chartData]
  );

  const extras = useMemo(() => {
    const runCount = runs.filter((run) => run.orderCount > 0).length;
    const tipped = runs.filter((run) => run.tip > 0);
    const boosted = runs.filter((run) => run.bonus > 0);
    const tips = tipped.reduce((sum, run) => sum + run.tip, 0);
    const bonuses = boosted.reduce((sum, run) => sum + run.bonus, 0);
    return {
      tips,
      bonuses,
      tippedRuns: tipped.length,
      tippedPct: runCount > 0 ? (tipped.length / runCount) * 100 : 0,
      averageTip: tipped.length > 0 ? tips / tipped.length : 0,
      bonusDays: new Set(boosted.map((run) => run.date)).size,
      boostedRuns: boosted.length,
      bestTip: tipped.reduce<DeliveryRun | null>(
        (best, run) => (best === null || run.tip > best.tip ? run : best),
        null
      ),
    };
  }, [runs]);

  const weekdayData = useMemo(
    () =>
      weekdayStats.map((day) => ({
        ...day,
        id: String(day.dayIndex),
        label: day.shortName,
        value: day.hourlyRate,
      })),
    [weekdayStats]
  );
  // Les jours de la semaine ne sont pas une chronologie : pas de moyenne mobile.
  const weekdayPreferences = { ...chartPreferences, movingAverage: false, scroll: false };

  return (
    <div className="space-y-5">
      {/* Run Type Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {byRunType.map((t) => (
          <Card key={t.name}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: TYPE_COLORS[t.name] }}
                  />
                  Trajets {t.name}
                </span>
                <Badge variant="subtle">
                  {t.count} trajets ({t.orders} cmd)
                </Badge>
              </div>
              <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                {formatCurrency(t.revenue, hideAmounts)}
              </p>
              <p className="mt-1.5 text-xs text-zinc-500 tabular-nums">
                Moy. {formatCurrency(t.avgGain, hideAmounts)} / trajet ·{' '}
                {formatNumber(t.euroPerKm, 2)} €/km
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Records */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="mt-2 text-sm font-semibold tracking-tight text-[var(--ink)]">
            Records
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {records.bestSimple && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Meilleure simple</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {formatCurrency(records.bestSimple.gainReal, hideAmounts)}
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800 truncate">
                  {records.bestSimple.restaurants[0]}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {records.bestSimple.date} · {formatNumber(records.bestSimple.distanceReal, 2)} km ·{' '}
                  {formatNumber(records.bestSimple.euroPerKm, 2)} €/km
                </p>
              </CardContent>
            </Card>
          )}

          {records.bestDouble && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Meilleure double</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {formatCurrency(records.bestDouble.gainReal, hideAmounts)}
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800 truncate">
                  {records.bestDouble.restaurants.join(' + ')}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {records.bestDouble.date} · {formatNumber(records.bestDouble.distanceReal, 2)} km ·{' '}
                  {formatNumber(records.bestDouble.euroPerKm, 2)} €/km
                </p>
              </CardContent>
            </Card>
          )}

          {records.bestTriple && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Meilleure triple</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {formatCurrency(records.bestTriple.gainReal, hideAmounts)}
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800 truncate">
                  {records.bestTriple.restaurants.join(' + ')}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {records.bestTriple.date} · {formatNumber(records.bestTriple.distanceReal, 2)} km ·{' '}
                  {formatNumber(records.bestTriple.euroPerKm, 2)} €/km
                </p>
              </CardContent>
            </Card>
          )}

          {records.longestRun && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Plus longue</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {formatNumber(records.longestRun.distanceReal, 2)} km
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800 truncate">
                  {records.longestRun.restaurants.join(' + ')}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {records.longestRun.date} · {records.longestRun.type} ·{' '}
                  {formatCurrency(records.longestRun.gainReal, hideAmounts)}
                </p>
              </CardContent>
            </Card>
          )}

          {records.bestEuroPerKm && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Meilleur €/km</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {formatNumber(records.bestEuroPerKm.euroPerKm, 2)} €/km
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800 truncate">
                  {records.bestEuroPerKm.restaurants.join(' + ')}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {records.bestEuroPerKm.date} ·{' '}
                  {formatCurrency(records.bestEuroPerKm.gainReal, hideAmounts)} /{' '}
                  {formatNumber(records.bestEuroPerKm.distanceReal, 2)} km
                </p>
              </CardContent>
            </Card>
          )}

          {records.bestDayByPay && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Meilleure journée</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {formatCurrency(records.bestDayByPay.totalPay, hideAmounts)}
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800">
                  {records.bestDayByPay.subLabel}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {formatNumber(records.bestDayByPay.hoursWorked, 1)}h ·{' '}
                  {records.bestDayByPay.ordersCount} cmd ·{' '}
                  {formatNumber(records.bestDayByPay.hourlyRate, 2)} €/h
                </p>
              </CardContent>
            </Card>
          )}

          {records.bestDayByHourly && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Meilleur taux horaire</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {hideAmounts
                    ? '•• €/h'
                    : `${formatNumber(records.bestDayByHourly.hourlyRate, 2)} €/h`}
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800">
                  {records.bestDayByHourly.subLabel}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {formatCurrency(records.bestDayByHourly.totalPay, hideAmounts)} sur{' '}
                  {formatNumber(records.bestDayByHourly.hoursWorked, 1)}h
                </p>
              </CardContent>
            </Card>
          )}

          {records.busiestDay && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Plus chargée</span>
                </div>
                <p className="stat-number mt-3 text-2xl font-semibold text-zinc-950">
                  {records.busiestDay.ordersCount} commandes
                </p>
                <p className="mt-1 text-xs font-medium text-zinc-800">
                  {records.busiestDay.subLabel}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {records.busiestDay.runsCount} trajets ·{' '}
                  {formatNumber(records.busiestDay.distanceKm, 1)} km
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
            <CardTitle>Taux horaire</CardTitle>
            <Tabs
              value={granularity}
              onValueChange={(v) => setGranularity(v as PeriodGranularity)}
            >
              <TabsList>
                <TabsTrigger value="day">Jour</TabsTrigger>
                <TabsTrigger value="week">Semaine</TabsTrigger>
                <TabsTrigger value="month">Mois</TabsTrigger>
                <TabsTrigger value="year">Année</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent>
            <PeriodBarChart
              data={chartData}
              series={HOURLY_SERIES}
              unit="€/h"
              height={240}
              hideAmounts={hideAmounts}
              preferences={chartPreferences}
              ariaLabel="Taux horaire par période"
              renderTooltip={(point) => (
                <div className="space-y-1 tabular-nums">
                  <p className="font-semibold text-[var(--ink)]">{point.subLabel}</p>
                  <p>{hideAmounts ? '•• €/h' : `${formatNumber(point.value, 2)} €/h`}</p>
                  <p className="text-[var(--muted)]">
                    {formatCurrency(point.totalPay, hideAmounts)} · {formatNumber(point.hours, 1)} h
                  </p>
                </div>
              )}
            />
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="min-h-[72px] justify-center pb-4">
            <CardTitle>Taux horaire par jour</CardTitle>
          </CardHeader>
          <CardContent>
            <PeriodBarChart
              data={weekdayData}
              series={HOURLY_SERIES}
              unit="€/h"
              height={240}
              hideAmounts={hideAmounts}
              preferences={weekdayPreferences}
              ariaLabel="Taux horaire par jour de la semaine"
              renderTooltip={(day) => (
                <div className="space-y-1 tabular-nums">
                  <p className="font-semibold text-[var(--ink)]">{day.dayName}</p>
                  <p>{hideAmounts ? '•• €/h' : `${formatNumber(day.value, 2)} €/h`}</p>
                  <p className="text-[var(--muted)]">
                    {formatCurrency(day.totalPay, hideAmounts)} ·{' '}
                    {formatNumber(day.hoursWorked, 1)} h · {day.ordersCount} courses
                  </p>
                </div>
              )}
            />
          </CardContent>
        </Card>
      </div>

      {/* Tips and bonuses */}
      {extras.tips + extras.bonuses > 0 && (
        <Card className="min-w-0">
          <CardHeader className="pb-4">
            <CardTitle>Pourboires et primes</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
            <PeriodBarChart
              data={extraData}
              series={EXTRA_SERIES}
              unit="€"
              height={240}
              hideAmounts={hideAmounts}
              preferences={chartPreferences}
              ariaLabel="Pourboires et primes par période"
              renderTooltip={(point) => (
                <div className="space-y-1 tabular-nums">
                  <p className="font-semibold text-[var(--ink)]">{point.subLabel}</p>
                  <p className="flex justify-between gap-4">
                    <span className="text-[var(--muted)]">Pourboires</span>
                    {formatCurrency(point.tips, hideAmounts)}
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-[var(--muted)]">Primes</span>
                    {formatCurrency(point.bonuses, hideAmounts)}
                  </p>
                </div>
              )}
            />
            <dl className="grid grid-cols-1 content-start gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {[
                {
                  label: 'Pourboires',
                  value: extras.tips,
                  detail: `${formatNumber(extras.tippedPct, 0)}% des trajets · moy. ${formatCurrency(extras.averageTip, hideAmounts)}`,
                },
                {
                  label: 'Primes',
                  value: extras.bonuses,
                  detail: `${extras.boostedRuns} trajets · ${extras.bonusDays} jours`,
                },
                ...(extras.bestTip
                  ? [
                      {
                        label: 'Meilleur pourboire',
                        value: extras.bestTip.tip,
                        detail: `${extras.bestTip.restaurants.join(' + ')} · ${extras.bestTip.date}`,
                      },
                    ]
                  : []),
              ].map((item) => (
                <div key={item.label} className="min-w-0 rounded-xl surface-inset p-3.5">
                  <dt className="text-[11px] text-zinc-400">{item.label}</dt>
                  <dd className="stat-number mt-1 text-lg font-medium text-zinc-950">
                    {formatCurrency(item.value, hideAmounts)}
                  </dd>
                  <dd className="mt-0.5 truncate text-[11px] text-zinc-500 tabular-nums">
                    {item.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}

      {/* Pie Breakdown */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Répartition</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row items-center gap-6">
          <div className="h-[180px] w-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={byRunType}
                  dataKey="count"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={76}
                  paddingAngle={2}
                >
                  {byRunType.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={TYPE_COLORS[entry.name] || 'var(--chart-secondary)'}
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 w-full">
            {byRunType.map((entry) => (
              <div
                key={entry.name}
                className="rounded-xl surface-inset p-3.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-[2px]"
                    style={{
                      backgroundColor:
                        TYPE_COLORS[entry.name] || 'var(--chart-secondary)',
                    }}
                  />
                  <span className="font-medium text-zinc-900">{entry.name}</span>
                </div>
                <p className="stat-number mt-1.5 text-lg font-medium text-zinc-950">
                  {entry.count} trajets
                </p>
                <p className="text-[11px] text-zinc-500 tabular-nums">
                  {entry.orders} cmd · {formatNumber(entry.euroPerKm, 2)} €/km
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
