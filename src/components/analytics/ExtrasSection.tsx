import { useMemo, useState } from 'react';
import type { DeliveryRun, PeriodGranularity, PeriodSummary } from '../../types/database';
import { WEEKDAYS_ORDERED, formatCurrency, formatNumber } from '../../lib/analytics';
import type { ChartPreferences } from '../../lib/chartPreferences';
import { PeriodBarChart } from '../PeriodBarChart';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import type { PeriodPoint } from './periods';
import { FigureRow, GranularityTabs, type Figure } from './shared';

const EXTRA_SERIES = [
  { dataKey: 'bonuses', label: 'Primes', color: 'var(--chart-primary)' },
  { dataKey: 'tips', label: 'Pourboires', color: 'var(--chart-secondary)' },
];
const TOP_DAYS = 6;
/** Below, the average tip of a weekday means nothing. */
const MIN_WEEKDAY_ORDERS = 20;

interface ExtrasSectionProps {
  runs: DeliveryRun[];
  days: PeriodSummary[];
  points: PeriodPoint[];
  granularity: PeriodGranularity;
  onGranularityChange: (granularity: PeriodGranularity) => void;
  chartPreferences: ChartPreferences;
  hideAmounts: boolean;
}

export function ExtrasSection({
  runs,
  days,
  points,
  granularity,
  onGranularityChange,
  chartPreferences,
  hideAmounts,
}: ExtrasSectionProps) {
  const [ranking, setRanking] = useState('tips');

  const figures = useMemo(() => {
    const runCount = runs.filter((run) => run.orderCount > 0).length;
    const tipped = runs.filter((run) => run.tip > 0);
    const boosted = runs.filter((run) => run.bonus > 0);
    const tips = tipped.reduce((sum, run) => sum + run.tip, 0);
    const bonuses = boosted.reduce((sum, run) => sum + run.bonus, 0);
    const result: Figure[] = [
      {
        label: 'Pourboires',
        value: formatCurrency(tips, hideAmounts),
        detail: `${formatNumber(runCount > 0 ? (tipped.length / runCount) * 100 : 0, 0)}% des trajets`,
      },
      {
        label: 'Pourboire moyen',
        value: formatCurrency(tipped.length > 0 ? tips / tipped.length : 0, hideAmounts),
        detail: `${tipped.length} trajets`,
      },
    ];
    if (tipped.length > 0) {
      const best = tipped.reduce((a, b) => (b.tip > a.tip ? b : a));
      result.push({
        label: 'Meilleur pourboire',
        value: formatCurrency(best.tip, hideAmounts),
        detail: `${best.restaurants.join(' + ')} · ${best.date}`,
      });
    }
    result.push({
      label: 'Primes',
      value: formatCurrency(bonuses, hideAmounts),
      detail: `${boosted.length} trajets · ${new Set(boosted.map((run) => run.date)).size} jours`,
    });
    return result;
  }, [runs, hideAmounts]);

  const rankings = useMemo(() => {
    const top = (key: 'tips' | 'bonuses') =>
      days
        .filter((day) => day[key] > 0)
        .sort((a, b) => b[key] - a[key])
        .slice(0, TOP_DAYS)
        .map((day) => ({
          key: day.key,
          label: day.subLabel,
          detail: `${day.ordersCount} cmd`,
          value: formatCurrency(day[key], hideAmounts),
        }));
    const weekdays = WEEKDAYS_ORDERED.map(({ dayIndex, dayName }) => {
      const same = days.filter((day) => day.startDate.getDay() === dayIndex);
      const orders = same.reduce((sum, day) => sum + day.ordersCount, 0);
      const tips = same.reduce((sum, day) => sum + day.tips, 0);
      return { dayName, orders, tips, perOrder: orders > 0 ? tips / orders : 0 };
    })
      .filter((day) => day.orders >= MIN_WEEKDAY_ORDERS && day.tips > 0)
      .sort((a, b) => b.perOrder - a.perOrder)
      .map((day) => ({
        key: day.dayName,
        label: day.dayName,
        detail: `${day.orders} cmd`,
        value: `${formatCurrency(day.perOrder, hideAmounts)} / cmd`,
      }));
    return [
      { id: 'tips', label: 'Pourboires', rows: top('tips') },
      { id: 'bonuses', label: 'Primes', rows: top('bonuses') },
      { id: 'weekdays', label: 'Par jour', rows: weekdays },
    ].filter((list) => list.rows.length > 0);
  }, [days, hideAmounts]);

  if (rankings.length === 0) {
    return (
      <Card>
        <CardContent className="p-5 text-xs text-[var(--muted)]">
          Aucun pourboire ni aucune prime pour l’instant. Ils sont lus sur les captures à l’import.
        </CardContent>
      </Card>
    );
  }
  const shown = rankings.find(({ id }) => id === ranking) ?? rankings[0];

  return (
    <div className="space-y-3 sm:space-y-4">
      <Card>
        <CardContent className="p-4 sm:p-5">
          <FigureRow figures={figures} className="grid-cols-2 lg:grid-cols-4" />
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 items-start gap-3 sm:gap-4 xl:grid-cols-12">
        <Card className="min-w-0 xl:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
            <CardTitle>Pourboires et primes</CardTitle>
            <GranularityTabs value={granularity} onChange={onGranularityChange} />
          </CardHeader>
          <CardContent>
            <PeriodBarChart
              data={points.map((point) => ({ ...point, value: point.tips + point.bonuses }))}
              series={EXTRA_SERIES}
              unit="€"
              height={260}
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
          </CardContent>
        </Card>
        <Card className="min-w-0 xl:col-span-5">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-2">
            <CardTitle>Meilleurs jours</CardTitle>
            <Tabs value={shown.id} onValueChange={setRanking} className="w-full sm:w-auto">
              <TabsList aria-label="Classement">
                {rankings.map(({ id, label }) => (
                  <TabsTrigger key={id} value={id}>
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent>
            <ol className="divide-y divide-[var(--line)] text-xs tabular-nums">
              {shown.rows.map((row) => (
                <li key={row.key} className="flex items-baseline gap-3 py-2.5">
                  <span className="min-w-0 flex-1 text-[var(--ink)]">{row.label}</span>
                  <span className="text-2xs text-[var(--muted)]">{row.detail}</span>
                  <span className="font-medium text-[var(--ink)]">{row.value}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
