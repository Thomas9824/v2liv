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
import { openPeriod, openSection } from './sections';
import { FigureTiles, type TileFigure } from '../ui/overview';
import { MetricTabs, formatMetric } from './shared';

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
  const { average, figures, rankings } = useMemo(() => {
    const today = new Date();
    const total = mergeMoments('all', 'Total', days);
    const distance = days.reduce((sum, day) => sum + (day.hoursWorked > 0 ? day.distanceKm : 0), 0);
    const dayMoments = selectPeriods(days, 'day', getDayKey(today));
    const usualMinimum = getUsualMinimum(dayMoments);
    const bestHour = findBestHour(worked);
    const figures: TileFigure[] = [
      {
        label: 'Rendement',
        value: formatMetric(total.payPerHour, 'payPerHour', hideAmounts),
        note: `${formatNumber(total.hours, 0)} h travaillées`,
      },
      {
        label: 'Commandes par heure',
        value: formatNumber(total.ordersPerHour, 1),
        note: total.orders > 0 ? `une toutes les ${formatNumber(60 / total.ordersPerHour, 0)} min` : '',
      },
      {
        label: 'Gain par commande',
        value: formatCurrency(total.orders > 0 ? total.pay / total.orders : 0, hideAmounts),
        note: 'base horaire comprise',
      },
    ];
    if (usualMinimum !== null) {
      figures.push({
        label: '9 jours sur 10',
        value: formatMetric(usualMinimum, 'payPerHour', hideAmounts),
        note: 'ou plus',
      });
    }
    figures.push({
      label: 'Distance par heure',
      value: `${formatNumber(total.hours > 0 ? distance / total.hours : 0, 1)} km`,
      note: `${formatNumber(total.orders > 0 ? distance / total.orders : 0, 1)} km par commande`,
    });
    if (bestHour) {
      figures.push({
        label: 'Record en une heure',
        value: `${bestHour.orders} livrées`,
        note: `${bestHour.date.toLocaleDateString('fr-FR')} · ${formatTime(bestHour.from)}`,
      });
    }
    const periods = (granularity: 'week' | 'month', currentKey: string) =>
      selectPeriods(buildPeriodSummaries(runs, shifts, granularity), granularity, currentKey);
    return {
      average: total,
      figures,
      rankings: [
        { label: 'Service', moments: buildServiceGrid(worked) },
        { label: 'Jour', moments: buildWeekdayMoments(days) },
        { label: 'Journée', moments: dayMoments, opens: true },
        { label: 'Semaine', moments: periods('week', getISOWeekInfo(today).key), opens: true },
        { label: 'Mois', moments: periods('month', getMonthKey(today)), opens: true },
      ],
    };
  }, [runs, shifts, days, worked, hideAmounts]);

  const rows = rankings.flatMap(({ label, moments, opens = false }) => {
    const extremes = findExtremes(moments, metric);
    return extremes ? [{ label, opens, ...extremes }] : [];
  });
  // Services compare weekdays as they are paid: this is when to work, not which slot is efficient.
  const lead = rows.find(({ label }) => label === 'Service')?.best;
  const advantage = lead && average[metric] > 0 ? (lead[metric] / average[metric] - 1) * 100 : 0;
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
    <div className="stack">
      <MetricTabs value={metric} onChange={onMetricChange} />
      {lead && (
        <Card className="key-card">
          <CardContent className="grid gap-8 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12 lg:p-8">
            <div className="flex flex-col justify-between gap-6">
              <p className="card-title">
                {metric === 'payPerHour' ? 'Votre heure vaut le plus' : 'Vous livrez le plus'}
              </p>
              <div>
                <p className="key-amount text-[2.5rem] sm:text-6xl">
                  {lead.label}
                </p>
                <p className="mt-4 text-[15px] tabular-nums text-[var(--ink-soft)]">
                  {formatMetric(lead[metric], metric, hideAmounts)}
                  {advantage >= 1 && `, ${formatNumber(advantage, 0)} % de plus que votre moyenne`}
                </p>
              </div>
            </div>
            {bestShifts.length > 0 && (
              <div>
                <h3 className="card-title">Meilleur créneau, jour par jour</h3>
                <ul className="mt-2 divide-y divide-[var(--line)]">
                  {bestShifts.map(({ label, best }) => (
                    <li key={label} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-3 py-3">
                      <span className="text-[13px] text-[var(--muted)]">{label}</span>
                      <span className="text-[15px] font-semibold tabular-nums text-[var(--ink)]">{best.label}</span>
                      <span className="text-right text-[13px] font-semibold tabular-nums text-[var(--accent-text)]">
                        {formatMetric(best[metric], metric, hideAmounts)}
                      </span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => openSection('creneaux')}
                  className="group mt-1 flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[var(--ink)] sm:min-h-9"
                >
                  Comparer tous les créneaux
                  <ChevronRight size={15} aria-hidden="true" className="link-row-arrow" />
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      <div className="grid gap-[var(--bento-gap)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <FigureTiles figures={figures} className="sm:grid-cols-3 xl:grid-cols-2" />
        <Card className="min-w-0">
          <CardHeader className="pb-1">
            <CardTitle>Les extrêmes</CardTitle>
          </CardHeader>
          <CardContent>
            <div
              aria-hidden="true"
              className="grid grid-cols-[60px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 pb-1 pt-2 text-[13px] text-[var(--muted)] sm:grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)]"
            >
              <span />
              <span>Meilleur</span>
              <span>Plus creux</span>
            </div>
            <ul className="divide-y divide-[var(--line)]">
              {rows.map(({ label, opens, best, worst }) => (
                <li key={label} className="grid grid-cols-[60px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 py-3 sm:grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)]">
                  <p className="text-[13px] leading-5 text-[var(--muted)]">{label}</p>
                  {[
                    { name: 'Meilleur', moment: best, tone: 'font-semibold text-[var(--accent-text)]' },
                    { name: 'Plus creux', moment: worst, tone: 'font-medium text-[var(--muted)]' },
                  ].map(({ name, moment, tone }) => {
                    const title = `${moment.orders} commandes en ${formatNumber(moment.hours, 1)} h`;
                    const content = (
                      <>
                        <span className="sr-only">{name} : </span>
                        <span className={`stat-number block text-[15px] leading-5 ${tone}`}>
                          {formatMetric(moment[metric], metric, hideAmounts)}
                        </span>
                        <span className="mt-0.5 block text-[13px] text-[var(--ink-soft)]">
                          {moment.label}
                        </span>
                      </>
                    );
                    return opens ? (
                      <button
                        key={name}
                        type="button"
                        title={`${title}. Voir les courses`}
                        onClick={() => openPeriod(moment.key)}
                        className="text-link min-w-0 self-start"
                      >
                        {content}
                      </button>
                    ) : (
                      <div key={name} title={title} className="min-w-0">
                        {content}
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
