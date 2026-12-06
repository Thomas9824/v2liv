import { useMemo } from 'react';
import { Eye, EyeOff, ArrowUpRight, ArrowDownRight } from 'lucide-react';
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
  parseFrenchDate,
  splitPlanningByDate,
} from '../lib/analytics';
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
}

export function DashboardView({
  runs,
  planning,
  granularity,
  onGranularityChange,
  hideAmounts,
  onToggleHide,
  onNavigate,
}: DashboardViewProps) {
  const { realized, upcoming } = useMemo(
    () => splitPlanningByDate(planning),
    [planning]
  );

  const periodSummaries = useMemo(
    () => buildPeriodSummaries(runs, realized, granularity),
    [runs, realized, granularity]
  );

  const monthlySummaries = useMemo(
    () => buildPeriodSummaries(runs, realized, 'month'),
    [runs, realized]
  );

  const stats = useMemo(() => {
    const totalDeliveryPay = runs.reduce((acc, r) => acc + r.gainReal, 0);
    const totalDistance = runs.reduce((acc, r) => acc + r.distanceReal, 0);
    const totalOrders = runs.reduce((acc, r) => acc + r.orderCount, 0);
    const groupedRuns = runs.filter((r) => r.orderCount > 1).length;

    const totalHours = realized.reduce((acc, p) => acc + Number(p.Heure ?? 0), 0);
    const totalBasePay = totalHours * HOURLY_BASE_RATE;
    const totalNetPay = totalBasePay + totalDeliveryPay;
    const hourlyRate = totalHours > 0 ? totalNetPay / totalHours : 0;
    const avgPerRun = runs.length > 0 ? totalDeliveryPay / runs.length : 0;
    const euroPerKm = totalDistance > 0 ? totalDeliveryPay / totalDistance : 0;
    const baseSharePct = totalNetPay > 0 ? (totalBasePay / totalNetPay) * 100 : 0;

    // Month-over-month comparison using the last 2 full/active months
    const currentMonth = monthlySummaries[monthlySummaries.length - 1];
    const prevMonth = monthlySummaries[monthlySummaries.length - 2];
    const momDelta =
      prevMonth && prevMonth.totalPay > 0 && currentMonth
        ? ((currentMonth.totalPay - prevMonth.totalPay) / prevMonth.totalPay) * 100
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
    for (const p of realized) {
      const h = Number(p.Heure ?? 0);
      const dayCourses = datePayMap.get(p.Date) ?? 0;
      const dayTotal = h * HOURLY_BASE_RATE + dayCourses;
      if (p.TYPE.toLowerCase().includes('week')) {
        weekendHours += h;
        weekendPay += dayTotal;
      } else {
        weekHours += h;
        weekPay += dayTotal;
      }
    }

    // Recent realized shifts sorted newest first
    const recentShifts = realized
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
      totalBasePay,
      totalNetPay,
      totalDistance,
      totalOrders,
      groupedRuns,
      totalHours,
      hourlyRate,
      avgPerRun,
      euroPerKm,
      baseSharePct,
      currentMonth,
      momDelta,
      weekHourly: weekHours > 0 ? weekPay / weekHours : 0,
      weekendHourly: weekendHours > 0 ? weekendPay / weekendHours : 0,
      recentShifts,
    };
  }, [runs, realized, monthlySummaries]);

  return (
    <div className="dashboard-layout grid grid-cols-1 gap-4 xl:grid-cols-12 xl:gap-5">
      {/* Left Main Column */}
      <div className="xl:col-span-8 space-y-5">
        {/* 3 Monochrome KPI Cards */}
        <div className="dashboard-kpis grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <Card className="accent-panel revenue-net-card col-span-2 border-transparent sm:col-span-1">
            <CardContent className="relative z-10 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--accent-ink)]/70">
                  Revenu Net Total
                </span>
                <button
                  onClick={onToggleHide}
                  className="cursor-pointer text-[var(--accent-ink)]/65 transition-colors hover:text-[var(--accent-ink)]"
                  title={hideAmounts ? 'Afficher' : 'Masquer'}
                  aria-label={hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
                >
                  {hideAmounts ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="stat-number mt-3 text-2xl font-medium text-[var(--accent-ink)] sm:text-[26px]">
                {formatCurrency(stats.totalNetPay, hideAmounts)}
              </p>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-[var(--accent-ink)]/70">
                <Badge variant="outline" className="gap-0.5 border-[var(--accent-ink)]/20 bg-transparent text-[var(--accent-ink)]">
                  {stats.momDelta >= 0 ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {stats.momDelta >= 0 ? '+' : ''}
                  {formatNumber(stats.momDelta, 1)}%
                </Badge>
                <span>mois en cours vs préc.</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 sm:p-5">
              <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                Taux Horaire Réel
              </span>
              <p className="stat-number mt-3 text-xl font-medium text-zinc-950 sm:text-[26px]">
                {hideAmounts
                  ? '•• €/h'
                  : `${formatNumber(stats.hourlyRate, 2)} €/h`}
              </p>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-zinc-500 tabular-nums">
                <Badge variant="subtle">
                  7,50€ + {formatNumber(stats.hourlyRate - HOURLY_BASE_RATE, 2)}€
                </Badge>
                <span>{formatNumber(stats.totalHours, 1)}h effectuées</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 sm:p-5">
              <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                Trajets & Rentabilité
              </span>
              <p className="stat-number mt-3 text-xl font-medium text-zinc-950 sm:text-[26px]">
                {runs.length.toLocaleString('fr-FR')}
                <span className="ml-1 font-sans text-[11px] tracking-tight">
                  trajets
                </span>
              </p>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-zinc-500 tabular-nums">
                <Badge variant="subtle">
                  {formatNumber(stats.euroPerKm, 2)} €/km
                </Badge>
                <span>
                  {formatCurrency(stats.avgPerRun, hideAmounts)} / trajet
                </span>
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
        />

        {/* Period Breakdown Table (Jour / Semaine / Mois / Année) */}
        <PeriodBreakdownTable
          summaries={periodSummaries}
          granularity={granularity}
          onGranularityChange={onGranularityChange}
          runs={runs}
          planning={planning}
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
            <CardTitle>Structure des Revenus</CardTitle>
            <p className="text-xs text-zinc-500">
              Répartition base horaire (7,50 €/h) et primes courses
            </p>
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
              <div className="flex justify-between text-[11px] text-zinc-500 tabular-nums">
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
                <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-400">Taux Semaine</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {hideAmounts
                    ? '•• €/h'
                    : `${formatNumber(stats.weekHourly, 2)} €/h`}
                </p>
              </div>
              <div className="rounded-xl surface-inset p-3">
                <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-400">Taux Week-End</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {hideAmounts
                    ? '•• €/h'
                    : `${formatNumber(stats.weekendHourly, 2)} €/h`}
                </p>
              </div>
              <div className="rounded-xl surface-inset p-3">
                <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-400">Trajets groupés</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {stats.groupedRuns}{' '}
                  <span className="text-[11px] font-normal text-zinc-500">
                    ({runs.length > 0 ? Math.round((stats.groupedRuns / runs.length) * 100) : 0}%)
                  </span>
                </p>
              </div>
              <div className="rounded-xl surface-inset p-3">
                <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-400">Distance totale</p>
                <p className="stat-number mt-1.5 text-sm font-medium text-zinc-950">
                  {formatNumber(stats.totalDistance, 0)} km
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Recent Shifts & Upcoming */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Derniers Shifts</CardTitle>
              <p className="mt-1 text-xs text-zinc-500">
                Performance réelle par journée
              </p>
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
            {upcoming.length > 0 && (
              <div className="rounded-xl border border-dashed border-zinc-950/15 bg-zinc-50/70 px-3 py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium text-zinc-900">
                    À venir · {upcoming[0].Date}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {upcoming[0].TYPE} · {formatNumber(upcoming[0].Heure, 1)}h prévues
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
                    <p className="text-[11px] text-zinc-500 tabular-nums">
                      {s.TYPE} · {formatNumber(s.Heure, 2)}h
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold text-zinc-950">
                      {formatCurrency(s.total, hideAmounts)}
                    </p>
                    <p className="text-[11px] text-zinc-500">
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
