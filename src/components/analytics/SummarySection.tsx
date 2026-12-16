import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import type { DeliveryRun, PeriodSummary, PlanningEntry } from '../../types/database';
import {
  buildPeriodSummaries,
  formatCurrency,
  formatNumber,
  getDayKey,
  getISOWeekInfo,
  getMonthKey,
} from '../../lib/analytics';
import {
  MIN_SERVICES,
  buildServiceGrid,
  buildShiftMoments,
  buildWeekdayMoments,
  findBestHour,
  findExtremes,
  getUsualMinimum,
  mergeMoments,
  selectPeriods,
  type Metric,
  type WorkedDay,
} from '../../lib/insights';
import { DAY_GROUPS } from '../../lib/shifts';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { openSection } from './sections';
import { FigureRow, MetricTabs, formatMetric, type Figure } from './shared';

const formatTime = (minutes: number) =>
  `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;

interface SummarySectionProps {
  runs: DeliveryRun[];
  shifts: PlanningEntry[];
  days: PeriodSummary[];
  worked: WorkedDay[];
  metric: Metric;
  onMetricChange: (metric: Metric) => void;
  hideAmounts: boolean;
}

export function SummarySection({
  runs,
  shifts,
  days,
  worked,
  metric,
  onMetricChange,
  hideAmounts,
}: SummarySectionProps) {
  const { figures, rankings } = useMemo(() => {
    const today = new Date();
    const total = mergeMoments('all', 'Total', days);
    const distance = days.reduce((sum, day) => sum + (day.hoursWorked > 0 ? day.distanceKm : 0), 0);
    const dayMoments = selectPeriods(days, 'day', getDayKey(today));
    const usualMinimum = getUsualMinimum(dayMoments);
    const bestHour = findBestHour(worked);
    const figures: Figure[] = [
      {
        label: 'Rendement',
        value: formatMetric(total.payPerHour, 'payPerHour', hideAmounts),
        detail: `${formatNumber(total.hours, 0)} h travaillées`,
      },
      {
        label: 'Commandes par heure',
        value: formatNumber(total.ordersPerHour, 1),
        detail: total.orders > 0 ? `une toutes les ${formatNumber(60 / total.ordersPerHour, 0)} min` : '',
      },
      {
        label: 'Gain par commande',
        value: formatCurrency(total.orders > 0 ? total.pay / total.orders : 0, hideAmounts),
        detail: 'base horaire comprise',
      },
    ];
    if (usualMinimum !== null) {
      figures.push({
        label: '9 jours sur 10',
        value: formatMetric(usualMinimum, 'payPerHour', hideAmounts),
        detail: 'ou plus',
      });
    }
    figures.push({
      label: 'Distance par heure',
      value: `${formatNumber(total.hours > 0 ? distance / total.hours : 0, 1)} km`,
      detail: `${formatNumber(total.orders > 0 ? distance / total.orders : 0, 1)} km par commande`,
    });
    if (bestHour) {
      figures.push({
        label: 'Record en une heure',
        value: `${bestHour.orders} commandes`,
        detail: `${bestHour.date.toLocaleDateString('fr-FR')} · ${formatTime(bestHour.from)}`,
      });
    }
    const periods = (granularity: 'week' | 'month', currentKey: string) =>
      selectPeriods(buildPeriodSummaries(runs, shifts, granularity), granularity, currentKey);
    return {
      figures,
      rankings: [
        { label: 'Service', moments: buildServiceGrid(worked) },
        { label: 'Jour', moments: buildWeekdayMoments(days) },
        { label: 'Journée', moments: dayMoments },
        { label: 'Semaine', moments: periods('week', getISOWeekInfo(today).key) },
        { label: 'Mois', moments: periods('month', getMonthKey(today)) },
      ],
    };
  }, [runs, shifts, days, worked, hideAmounts]);

  const rows = rankings.flatMap(({ label, moments }) => {
    const extremes = findExtremes(moments, metric);
    return extremes ? [{ label, ...extremes }] : [];
  });
  const bestShifts = useMemo(
    () =>
      DAY_GROUPS.flatMap(({ id, label }) => {
        const ranked = buildShiftMoments(worked, id).filter(({ services }) => services >= MIN_SERVICES);
        const best = findExtremes(ranked, metric)?.best;
        return best ? [{ label, best }] : [];
      }),
    [worked, metric]
  );

  return (
    <div className="space-y-3 sm:space-y-4">
      <Card>
        <CardContent className="p-4 sm:p-5">
          <FigureRow figures={figures} className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-6" />
        </CardContent>
      </Card>
      <MetricTabs value={metric} onChange={onMetricChange} />
      <div className="grid grid-cols-1 items-start gap-3 sm:gap-4 xl:grid-cols-12">
        {bestShifts.length > 0 && (
          <Card className="min-w-0 xl:order-2 xl:col-span-5">
            <CardHeader className="pb-1">
              <CardTitle>Meilleurs créneaux</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-[var(--line)]">
                {bestShifts.map(({ label, best }) => (
                  <li key={label} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-2xs text-[var(--muted)]">{label}</p>
                      <p className="mt-0.5 text-sm font-medium tabular-nums text-[var(--ink)]">{best.label}</p>
                    </div>
                    <div className="text-right">
                      <p className="stat-number text-sm font-semibold text-[var(--accent-text)]">
                        {formatMetric(best[metric], metric, hideAmounts)}
                      </p>
                      <p className="mt-0.5 text-2xs tabular-nums text-[var(--muted)]">{best.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => openSection('creneaux')}
                className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--ink)] sm:min-h-9"
              >
                Comparer tous les créneaux
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </CardContent>
          </Card>
        )}
        <Card className={`min-w-0 ${bestShifts.length > 0 ? 'xl:col-span-7' : 'xl:col-span-12'}`}>
          <CardHeader className="pb-1">
            <CardTitle>Le meilleur et le plus creux</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-[var(--line)]">
              {rows.map(({ label, best, worst }) => (
                <li key={label} className="grid grid-cols-[52px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 py-2.5 sm:grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)]">
                  <p className="pt-0.5 text-2xs text-[var(--muted)] sm:text-xs">{label}</p>
                  {[
                    { name: 'Meilleur', moment: best, tone: 'font-semibold text-[var(--accent-text)]' },
                    { name: 'Plus creux', moment: worst, tone: 'font-medium text-[var(--muted)]' },
                  ].map(({ name, moment, tone }) => (
                    <div key={name} className="min-w-0" title={`${moment.orders} cmd en ${formatNumber(moment.hours, 1)} h`}>
                      <p className={`stat-number text-sm ${tone}`}>
                        <span className="sr-only">{name} : </span>
                        {formatMetric(moment[metric], metric, hideAmounts)}
                      </p>
                      <p className="mt-0.5 text-2xs text-[var(--ink)] sm:text-xs">{moment.label}</p>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
