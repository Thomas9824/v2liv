import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PeriodGranularity, PeriodSummary } from '../types/database';
import { formatCurrency, formatNumber } from '../lib/analytics';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface RevenueFlowChartProps {
  summaries: PeriodSummary[];
  granularity: PeriodGranularity;
  onGranularityChange: (g: PeriodGranularity) => void;
  hideAmounts: boolean;
}

export function RevenueFlowChart({
  summaries,
  granularity,
  onGranularityChange,
  hideAmounts,
}: RevenueFlowChartProps) {
  const chartData = useMemo(() => {
    if (granularity === 'day') return summaries.slice(-21);
    if (granularity === 'week') return summaries.slice(-16);
    return summaries;
  }, [summaries, granularity]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <CardTitle>Revenus détaillés (Base 7,50 €/h + Courses)</CardTitle>
          <div className="mt-2 flex items-center gap-4 text-[11px] text-zinc-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-[var(--chart-primary)]" />
              Base horaire (7,50 €/h)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-[var(--chart-secondary)]" />
              Gains courses
            </span>
          </div>
        </div>

        <Tabs
          value={granularity}
          onValueChange={(v) => onGranularityChange(v as PeriodGranularity)}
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
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 8, right: 4, left: -14, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--line)"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--muted)', fontSize: 11 }}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--muted)', fontSize: 11 }}
                tickFormatter={(v) => (hideAmounts ? '••' : `${v}€`)}
              />
              <Tooltip
                cursor={{ fill: 'var(--surface-muted)' }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const row = payload[0].payload as PeriodSummary;
                  return (
                    <div className="surface-card min-w-[200px] rounded-[3px] px-3.5 py-2.5 text-xs shadow-[0_12px_32px_rgba(17,17,19,0.12)]">
                      <p className="font-semibold text-zinc-950 mb-2">
                        {row.subLabel}
                      </p>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-zinc-500">
                            <span className="h-2 w-2 rounded-[2px] bg-[var(--chart-primary)]" />
                            Fixe ({formatNumber(row.hoursWorked, 1)}h)
                          </span>
                          <span className="font-medium text-zinc-900 tabular-nums">
                            {formatCurrency(row.basePay, hideAmounts)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-zinc-500">
                            <span className="h-2 w-2 rounded-[2px] bg-[var(--chart-secondary)]" />
                            Courses ({row.runsCount})
                          </span>
                          <span className="font-medium text-zinc-900 tabular-nums">
                            {formatCurrency(row.deliveryPay, hideAmounts)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 border-t border-zinc-100 pt-1.5 mt-1.5 font-semibold text-zinc-950">
                          <span>Total net</span>
                          <span className="tabular-nums">
                            {formatCurrency(row.totalPay, hideAmounts)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-[11px] text-zinc-500 pt-0.5">
                          <span>
                            {row.ordersCount} cmd · {formatNumber(row.distanceKm, 1)} km
                          </span>
                          <span className="font-medium text-zinc-700 tabular-nums">
                            {hideAmounts ? '•• €/h' : `${formatNumber(row.hourlyRate, 2)} €/h`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="basePay"
                stackId="pay"
                fill="var(--chart-primary)"
                radius={[0, 0, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="deliveryPay"
                stackId="pay"
                fill="var(--chart-secondary)"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
