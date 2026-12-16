import { useMemo, useState } from 'react';
import { Bike, Plus } from 'lucide-react';
import type {
  DeliveryRun,
  NavTab,
  PeriodGranularity,
  PeriodSummary,
  PlanningEntry,
} from '../types/database';
import {
  HOURLY_BASE_RATE,
  buildPeriodSummaries,
  formatCurrency,
  formatNumber,
  getDayKey,
  getMonthKey,
  parseFrenchDate,
  splitPlanningByDate,
} from '../lib/analytics';
import type { ChartPreferences } from '../lib/chartPreferences';
import { dayPeriod, monthPeriod, weekPeriod, yearPeriod, type Period } from '../lib/search';
import { getMonthToDateChange } from '../lib/compare';
import { getNextShiftAnswer } from '../lib/nextShift';
import { buildWeek, estimateShift, getShiftRates } from '../lib/week';
import { RevenueFlowChart } from './RevenueFlowChart';
import { PeriodBreakdownTable } from './PeriodBreakdownTable';
import { HistoryCard } from './HistoryCard';
import { IncomeGauge } from './IncomeGauge';
import { WeekPanel } from './WeekPanel';
import { Money } from './ui/money';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { NightCard } from './ui/overview';
import { Pill, Tile, TrendPill } from './ui/tile';

const UPCOMING_SHIFTS = 2;
const RECENT_SHIFTS = 4;

interface DashboardViewProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  granularity: PeriodGranularity;
  onGranularityChange: (g: PeriodGranularity) => void;
  hideAmounts: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenCourses: (query: string, period: Period) => void;
  onOpenImport: () => void;
  chartPreferences: ChartPreferences;
}

const PERIODS: Record<PeriodGranularity, (start: Date) => Period> = {
  day: dayPeriod,
  week: weekPeriod,
  month: (start) => monthPeriod(start.getFullYear(), start.getMonth()),
  year: (start) => yearPeriod(start.getFullYear()),
};

function EmptyDashboard({ onOpenImport, onNavigate }: Pick<DashboardViewProps, 'onOpenImport' | 'onNavigate'>) {
  return (
    <section className="accent-panel week-panel flex flex-col items-start justify-between gap-10">
      <div>
        <h2 className="font-display max-w-[14ch] text-4xl font-semibold leading-[1.05] sm:text-6xl">
          Importez vos premières captures
        </h2>
        <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed">
          Choisissez les captures de votre historique de livraisons. V2Liv les lit sur cet appareil,
          vous vérifiez, et vos revenus apparaissent ici.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onOpenImport} className="week-cta">
          <Plus size={18} strokeWidth={2} aria-hidden="true" />
          Importer des captures
        </button>
        <button
          type="button"
          onClick={() => onNavigate('planning')}
          className="week-button px-4 text-[13px] font-medium"
        >
          Ajouter un shift
        </button>
      </div>
    </section>
  );
}

export function DashboardView({
  runs,
  planning,
  granularity,
  onGranularityChange,
  hideAmounts,
  onNavigate,
  onOpenCourses,
  onOpenImport,
  chartPreferences,
}: DashboardViewProps) {
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodSummary | null>(null);
  const courseDates = useMemo(() => new Set(runs.map((run) => run.date)), [runs]);
  const realizedCourseShifts = useMemo(
    () => splitPlanningByDate(planning).realized.filter((shift) => courseDates.has(shift.Date)),
    [planning, courseDates]
  );

  const periodSummaries = useMemo(
    () => buildPeriodSummaries(runs, realizedCourseShifts, granularity),
    [runs, realizedCourseShifts, granularity]
  );

  const stats = useMemo(() => {
    const sum = (pick: (run: DeliveryRun) => number) =>
      runs.reduce((total, run) => total + pick(run), 0);
    const totalDeliveryPay = sum((run) => run.gainReal);
    const totalHours = realizedCourseShifts.reduce((acc, p) => acc + Number(p.Heure ?? 0), 0);
    const totalBasePay = totalHours * HOURLY_BASE_RATE;
    const totalNetPay = totalBasePay + totalDeliveryPay;
    const totalRuns = runs.filter((run) => run.orderCount > 0).length;
    const rates = getShiftRates(runs, realizedCourseShifts);
    return {
      totalDeliveryPay,
      totalRuns,
      totalTips: sum((run) => run.tip),
      totalBonuses: sum((run) => run.bonus),
      totalBasePay,
      totalNetPay,
      totalDistance: sum((run) => run.distanceReal),
      totalOrders: sum((run) => run.orderCount),
      groupedRuns: runs.filter((run) => run.orderCount > 1).length,
      totalHours,
      avgPerRun: totalRuns > 0 ? totalDeliveryPay / totalRuns : 0,
      weekdayHourly: rates.weekday,
      weekendHourly: rates.weekend,
    };
  }, [runs, realizedCourseShifts]);

  const month = useMemo(() => {
    const now = new Date();
    const key = getMonthKey(now);
    const summary = buildPeriodSummaries(runs, realizedCourseShifts, 'month').find(
      (item) => item.key === key
    );
    return {
      period: monthPeriod(now.getFullYear(), now.getMonth()),
      label: now.toLocaleDateString('fr-FR', { month: 'long' }),
      pay: summary?.totalPay ?? 0,
      hourly: summary?.hourlyRate ?? 0,
      change: getMonthToDateChange(buildPeriodSummaries(runs, realizedCourseShifts, 'day'), now),
    };
  }, [runs, realizedCourseShifts]);

  const week = useMemo(
    () => buildWeek(runs, planning, getShiftRates(runs, planning), new Date()),
    [runs, planning]
  );

  const shifts = useMemo(() => {
    const payByDate = new Map<string, number>();
    const ordersByDate = new Map<string, number>();
    for (const run of runs) {
      payByDate.set(run.date, (payByDate.get(run.date) ?? 0) + run.gainReal);
      ordersByDate.set(run.date, (ordersByDate.get(run.date) ?? 0) + run.orderCount);
    }
    const rates = getShiftRates(runs, planning);
    const todayKey = getDayKey(new Date());
    const dated = planning
      .flatMap((shift) => {
        const date = parseFrenchDate(shift.Date);
        return date ? [{ ...shift, date }] : [];
      })
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    return {
      upcoming: dated
        .filter(({ date, Date: day }) => getDayKey(date) >= todayKey && !courseDates.has(day))
        .slice(0, UPCOMING_SHIFTS)
        .map((shift) => ({ ...shift, expected: estimateShift(shift, rates) })),
      recent: dated
        .filter(({ Date: day }) => courseDates.has(day))
        .reverse()
        .slice(0, RECENT_SHIFTS)
        .map((shift) => {
          const total = Number(shift.Heure ?? 0) * HOURLY_BASE_RATE + (payByDate.get(shift.Date) ?? 0);
          const orders = ordersByDate.get(shift.Date) ?? 0;
          return { ...shift, total, orders, hourly: shift.Heure > 0 ? total / shift.Heure : 0 };
        }),
    };
  }, [planning, runs, courseDates]);

  if (runs.length === 0 && planning.length === 0) {
    return <EmptyDashboard onOpenImport={onOpenImport} onNavigate={onNavigate} />;
  }

  const sources = [
    {
      label: 'Courses',
      color: 'var(--part-1)',
      pay: stats.totalDeliveryPay - stats.totalTips - stats.totalBonuses,
    },
    { label: 'Base', color: 'var(--part-2)', pay: stats.totalBasePay },
    { label: 'Pourboires', color: 'var(--part-3)', pay: stats.totalTips },
    { label: 'Primes', color: 'var(--part-4)', pay: stats.totalBonuses },
  ];
  const rate = (value: number) => `${hideAmounts ? '••' : formatNumber(value, 2)} €/h`;
  const averages = [
    ['En semaine', rate(stats.weekdayHourly)],
    ['Le week-end', rate(stats.weekendHourly)],
    ['Par trajet', formatCurrency(stats.avgPerRun, hideAmounts)],
    [
      'Trajets groupés',
      `${stats.totalRuns > 0 ? Math.round((stats.groupedRuns / stats.totalRuns) * 100) : 0} %`,
    ],
    ['Distance', `${formatNumber(stats.totalDistance, 0)} km`],
  ];

  // Three columns on a computer. Below, the columns dissolve and `order` puts the cards in the
  // order of reading: the week first, then the figures, then the lists.
  return (
    <div className="@container">
      <div className="bento">
        <div className="bento-column">
          <Tile
            className="@max-[960px]:order-2"
            label={month.label}
            aside={
              month.change !== null && (
                <TrendPill value={month.change} hint="par rapport aux mêmes jours du mois dernier" />
              )
            }
            onClick={() => onOpenCourses('', month.period)}
          >
            <Money value={month.pay} hide={hideAmounts} />
          </Tile>
          <Tile
            className="@max-[960px]:order-2"
            label="En tout"
            aside={
            <Pill title={`${stats.totalOrders.toLocaleString('fr-FR')} courses`}>
              <Bike size={13} strokeWidth={2} aria-hidden="true" />
              {stats.totalOrders.toLocaleString('fr-FR')}
              <span aria-hidden="true" className="tile-wide">courses</span>
              <span className="sr-only"> courses</span>
            </Pill>
          }
            onClick={() => onNavigate('courses')}
          >
            <Money value={stats.totalNetPay} hide={hideAmounts} />
          </Tile>
          <div className="col-span-2 @max-[960px]:order-7 @min-[640px]:@max-[960px]:col-span-1">
            <IncomeGauge sources={sources} hideAmounts={hideAmounts} />
          </div>
          <Card className="col-span-2 @max-[960px]:order-8 @min-[640px]:@max-[960px]:col-span-1">
            <CardHeader>
              <CardTitle>En moyenne</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="-mt-2 divide-y divide-[var(--line)] text-[13px]">
                {averages.map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3 py-3">
                    <dt className="text-[var(--muted)]">{label}</dt>
                    <dd className="text-right font-medium tabular-nums text-[var(--ink)]">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>

        <div className="bento-column">
          <div className="col-span-2 @max-[960px]:order-1">
            <WeekPanel
              runs={runs}
              planning={planning}
              hideAmounts={hideAmounts}
              onOpenDay={(date) => onOpenCourses('', dayPeriod(date))}
              onOpenPlanning={() => onNavigate('planning')}
              onOpenImport={onOpenImport}
            />
          </div>
          <div className="contents @min-[960px]:grid @min-[960px]:grid-cols-2 @min-[960px]:gap-[var(--bento-gap)]">
            <Tile
              className="tile--tall @max-[960px]:order-3"
              label="Semaine prévue"
              fill={week.forecast > 0 ? week.earned / week.forecast : 0}
              onClick={() => onNavigate('planning')}
            >
              {hideAmounts ? '•••• €' : `${formatNumber(week.earned, 0)} €`}
              <span className="tile-detail">
                {' / '}
                {hideAmounts ? '••••' : formatNumber(week.forecast, 0)} €
              </span>
            </Tile>
            <Tile
              className="tile--tall @max-[960px]:order-3"
              label="Taux horaire"
              onClick={() => onNavigate('analytics')}
            >
              {hideAmounts ? '•• €' : `${formatNumber(month.hourly, 2)} €`}
              <span className="tile-detail">ce mois</span>
            </Tile>
          </div>
          <div className="col-span-2 min-w-0 @max-[960px]:order-6">
            <RevenueFlowChart
              summaries={periodSummaries}
              granularity={granularity}
              onGranularityChange={onGranularityChange}
              hideAmounts={hideAmounts}
              chartPreferences={chartPreferences}
              onSelect={setSelectedPeriod}
            />
          </div>
        </div>

        <div className="bento-column">
          <div className="col-span-2 min-w-0 @max-[960px]:order-5">
            <HistoryCard
              runs={runs}
              upcoming={shifts.upcoming}
              recent={shifts.recent}
              hideAmounts={hideAmounts}
              onNavigate={onNavigate}
              onOpenCourses={onOpenCourses}
            />
          </div>
          <NightCard
            {...getNextShiftAnswer(shifts.upcoming[0], hideAmounts)}
            openLabel="Ouvrir le planning"
            onOpen={() => onNavigate('planning')}
            className="col-span-2 @max-[960px]:order-4"
          />
        </div>

        <div className="col-span-2 min-w-0 @max-[960px]:order-9 @min-[960px]:col-span-3">
          <PeriodBreakdownTable
            summaries={periodSummaries}
            granularity={granularity}
            runs={runs}
            planning={realizedCourseShifts}
            hideAmounts={hideAmounts}
            selectedPeriod={selectedPeriod}
            onSelectPeriod={setSelectedPeriod}
            onOpenCourses={(period) => onOpenCourses('', PERIODS[granularity](period.startDate))}
          />
        </div>
      </div>
    </div>
  );
}
