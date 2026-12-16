import { formatNumber } from '../../lib/analytics';
import type { Metric } from '../../lib/insights';
import type { PeriodGranularity } from '../../types/database';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';

export function formatMetric(value: number, metric: Metric, hideAmounts: boolean): string {
  if (metric === 'ordersPerHour') return `${formatNumber(value, 1)} cmd/h`;
  return hideAmounts ? '•• €/h' : `${formatNumber(value, 2)} €/h`;
}

export function MetricTabs({ value, onChange }: { value: Metric; onChange: (metric: Metric) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-[13px] text-[var(--muted)]">Hors pourboires</p>
      <Tabs
        value={value}
        onValueChange={(metric) => onChange(metric as Metric)}
        className="w-full sm:w-auto"
      >
        <TabsList aria-label="Comparer par">
          <TabsTrigger value="payPerHour">Gain par heure</TabsTrigger>
          <TabsTrigger value="ordersPerHour">Commandes par heure</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  );
}

export function GranularityTabs({
  value,
  onChange,
}: {
  value: PeriodGranularity;
  onChange: (granularity: PeriodGranularity) => void;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(granularity) => onChange(granularity as PeriodGranularity)}
      className="w-full sm:w-auto"
    >
      <TabsList aria-label="Période">
        <TabsTrigger value="day">Jour</TabsTrigger>
        <TabsTrigger value="week">Semaine</TabsTrigger>
        <TabsTrigger value="month">Mois</TabsTrigger>
        <TabsTrigger value="year">Année</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
