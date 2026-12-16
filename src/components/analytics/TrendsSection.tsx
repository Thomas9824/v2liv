import type { ReactNode } from 'react';
import type { AnalyticsRecords, PeriodGranularity, WeekdayStat } from '../../types/database';
import { formatCurrency, formatNumber } from '../../lib/analytics';
import type { ChartPreferences } from '../../lib/chartPreferences';
import { PeriodBarChart } from '../PeriodBarChart';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { FigureRow, GranularityTabs, formatMetric, type Figure } from './shared';
import type { PeriodPoint } from './periods';

const HOURLY_SERIES = [
  { dataKey: 'value', label: 'Taux horaire', color: 'var(--chart-secondary)' },
];

interface TrendsSectionProps {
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
  const figures: Figure[] = [];
  if (bestDayByPay) {
    figures.push({
      label: 'Meilleure journée',
      value: formatCurrency(bestDayByPay.totalPay, hideAmounts),
      detail: `${bestDayByPay.subLabel} · ${formatNumber(bestDayByPay.hoursWorked, 1)} h · ${bestDayByPay.ordersCount} cmd`,
    });
  }
  if (bestDayByHourly) {
    figures.push({
      label: 'Meilleur taux horaire',
      value: formatMetric(bestDayByHourly.hourlyRate, 'payPerHour', hideAmounts),
      detail: `${bestDayByHourly.subLabel} · ${formatCurrency(bestDayByHourly.totalPay, hideAmounts)} en ${formatNumber(bestDayByHourly.hoursWorked, 1)} h`,
    });
  }
  if (busiestDay) {
    figures.push({
      label: 'Journée la plus chargée',
      value: `${busiestDay.ordersCount} commandes`,
      detail: `${busiestDay.subLabel} · ${busiestDay.runsCount} trajets · ${formatNumber(busiestDay.distanceKm, 1)} km`,
    });
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-12">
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
              ariaLabel="Taux horaire par période"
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
      {figures.length > 0 && (
        <Card>
          <CardContent className="p-4 sm:p-5">
            <FigureRow figures={figures} className="grid-cols-1 sm:grid-cols-3" />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
