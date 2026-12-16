import { useMemo } from 'react';
import type { AnalyticsRecords, DeliveryRun } from '../../types/database';
import { formatCurrency, formatNumber } from '../../lib/analytics';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

const RUN_TYPES = [
  { name: 'Simple', color: 'var(--chart-run-simple)' },
  { name: 'Double', color: 'var(--chart-run-double)' },
  { name: 'Triple', color: 'var(--chart-run-triple)' },
];

const RING_SIZE = 150;
const RING_WIDTH = 22;
const RING_RADIUS = 57;
const RING_GAP = 2;

/** Repeats the list beside it, which screen readers use. */
function Donut({ parts }: { parts: Array<{ name: string; color: string; share: number }> }) {
  const length = 2 * Math.PI * RING_RADIUS;
  const gap = parts.length > 1 ? RING_GAP : 0;
  let start = 0;
  return (
    <svg
      width={RING_SIZE}
      height={RING_SIZE}
      viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
      className="mx-auto block"
      aria-hidden="true"
    >
      <g transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}>
        {parts.map(({ name, color, share }) => {
          const size = (share / 100) * length;
          const offset = -start;
          start += size;
          return (
            <circle
              key={name}
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke={color}
              strokeWidth={RING_WIDTH}
              strokeDasharray={`${Math.max(1, size - gap)} ${length}`}
              strokeDashoffset={offset}
            />
          );
        })}
      </g>
    </svg>
  );
}

interface RunsSectionProps {
  runs: DeliveryRun[];
  records: AnalyticsRecords;
  hideAmounts: boolean;
}

export function RunsSection({ runs, records, hideAmounts }: RunsSectionProps) {
  const types = useMemo(() => {
    const counted = runs.filter((run) => run.orderCount > 0).length;
    return RUN_TYPES.flatMap(({ name, color }) => {
      const same = runs.filter((run) => run.type === name);
      if (same.length === 0) return [];
      const sum = (read: (run: DeliveryRun) => number) => same.reduce((total, run) => total + read(run), 0);
      const revenue = sum((run) => run.gainReal);
      const distance = sum((run) => run.distanceReal);
      return [
        {
          name,
          color,
          count: same.length,
          share: (same.length / counted) * 100,
          orders: sum((run) => run.orderCount),
          revenue,
          average: revenue / same.length,
          euroPerKm: distance > 0 ? revenue / distance : 0,
        },
      ];
    });
  }, [runs]);

  const money = (value: number) => formatCurrency(value, hideAmounts);
  const perKm = (value: number) => (hideAmounts ? '•• €/km' : `${formatNumber(value, 2)} €/km`);
  const distance = (run: DeliveryRun) => `${formatNumber(run.distanceReal, 2)} km`;
  const list = [
    { label: 'Meilleure simple', run: records.bestSimple, value: money, detail: distance },
    { label: 'Meilleure double', run: records.bestDouble, value: money, detail: distance },
    { label: 'Meilleure triple', run: records.bestTriple, value: money, detail: distance },
  ].flatMap(({ label, run, value, detail }) =>
    run ? [{ label, run, value: value(run.gainReal), detail: detail(run) }] : []
  );
  if (records.bestEuroPerKm) {
    const run = records.bestEuroPerKm;
    list.push({ label: 'Meilleur gain par km', run, value: perKm(run.euroPerKm), detail: `${money(run.gainReal)} · ${distance(run)}` });
  }
  if (records.longestRun) {
    const run = records.longestRun;
    list.push({ label: 'Plus long trajet', run, value: distance(run), detail: money(run.gainReal) });
  }

  return (
    <div className="grid grid-cols-1 items-start gap-3 sm:gap-4 xl:grid-cols-2">
      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <CardTitle>Types de trajets</CardTitle>
        </CardHeader>
        <CardContent>
          <Donut parts={types} />
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {types.map((type) => (
              <li key={type.name} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                    <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: type.color }} />
                    {type.name}
                    <span className="text-2xs font-normal tabular-nums text-[var(--muted)]">
                      {formatNumber(type.share, 0)}%
                    </span>
                  </p>
                  <p className="mt-0.5 text-2xs tabular-nums text-[var(--muted)]">
                    {type.count} trajets · {type.orders} cmd
                  </p>
                </div>
                <div className="text-right">
                  <p className="stat-number text-sm font-semibold text-[var(--ink)]">{money(type.revenue)}</p>
                  <p className="mt-0.5 text-2xs tabular-nums text-[var(--muted)]">
                    {money(type.average)} / trajet · {perKm(type.euroPerKm)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card className="min-w-0">
        <CardHeader className="pb-1">
          <CardTitle>Records</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-[var(--line)]">
            {list.map(({ label, run, value, detail }) => (
              <li key={label} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-2xs text-[var(--muted)]">{label}</p>
                  <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--ink)]">
                    {run.restaurants.join(' + ')}
                  </p>
                  <p className="mt-0.5 text-2xs tabular-nums text-[var(--muted)]">{run.date}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="stat-number text-sm font-semibold text-[var(--ink)]">{value}</p>
                  <p className="mt-0.5 text-2xs tabular-nums text-[var(--muted)]">{detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
