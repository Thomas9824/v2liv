import { useMemo } from 'react';
import type { PeriodGranularity, PeriodSummary } from '../types/database';
import type { ChartPreferences } from '../lib/chartPreferences';
import { formatCurrency, formatNumber } from '../lib/analytics';
import { PeriodBarChart } from './PeriodBarChart';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface RevenueFlowChartProps {
  summaries: PeriodSummary[];
  granularity: PeriodGranularity;
  onGranularityChange: (g: PeriodGranularity) => void;
  hideAmounts: boolean;
  chartPreferences: ChartPreferences;
  onSelect: (summary: PeriodSummary) => void;
}

const SERIES = [
  { dataKey: 'basePay', label: 'Base', color: 'var(--chart-primary)' },
  { dataKey: 'deliveryPay', label: 'Courses', color: 'var(--chart-secondary)' },
];

export function RevenueFlowChart({
  summaries,
  granularity,
  onGranularityChange,
  hideAmounts,
  chartPreferences,
  onSelect,
}: RevenueFlowChartProps) {
  const data = useMemo(() => {
    const visible =
      chartPreferences.scroll || granularity === 'month' || granularity === 'year'
        ? summaries
        : summaries.slice(granularity === 'day' ? -21 : -16);
    return visible.map((summary) => ({
      ...summary,
      id: summary.key,
      value: summary.totalPay,
    }));
  }, [summaries, granularity, chartPreferences.scroll]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
        <CardTitle>Revenus</CardTitle>
        <Tabs
          value={granularity}
          onValueChange={(v) => onGranularityChange(v as PeriodGranularity)}
          className="w-full sm:w-auto"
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
        <PeriodBarChart
          data={data}
          series={SERIES}
          unit="€"
          height={260}
          hideAmounts={hideAmounts}
          preferences={chartPreferences}
          ariaLabel="Revenus par période. Les flèches choisissent une période, Entrée ouvre son détail."
          onSelect={onSelect}
          renderTooltip={(row) => (
            <div className="min-w-[180px] space-y-1 tabular-nums">
              <p className="mb-2 font-semibold text-[var(--ink)]">{row.subLabel}</p>
              <p className="flex justify-between gap-4">
                <span className="text-[var(--muted)]">
                  Base · {formatNumber(row.hoursWorked, 1)} h
                </span>
                {formatCurrency(row.basePay, hideAmounts)}
              </p>
              <p className="flex justify-between gap-4">
                <span className="text-[var(--muted)]">Courses · {row.ordersCount}</span>
                {formatCurrency(row.deliveryPay, hideAmounts)}
              </p>
              {row.tips > 0 && (
                <p className="flex justify-between gap-4 pl-3 text-2xs text-[var(--muted)]">
                  <span>Pourboires</span>
                  {formatCurrency(row.tips, hideAmounts)}
                </p>
              )}
              {row.bonuses > 0 && (
                <p className="flex justify-between gap-4 pl-3 text-2xs text-[var(--muted)]">
                  <span>Primes</span>
                  {formatCurrency(row.bonuses, hideAmounts)}
                </p>
              )}
              <p className="flex justify-between gap-4 font-semibold text-[var(--ink)]">
                <span>Total</span>
                {formatCurrency(row.totalPay, hideAmounts)}
              </p>
              <p className="flex justify-between gap-4 text-[var(--muted)]">
                <span>{formatNumber(row.distanceKm, 1)} km</span>
                {hideAmounts ? '•• €/h' : `${formatNumber(row.hourlyRate, 2)} €/h`}
              </p>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
