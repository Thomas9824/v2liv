import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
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
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Badge } from './ui/badge';
import { GeometricMark } from './ui/geometric-mark';

interface AnalyticsViewProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
}

const TYPE_COLORS: Record<string, string> = {
  Simple: 'var(--accent-orange)',
  Double: 'var(--accent-yellow)',
  Triple: 'var(--accent-lime)',
};

const PIE_TYPE_COLORS: Record<string, string> = {
  Simple: 'var(--chart-run-simple)',
  Double: 'var(--chart-run-double)',
  Triple: 'var(--chart-run-triple)',
};

export function AnalyticsView({
  runs,
  planning,
  hideAmounts,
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
    const slice =
      granularity === 'day'
        ? periodSummaries.slice(-21)
        : granularity === 'week'
          ? periodSummaries.slice(-16)
          : periodSummaries;
    return slice.map((s) => ({
      label: s.label,
      subLabel: s.subLabel,
      hourlyRate: Number(s.hourlyRate.toFixed(2)),
      euroPerKm: Number(s.euroPerKm.toFixed(2)),
      totalPay: s.totalPay,
      hours: s.hoursWorked,
    }));
  }, [periodSummaries, granularity]);

  return (
    <div className="space-y-5">
      {/* Run Type Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {byRunType.map((t) => (
          <Card key={t.name}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400">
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
              <p className="stat-number mt-3 text-[22px] font-medium text-zinc-950">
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

      {/* Records & Extremes */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-400">
            Records & Extremes
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {records.bestSimple && (
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Simple la plus rentable</span>
                  <GeometricMark icon="run-simple" className="text-[var(--accent-orange-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Double la plus rentable</span>
                  <GeometricMark icon="run-double" className="text-[var(--accent-yellow-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Triple la plus rentable</span>
                  <GeometricMark icon="run-triple" className="text-[var(--accent-lime-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Course la plus longue</span>
                  <GeometricMark icon="map" className="text-[var(--accent-orange-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Meilleur ratio €/km</span>
                  <GeometricMark icon="analytics" className="text-[var(--accent-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Meilleure journée (Net)</span>
                  <GeometricMark icon="planning" className="text-[var(--accent-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Record Taux Horaire</span>
                  <GeometricMark icon="analytics" className="text-[var(--accent-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                  <span>Journée la plus chargée</span>
                  <GeometricMark icon="planning" className="text-[var(--accent-yellow-ink)]" />
                </div>
                <p className="stat-number mt-3 text-xl font-medium text-zinc-950">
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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
            <div>
              <CardTitle>Évolution du Taux Horaire (€/h)</CardTitle>
              <p className="mt-1 text-xs text-zinc-500">
                Base 7,50 €/h + gains des courses / heures réalisées
              </p>
            </div>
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
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ left: -14 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="var(--line)"
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    tickFormatter={(v) => (hideAmounts ? '••' : `${v}€`)}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-muted)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="surface-card rounded-[3px] px-3 py-2 text-xs shadow-[0_12px_32px_rgba(17,17,19,0.12)]">
                          <p className="font-semibold text-zinc-950">
                            {d.subLabel}
                          </p>
                          <p className="mt-1 text-zinc-600 tabular-nums">
                            Taux horaire :{' '}
                            <strong className="text-zinc-950">
                              {hideAmounts ? '••' : `${d.hourlyRate} €/h`}
                            </strong>
                          </p>
                          <p className="text-zinc-500 tabular-nums">
                            {formatCurrency(d.totalPay, hideAmounts)} sur{' '}
                            {formatNumber(d.hours, 1)}h
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="hourlyRate"
                    fill="var(--accent-hot)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Weekday Join Performance */}
        <Card className="lg:col-span-6">
          <CardHeader className="pb-4">
            <CardTitle>Rentabilité par Jour de la Semaine</CardTitle>
            <p className="mt-1 text-xs text-zinc-500">
              Jointure Planning × Livraisons (taux horaire moyen Lun → Dim)
            </p>
          </CardHeader>
          <CardContent>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekdayStats} margin={{ left: -14 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="var(--line)"
                  />
                  <XAxis
                    dataKey="shortName"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    tickFormatter={(v) => (hideAmounts ? '••' : `${v}€`)}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-muted)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const w = payload[0].payload;
                      return (
                        <div className="surface-card rounded-[3px] px-3 py-2 text-xs shadow-[0_12px_32px_rgba(17,17,19,0.12)]">
                          <p className="font-semibold text-zinc-950">
                            {w.dayName}
                          </p>
                          <p className="mt-1 text-zinc-600 tabular-nums">
                            Taux moyen :{' '}
                            <strong className="text-zinc-950">
                              {hideAmounts ? '••' : `${w.hourlyRate} €/h`}
                            </strong>
                          </p>
                          <p className="text-zinc-500 tabular-nums">
                            {formatCurrency(w.totalPay, hideAmounts)} · {w.hoursWorked}h ·{' '}
                            {w.ordersCount} cmd
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="hourlyRate"
                    fill="var(--chart-secondary)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pie Breakdown */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Répartition des Trajets</CardTitle>
          <p className="text-xs text-zinc-500">
            Proportion Simple / Double / Triple
          </p>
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
                      fill={PIE_TYPE_COLORS[entry.name] || 'var(--chart-secondary)'}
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
                        PIE_TYPE_COLORS[entry.name] || 'var(--chart-secondary)',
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
