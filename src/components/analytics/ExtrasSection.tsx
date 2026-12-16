import { useMemo, useState } from 'react';
import type { DeliveryRun, PeriodGranularity, PeriodSummary } from '../../types/database';
import { WEEKDAYS_ORDERED, formatCurrency, formatNumber, getDayKey } from '../../lib/analytics';
import type { ChartPreferences } from '../../lib/chartPreferences';
import { PeriodBarChart } from '../PeriodBarChart';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { LinkRow, Rank } from '../ui/list-row';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import type { PeriodPoint } from './periods';
import { openPeriod } from './sections';
import { GranularityTabs } from './shared';
import { Money } from '../ui/money';
import { Overview } from '../ui/overview';

const EXTRA_SERIES = [
  { dataKey: 'bonuses', label: 'Primes', color: 'var(--chart-primary)' },
  { dataKey: 'tips', label: 'Pourboires', color: 'var(--chart-secondary)' },
];
const TOP_DAYS = 6;
/** Days drawn beside the total. */
const BAR_DAYS = 30;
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

  const { tips, tipped, bonuses, boosted, runCount } = useMemo(() => {
    const tipped = runs.filter((run) => run.tip > 0);
    const boosted = runs.filter((run) => run.bonus > 0);
    return {
      tipped,
      boosted,
      tips: tipped.reduce((sum, run) => sum + run.tip, 0),
      bonuses: boosted.reduce((sum, run) => sum + run.bonus, 0),
      runCount: runs.filter((run) => run.orderCount > 0).length,
    };
  }, [runs]);

  const rankings = useMemo(() => {
    const top = (key: 'tips' | 'bonuses') =>
      days
        .filter((day) => day[key] > 0)
        .sort((a, b) => b[key] - a[key])
        .slice(0, TOP_DAYS)
        .map((day) => ({
          key: day.key,
          onOpen: () => openPeriod(day.key, key === 'tips' ? 'pourboires' : 'primes'),
          label: day.subLabel,
          detail: `${day.ordersCount} courses`,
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
        onOpen: undefined,
        label: day.dayName,
        detail: `${day.orders} courses`,
        value: `${formatCurrency(day.perOrder, hideAmounts)} / course`,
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
  const bestTip = tipped.length > 0 ? tipped.reduce((a, b) => (b.tip > a.tip ? b : a)) : undefined;
  const tipDays = days
    .filter((day) => day.tips > 0)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    .slice(-BAR_DAYS)
    .map((day) => day.tips);
  const shown = rankings.find(({ id }) => id === ranking) ?? rankings[0];

  return (
    <div className="stack">
      <Overview
        hero={{
          label: 'Pourboires',
          value: <Money value={tips} hide={hideAmounts} />,
          pills: [
            `${tipped.length} trajets`,
            `${formatNumber(runCount > 0 ? (tipped.length / runCount) * 100 : 0, 0)} % des trajets`,
          ],
          bars: tipDays,
        }}
        tiles={[
          {
            label: 'Pourboire moyen',
            value: <Money value={tipped.length > 0 ? tips / tipped.length : 0} hide={hideAmounts} />,
            note: 'quand il y en a un',
          },
          boosted.length > 0
            ? {
                label: 'Primes',
                value: <Money value={bonuses} hide={hideAmounts} />,
                pill: `${boosted.length} trajet${boosted.length > 1 ? 's' : ''}`,
              }
            : {
                label: 'Par trajet',
                value: <Money value={runCount > 0 ? tips / runCount : 0} hide={hideAmounts} />,
                note: 'avec ou sans pourboire',
              },
        ]}
        night={
          bestTip && {
            label: 'Meilleur pourboire',
            value: <Money value={bestTip.tip} hide={hideAmounts} />,
            pills: [[...new Set(bestTip.restaurants)].join(' + '), bestTip.date],
            onOpen: () => openPeriod(getDayKey(bestTip.parsedDate), 'pourboires'),
          }
        }
      />
      <div className="grid grid-cols-1 items-start gap-[var(--bento-gap)] xl:grid-cols-12">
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
              ariaLabel="Pourboires et primes par période. Entrée ouvre les courses de la période."
              onSelect={(point) => openPeriod(point.id)}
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
            <ol className="rows-flush divide-y divide-[var(--line)]">
              {shown.rows.map((row, index) => (
                <li key={row.key}>
                  <LinkRow
                    onClick={row.onOpen}
                    lead={<Rank value={index + 1} />}
                    title={row.label}
                    meta={row.detail}
                    value={row.value}
                  />
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
