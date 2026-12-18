import type { ReactNode } from 'react';
import type { AnalyticsRecords, PeriodGranularity, PeriodSummary, WeekdayStat } from '../../types/database';
import { formatCurrency, formatNumber } from '../../lib/analytics';
import type { ChartPreferences } from '../../lib/chartPreferences';
import { PeriodBarChart } from '../PeriodBarChart';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { formatDuration } from '../../lib/week';
import type { ServiceStats } from '../../lib/services';
import { ProgressCard } from './ProgressCard';
import { openPeriod } from './sections';
import { GranularityTabs, formatMetric } from './shared';
import { Money } from '../ui/money';
import { Overview, type TileFigure } from '../ui/overview';
import type { PeriodPoint } from './periods';

const HOURLY_SERIES = [
  { dataKey: 'value', label: 'Taux horaire', color: 'var(--chart-secondary)' },
];

/** Days drawn beside the best one. */
const BAR_DAYS = 30;

interface TrendsSectionProps {
  services: ServiceStats[];
  days: PeriodSummary[];
  points: PeriodPoint[];
  weekdays: WeekdayStat[];
  records: AnalyticsRecords;
  granularity: PeriodGranularity;
  onGranularityChange: (granularity: PeriodGranularity) => void;
  chartPreferences: ChartPreferences;
  hideAmounts: boolean;
}

function HourlyTooltip({
  title,
  rate,
  hideAmounts,
  children,
}: {
  title: string;
  rate: number;
  hideAmounts: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1 tabular-nums">
      <p className="font-semibold text-[var(--ink)]">{title}</p>
      <p>{formatMetric(rate, 'payPerHour', hideAmounts)}</p>
      <p className="text-[var(--muted)]">{children}</p>
    </div>
  );
}

export function TrendsSection({
  services,
  days,
  points,
  weekdays,
  records,
  granularity,
  onGranularityChange,
  chartPreferences,
  hideAmounts,
}: TrendsSectionProps) {
  const weekdayData = weekdays.map((day) => ({
    ...day,
    id: String(day.dayIndex),
    label: day.shortName,
    value: day.hourlyRate,
  }));
  const { bestDayByPay, bestDayByHourly, busiestDay } = records;
  const tiles: TileFigure[] = [];
  if (bestDayByHourly) {
    tiles.push({
      label: 'Meilleur taux horaire',
      value: formatMetric(bestDayByHourly.hourlyRate, 'payPerHour', hideAmounts),
      onOpen: () => openPeriod(bestDayByHourly.key),
      note: `${bestDayByHourly.subLabel}, en ${formatDuration(bestDayByHourly.hoursWorked)}`.replace(/ (?=\d+ h|h|\d+$)/g, '\u00a0'),
    });
  }
  if (busiestDay) {
    tiles.push({
      label: 'Journée la plus chargée',
      value: `${busiestDay.ordersCount} courses`,
      onOpen: () => openPeriod(busiestDay.key),
      note: `${busiestDay.subLabel}, ${formatNumber(busiestDay.distanceKm, 1)}\u00a0km`,
    });
  }
  const recentPay = days
    .slice()
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    .slice(-BAR_DAYS)
    .map(({ totalPay }) => totalPay);

  return (
    <div className="stack">
      {bestDayByPay && (
        <Overview
          hero={{
            label: 'Meilleure journée',
            value: <Money value={bestDayByPay.totalPay} hide={hideAmounts} />,
            pills: [
              bestDayByPay.subLabel,
              formatDuration(bestDayByPay.hoursWorked),
              `${bestDayByPay.ordersCount} courses`,
            ],
            bars: recentPay,
            onOpen: () => openPeriod(bestDayByPay.key),
          }}
          tiles={tiles}
        />
      )}
      <div className="grid grid-cols-1 gap-[var(--bento-gap)] xl:grid-cols-12">
        <Card className="min-w-0 xl:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
            <CardTitle>Taux horaire</CardTitle>
            <GranularityTabs value={granularity} onChange={onGranularityChange} />
          </CardHeader>
          <CardContent>
            <PeriodBarChart
              data={points.map((point) => ({ ...point, value: point.hourlyRate }))}
              series={HOURLY_SERIES}
              unit="€/h"
              height={260}
              hideAmounts={hideAmounts}
              preferences={chartPreferences}
              ariaLabel="Taux horaire par période. Entrée ouvre les courses de la période."
              onSelect={(point) => openPeriod(point.id)}
              renderTooltip={(point) => (
                <HourlyTooltip title={point.subLabel} rate={point.value} hideAmounts={hideAmounts}>
                  {formatCurrency(point.totalPay, hideAmounts)} · {formatNumber(point.hours, 1)} h
                </HourlyTooltip>
              )}
            />
          </CardContent>
        </Card>
        <Card className="min-w-0 xl:col-span-5">
          <CardHeader className="justify-center pb-4 xl:min-h-[72px]">
            <CardTitle>Par jour de la semaine</CardTitle>
          </CardHeader>
          <CardContent>
            <PeriodBarChart
              data={weekdayData}
              series={HOURLY_SERIES}
              unit="€/h"
              height={260}
              hideAmounts={hideAmounts}
              // Weekdays are not a timeline: no moving average.
              preferences={{ ...chartPreferences, movingAverage: false, scroll: false }}
              ariaLabel="Taux horaire par jour de la semaine"
              renderTooltip={(day) => (
                <HourlyTooltip title={day.dayName} rate={day.value} hideAmounts={hideAmounts}>
                  {formatCurrency(day.totalPay, hideAmounts)} · {formatNumber(day.hoursWorked, 1)} h ·{' '}
                  {day.ordersCount} cmd
                </HourlyTooltip>
              )}
            />
          </CardContent>
        </Card>
      </div>
      <ProgressCard services={services} hideAmounts={hideAmounts} />
    </div>
  );
}
