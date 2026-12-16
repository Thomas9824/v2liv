import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import type {
  DeliveryRun,
  NavTab,
  PeriodGranularity,
  PlanningEntry,
} from '../types/database';
import {
  HOURLY_BASE_RATE,
  buildPeriodSummaries,
  formatCurrency,
  formatNumber,
  getDayKey,
  getISOWeekInfo,
  getMonthKey,
  parseFrenchDate,
  splitPlanningByDate,
} from '../lib/analytics';
import type { ChartPreferences } from '../lib/chartPreferences';
import { RevenueFlowChart } from './RevenueFlowChart';
import { PeriodBreakdownTable } from './PeriodBreakdownTable';
import { RecentRunsTable } from './RecentRunsTable';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Separator } from './ui/separator';

interface DashboardViewProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  granularity: PeriodGranularity;
  onGranularityChange: (g: PeriodGranularity) => void;
  hideAmounts: boolean;
  onToggleHide: () => void;
  onNavigate: (tab: NavTab) => void;
  chartPreferences: ChartPreferences;
}

export function DashboardView({
  runs,
  planning,
  granularity,
  onGranularityChange,
  hideAmounts,
  onToggleHide,
  onNavigate,
  chartPreferences,
}: DashboardViewProps) {
  const [revenuePeriod, setRevenuePeriod] = useState<'week' | 'month'>('week');
  const [forecastWeekSelection, setForecastWeekSelection] = useState<
    'current' | 'next'
  >('current');
  const { realized, upcoming } = useMemo(
    () => splitPlanningByDate(planning),
    [planning]
  );
  const courseDates = useMemo(
    () => new Set(runs.map((run) => run.date)),
    [runs]
  );
  const realizedCourseShifts = useMemo(
    () => realized.filter((shift) => courseDates.has(shift.Date)),
    [realized, courseDates]
  );
  const now = new Date();
  const currentWeekInfo = getISOWeekInfo(now);
  const nextWeekInfo = getISOWeekInfo(
    new Date(
      currentWeekInfo.monday.getFullYear(),
      currentWeekInfo.monday.getMonth(),
      currentWeekInfo.monday.getDate() + 7
    )
  );
  const hasNextWeekPlanning = planning.some((shift) => {
    const date = parseFrenchDate(shift.Date);
    return date !== null && getISOWeekInfo(date).key === nextWeekInfo.key;
  });
  const forecastWeekInfo =
    forecastWeekSelection === 'next' && hasNextWeekPlanning
      ? nextWeekInfo
      : currentWeekInfo;
  const nextShift = useMemo(() => {
    const todayKey = getDayKey(now);
    const notYetWorkedToday = realized.filter((shift) => {
      const date = parseFrenchDate(shift.Date);
      return date !== null && getDayKey(date) === todayKey && !courseDates.has(shift.Date);
    });

    return [...upcoming, ...notYetWorkedToday]
      .slice()
      .sort(
        (a, b) =>
          (parseFrenchDate(a.Date)?.getTime() ?? 0) -
          (parseFrenchDate(b.Date)?.getTime() ?? 0)
      )[0] ?? null;
  }, [courseDates, now, realized, upcoming]);

  const periodSummaries = useMemo(
    () => buildPeriodSummaries(runs, realizedCourseShifts, granularity),
    [runs, realizedCourseShifts, granularity]
  );

  const monthlySummaries = useMemo(
    () => buildPeriodSummaries(runs, realizedCourseShifts, 'month'),
    [runs, realizedCourseShifts]
  );

  const stats = useMemo(() => {
    const totalDeliveryPay = runs.reduce((acc, r) => acc + r.gainReal, 0);
    const totalTips = runs.reduce((acc, r) => acc + r.tip, 0);
    const totalBonuses = runs.reduce((acc, r) => acc + r.bonus, 0);
    const totalDistance = runs.reduce((acc, r) => acc + r.distanceReal, 0);
    const totalOrders = runs.reduce((acc, r) => acc + r.orderCount, 0);
    const groupedRuns = runs.filter((r) => r.orderCount > 1).length;

    const totalHours = realizedCourseShifts.reduce(
      (acc, p) => acc + Number(p.Heure ?? 0),
      0
    );
    const totalBasePay = totalHours * HOURLY_BASE_RATE;
    const totalNetPay = totalBasePay + totalDeliveryPay;
    const totalRuns = runs.filter((r) => r.orderCount > 0).length;
    const avgPerRun = totalRuns > 0 ? totalDeliveryPay / totalRuns : 0;
    const baseSharePct = totalNetPay > 0 ? (totalBasePay / totalNetPay) * 100 : 0;

    const previousMonthKey = getMonthKey(
      new Date(now.getFullYear(), now.getMonth() - 1, 1)
    );
    const monthBeforePreviousKey = getMonthKey(
      new Date(now.getFullYear(), now.getMonth() - 2, 1)
    );
    const prevMonth = monthlySummaries.find(
      (summary) => summary.key === previousMonthKey
    );
    const monthBeforePrevious = monthlySummaries.find(
      (summary) => summary.key === monthBeforePreviousKey
    );
    const momDelta =
      monthBeforePrevious &&
      monthBeforePrevious.totalPay > 0
        ? (((prevMonth?.totalPay ?? 0) - monthBeforePrevious.totalPay) /
            monthBeforePrevious.totalPay) *
          100
        : 0;

    // Semaine vs Week-End hours & earnings
    const datePayMap = new Map<string, number>();
    for (const r of runs) {
      datePayMap.set(r.date, (datePayMap.get(r.date) ?? 0) + r.gainReal);
    }

    let weekHours = 0;
    let weekPay = 0;
    let weekendHours = 0;
    let weekendPay = 0;
    const hourlyRevenueByShiftType = {
      weekday: { hours: 0, revenue: 0 },
      weekend: { hours: 0, revenue: 0 },
    };
    for (const p of realizedCourseShifts) {
      const h = Number(p.Heure ?? 0);
      const dayCourses = datePayMap.get(p.Date) ?? 0;
      const dayTotal = h * HOURLY_BASE_RATE + dayCourses;
      const shiftStats = p.TYPE.toLowerCase().includes('week')
        ? hourlyRevenueByShiftType.weekend
        : hourlyRevenueByShiftType.weekday;
      shiftStats.hours += h;
      shiftStats.revenue += dayTotal;
      if (shiftStats === hourlyRevenueByShiftType.weekend) {
        weekendHours += h;
        weekendPay += dayTotal;
      } else {
        weekHours += h;
        weekPay += dayTotal;
      }
    }

    const currentWeekKey = getISOWeekInfo(now).key;
    const currentMonthKey = getMonthKey(now);
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const weekRevenue = runs
      .filter((run) => getISOWeekInfo(run.parsedDate).key === currentWeekKey)
      .reduce((acc, run) => acc + run.gainReal, 0) +
      realizedCourseShifts
        .filter((shift) => {
          const date = parseFrenchDate(shift.Date);
          return date !== null && getISOWeekInfo(date).key === currentWeekKey;
        })
        .reduce((acc, shift) => acc + Number(shift.Heure ?? 0) * HOURLY_BASE_RATE, 0);
    const forecastRevenue = runs
      .filter((run) => getISOWeekInfo(run.parsedDate).key === forecastWeekInfo.key)
      .reduce((acc, run) => acc + run.gainReal, 0) +
      realizedCourseShifts
        .filter((shift) => {
          const date = parseFrenchDate(shift.Date);
          return date !== null && getISOWeekInfo(date).key === forecastWeekInfo.key;
        })
        .reduce((acc, shift) => acc + Number(shift.Heure ?? 0) * HOURLY_BASE_RATE, 0);
    const plannedShiftsRemaining = planning.filter((shift) => {
      const date = parseFrenchDate(shift.Date);
      return (
        date !== null &&
        date >= todayStart &&
        getISOWeekInfo(date).key === forecastWeekInfo.key &&
        !courseDates.has(shift.Date)
      );
    });
    const plannedHoursByShiftType = plannedShiftsRemaining.reduce(
      (totals, shift) => {
        if (shift.TYPE.toLowerCase().includes('week')) {
          totals.weekend += Number(shift.Heure ?? 0);
        } else {
          totals.weekday += Number(shift.Heure ?? 0);
        }
        return totals;
      },
      { weekday: 0, weekend: 0 }
    );
    const weekdayHourlyRevenue =
      hourlyRevenueByShiftType.weekday.hours > 0
        ? hourlyRevenueByShiftType.weekday.revenue /
          hourlyRevenueByShiftType.weekday.hours
        : HOURLY_BASE_RATE;
    const weekendHourlyRevenue =
      hourlyRevenueByShiftType.weekend.hours > 0
        ? hourlyRevenueByShiftType.weekend.revenue /
          hourlyRevenueByShiftType.weekend.hours
        : HOURLY_BASE_RATE;
    const weekForecast =
      forecastRevenue +
      plannedHoursByShiftType.weekday * weekdayHourlyRevenue +
      plannedHoursByShiftType.weekend * weekendHourlyRevenue;
    const monthRevenue =
      runs
        .filter((run) => run.monthKey === currentMonthKey)
        .reduce((acc, run) => acc + run.gainReal, 0) +
      realizedCourseShifts
        .filter((shift) => {
          const date = parseFrenchDate(shift.Date);
          return date !== null && getMonthKey(date) === currentMonthKey;
        })
        .reduce((acc, shift) => acc + Number(shift.Heure ?? 0) * HOURLY_BASE_RATE, 0);

    const recentShifts = realizedCourseShifts
      .slice()
      .sort((a, b) => {
        const da = parseFrenchDate(a.Date)?.getTime() ?? 0;
        const db = parseFrenchDate(b.Date)?.getTime() ?? 0;
        return db - da;
      })
      .slice(0, 4)
      .map((s) => {
        const courses = datePayMap.get(s.Date) ?? 0;
        const base = Number(s.Heure ?? 0) * HOURLY_BASE_RATE;
        const total = base + courses;
        return {
          ...s,
          courses,
          total,
          hourly: s.Heure > 0 ? total / s.Heure : 0,
        };
      });

    return {
      totalDeliveryPay,
      totalRuns,
      totalTips,
      totalBonuses,
      totalBasePay,
      totalNetPay,
      totalDistance,
      totalOrders,
      groupedRuns,
      totalHours,
      avgPerRun,
      baseSharePct,
      momDelta,
      weekHourly: weekHours > 0 ? weekPay / weekHours : 0,
      weekendHourly: weekendHours > 0 ? weekendPay / weekendHours : 0,
      weekRevenue,
      weekForecast,
      plannedHoursByShiftType,
      monthRevenue,
      recentShifts,
    };
  }, [
    monthlySummaries,
    now,
    planning,
    realizedCourseShifts,
    courseDates,
    runs,
    forecastWeekInfo.key,
  ]);

  return (
    <div className="dashboard-layout grid grid-cols-1 gap-4 xl:grid-cols-12 xl:gap-5">
      {/* Left Main Column */}
      <div className="xl:col-span-8 space-y-5">
        {/* Primary KPI Cards */}
        <div className="dashboard-kpis grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card className="min-w-0 accent-panel revenue-net-card border-transparent md:col-span-2 lg:col-span-1">
            <CardContent className="relative z-10 flex h-full min-w-0 flex-col p-4 sm:p-5">
              <div className="flex min-h-7 items-center justify-between">
                <span className="text-xs font-medium text-[var(--accent-ink)]/85">
                  Revenu net
                </span>
                <button
                  onClick={onToggleHide}
                  className="-m-3 flex h-11 w-11 cursor-pointer items-center justify-center text-[var(--accent-ink)]/75 transition-colors hover:text-[var(--accent-ink)]"
                  title={hideAmounts ? 'Afficher' : 'Masquer'}
                  aria-label={hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
                >
                  {hideAmounts ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="stat-number mt-2 text-[32px] sm:mt-4 sm:text-[28px] font-semibold leading-tight text-[var(--accent-ink)]">
                {formatCurrency(stats.totalNetPay, hideAmounts)}
              </p>
              <div className="mt-auto flex min-h-8 items-center gap-2 pt-3 text-2xs text-[var(--accent-ink)]/85">
                <Badge variant="outline" className="gap-0.5 border-[var(--accent-ink)]/20 bg-transparent text-[var(--accent-ink)]">
                  {stats.momDelta >= 0 ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {stats.momDelta >= 0 ? '+' : ''}
                  {formatNumber(stats.momDelta, 1)}%
                </Badge>
                <span>le mois dernier</span>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardContent className="flex h-full min-w-0 flex-col p-4 sm:p-5">
              <div className="flex min-h-7 min-w-0 items-center justify-between gap-1.5">
                <span className="min-w-0 truncate text-xs font-medium text-[var(--muted)]">
                  Revenu
                </span>
                <div className="flex shrink-0 gap-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={revenuePeriod === 'week' ? 'secondary' : 'ghost'}
                    className="h-10 px-3 text-xs sm:h-7 sm:px-1.5 sm:text-2xs"
                    aria-pressed={revenuePeriod === 'week'}
                    aria-label="Afficher le revenu de la semaine"
                    onClick={() => setRevenuePeriod('week')}
                  >
                    Semaine
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={revenuePeriod === 'month' ? 'secondary' : 'ghost'}
                    className="h-10 px-3 text-xs sm:h-7 sm:px-1.5 sm:text-2xs"
                    aria-pressed={revenuePeriod === 'month'}
                    aria-label="Afficher le revenu du mois"
                    onClick={() => setRevenuePeriod('month')}
                  >
                    Mois
                  </Button>
                </div>
              </div>
              <p className="stat-number mt-1 truncate text-[26px] sm:mt-4 sm:text-[28px] font-semibold leading-tight text-zinc-950">
                {formatCurrency(
                  revenuePeriod === 'week' ? stats.weekRevenue : stats.monthRevenue,
                  hideAmounts
                )}
              </p>
              <div className="mt-auto pt-1 text-2xs sm:min-h-8 sm:pt-3 text-zinc-500">
                {revenuePeriod === 'week' ? 'Semaine en cours' : 'Mois en cours'}
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardContent className="flex h-full min-w-0 flex-col p-4 sm:p-5">
              <div className="flex min-h-7 min-w-0 items-center justify-between gap-1.5">
                <span className="min-w-0 truncate text-xs font-medium text-[var(--muted)]">
                  Prévision semaine
                </span>
                <div className="flex shrink-0 items-center">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-10 w-10 sm:h-7 sm:w-7"
                    aria-label="Afficher cette semaine"
                    disabled={forecastWeekInfo.key === currentWeekInfo.key}
                    onClick={() => setForecastWeekSelection('current')}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-10 w-10 sm:h-7 sm:w-7"
                    aria-label="Afficher la semaine prochaine"
                    disabled={
                      !hasNextWeekPlanning ||
                      forecastWeekInfo.key === nextWeekInfo.key
                    }
                    onClick={() => setForecastWeekSelection('next')}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="stat-number mt-1 truncate text-[26px] sm:mt-4 sm:text-[28px] font-semibold leading-tight text-zinc-950">
                {formatCurrency(stats.weekForecast, hideAmounts)}
              </p>
              <div className="mt-auto pt-1 text-2xs sm:min-h-8 sm:pt-3 text-zinc-500">
                <p>
                  Semaine {formatNumber(stats.plannedHoursByShiftType.weekday, 1)}h
                  {' · '}Week-End {formatNumber(stats.plannedHoursByShiftType.weekend, 1)}h
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Revenue Flow Chart */}
        <RevenueFlowChart
          summaries={periodSummaries}
          granularity={granularity}
          onGranularityChange={onGranularityChange}
          hideAmounts={hideAmounts}
          chartPreferences={chartPreferences}
        />

        {/* Period Breakdown Table (Jour / Semaine / Mois / Année) */}
        <PeriodBreakdownTable
          summaries={periodSummaries}
          granularity={granularity}
          runs={runs}
          planning={realizedCourseShifts}
          hideAmounts={hideAmounts}
        />

        {/* Recent Grouped Runs */}
        <RecentRunsTable runs={runs} hideAmounts={hideAmounts} />
      </div>

      {/* Right Side Panel — Pure Useful Data */}
      <div className="xl:col-span-4 space-y-5">
        {/* Salary & Pay Breakdown */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Structure</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Stacked proportion bar */}
            <div className="space-y-2">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className="bg-[var(--chart-primary)] transition-all"
                  style={{ width: `${stats.baseSharePct}%` }}
                />
                <div
                  className="bg-[var(--chart-secondary)] transition-all"
                  style={{ width: `${100 - stats.baseSharePct}%` }}
                />
              </div>
              <div className="flex justify-between text-2xs text-zinc-500 tabular-nums">
                <span>Base {formatNumber(stats.baseSharePct, 0)}%</span>
                <span>Courses {formatNumber(100 - stats.baseSharePct, 0)}%</span>
              </div>
            </div>

            <Separator />

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">
                  Base horaire ({formatNumber(stats.totalHours, 1)}h × 7,50€)
                </span>
                <span className="font-medium text-zinc-950 tabular-nums">
                  {formatCurrency(stats.totalBasePay, hideAmounts)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">
                  Gains courses ({stats.totalOrders} cmd)
                </span>
                <span className="font-medium text-zinc-950 tabular-nums">
                  {formatCurrency(stats.totalDeliveryPay, hideAmounts)}
                </span>
              </div>
              {[
                ['Dont pourboires', stats.totalTips],
                ['Dont primes', stats.totalBonuses],
              ].map(([label, amount]) => (
                <div
                  key={label}
                  className="flex items-center justify-between pl-3 text-2xs text-zinc-500"
                >
                  <span>{label}</span>
                  <span className="tabular-nums">
                    {formatCurrency(Number(amount), hideAmounts)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-zinc-950/[0.05] pt-2">
                <span className="font-medium text-zinc-950">Total cumulé</span>
                <span className="font-semibold text-zinc-950 tabular-nums">
                  {formatCurrency(stats.totalNetPay, hideAmounts)}
                </span>
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl surface-inset p-3">
                <p className="text-2xs text-zinc-400">Taux Semaine</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {hideAmounts
                    ? '•• €/h'
                    : `${formatNumber(stats.weekHourly, 2)} €/h`}
                </p>
              </div>
              <div className="rounded-xl surface-inset p-3">
                <p className="text-2xs text-zinc-400">Taux Week-End</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {hideAmounts
                    ? '•• €/h'
                    : `${formatNumber(stats.weekendHourly, 2)} €/h`}
                </p>
              </div>
              <div className="rounded-xl surface-inset p-3">
                <p className="text-2xs text-zinc-400">Trajets groupés</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {stats.groupedRuns}{' '}
                  <span className="text-2xs font-normal text-zinc-500">
                    ({stats.totalRuns > 0 ? Math.round((stats.groupedRuns / stats.totalRuns) * 100) : 0}%)
                  </span>
                </p>
              </div>
              <div className="rounded-xl surface-inset p-3">
                <p className="text-2xs text-zinc-400">Distance totale</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {formatNumber(stats.totalDistance, 0)} km
                </p>
              </div>
            </div>

            <div className="rounded-xl surface-inset p-3">
              <p className="text-2xs text-zinc-400">
                Volume global
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-2xs">
                <div className="min-w-0">
                  <p className="text-zinc-500">Trajets</p>
                  <p className="stat-number mt-0.5 truncate text-sm font-medium text-zinc-950">
                    {stats.totalRuns.toLocaleString('fr-FR')}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-zinc-500">Courses</p>
                  <p className="stat-number mt-0.5 truncate text-sm font-medium text-zinc-950">
                    {stats.totalOrders.toLocaleString('fr-FR')}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-zinc-500">Moy. / trajet</p>
                  <p className="stat-number mt-0.5 truncate text-sm font-medium text-zinc-950">
                    {formatCurrency(stats.avgPerRun, hideAmounts)}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Recent Shifts & Upcoming */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Shifts</CardTitle>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onNavigate('planning')}
            >
              Voir tout
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {nextShift && (
              <div className="surface-inset rounded-xl px-3 py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium text-zinc-900">
                    À venir · {nextShift.Date}
                  </p>
                  <p className="text-2xs text-zinc-500">
                    {nextShift.TYPE} · {formatNumber(nextShift.Heure, 1)}h prévues
                  </p>
                </div>
                <Badge variant="outline">Planifié</Badge>
              </div>
            )}

            <div className="divide-y divide-zinc-950/[0.05]">
              {stats.recentShifts.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-zinc-900 tabular-nums">
                      {s.Date}
                    </p>
                    <p className="text-2xs text-zinc-500 tabular-nums">
                      {s.TYPE} · {formatNumber(s.Heure, 2)}h
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold text-zinc-950">
                      {formatCurrency(s.total, hideAmounts)}
                    </p>
                    <p className="text-2xs text-zinc-500">
                      {hideAmounts ? '•• €/h' : `${formatNumber(s.hourly, 2)} €/h`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
