import { useMemo } from 'react';
import type { AnalyticsRecords, DeliveryRun, PeriodSummary } from '../../types/database';
import { formatCurrency, formatNumber, getDayKey } from '../../lib/analytics';
import { navigate } from '../../lib/navigation';
import { HalfGauge } from '../IncomeGauge';
import { LinkRow } from '../ui/list-row';
import { Money } from '../ui/money';
import { Overview } from '../ui/overview';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

const RUN_TYPES = [
  { name: 'Simple', color: 'var(--chart-run-simple)' },
  { name: 'Double', color: 'var(--chart-run-double)' },
  { name: 'Triple', color: 'var(--chart-run-triple)' },
];

/** Days drawn beside the average. */
const BAR_DAYS = 30;

interface RunsSectionProps {
  runs: DeliveryRun[];
  days: PeriodSummary[];
  records: AnalyticsRecords;
  hideAmounts: boolean;
}

export function RunsSection({ runs, days, records, hideAmounts }: RunsSectionProps) {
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

  const total = types.reduce(
    (sum, { count, revenue }) => ({ count: sum.count + count, revenue: sum.revenue + revenue }),
    { count: 0, revenue: 0 }
  );
  const grouped = total.count - (types.find(({ name }) => name === 'Simple')?.count ?? 0);
  const bestType = types.reduce<(typeof types)[number] | null>(
    (best, type) => (best && best.average >= type.average ? best : type),
    null
  );
  const bestRun = [records.bestSimple, records.bestDouble, records.bestTriple].reduce(
    (best, run) => (run && (!best || run.gainReal > best.gainReal) ? run : best),
    null
  );
  const openRun = (run: DeliveryRun) =>
    navigate('courses', {
      q: run.codes.length === 1 ? run.codes[0].replace('#', '') : run.restaurants[0],
      periode: getDayKey(run.parsedDate),
    });

  return (
    <div className="stack">
      {bestType && (
        <Overview
          hero={{
            label: 'Par trajet',
            value: <Money value={total.revenue / total.count} hide={hideAmounts} />,
            pills: [`${total.count} trajets`, `${formatNumber((grouped / total.count) * 100, 0)} % groupés`],
            bars: days
              .filter((day) => day.runsCount > 0)
              .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
              .slice(-BAR_DAYS)
              .map((day) => day.deliveryPay / day.runsCount),
          }}
          tiles={[
            {
              label: 'Paie le mieux',
              value: bestType.name,
              note: `${money(bestType.average)} par trajet`,
              onOpen: () => navigate('courses', { filtre: bestType.name.toLowerCase() }),
            },
            {
              label: 'Commandes',
              value: formatNumber(types.reduce((sum, { orders }) => sum + orders, 0) / total.count, 2),
              note: 'par trajet',
            },
          ]}
          night={
            bestRun
              ? {
                  label: 'Meilleur trajet',
                  value: <Money value={bestRun.gainReal} hide={hideAmounts} />,
                  pills: [bestRun.type, [...new Set(bestRun.restaurants)].join(' + '), bestRun.date],
                  openLabel: 'Voir ce trajet',
                  onOpen: () => openRun(bestRun),
                }
              : undefined
          }
        />
      )}
      <div className="grid grid-cols-1 items-start gap-[var(--bento-gap)] xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardTitle>Types de trajets</CardTitle>
          </CardHeader>
          <CardContent>
            {types.length === 0 && (
            <p className="text-[13px] text-[var(--muted)]">Aucun trajet importé pour l’instant.</p>
          )}
          <HalfGauge sources={types.map(({ name, color, count }) => ({ label: name, color, pay: count }))} />
            <ul className="rows-flush mt-4 divide-y divide-[var(--line)]">
              {types.map((type) => (
                <li key={type.name}>
                  <LinkRow
                    onClick={() => navigate('courses', { filtre: type.name.toLowerCase() })}
                    lead={
                      <span
                        aria-hidden="true"
                        className="h-9 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: type.color }}
                      />
                    }
                    title={`${type.name}, ${formatNumber(type.share, 0)} %`}
                    meta={`${type.count} trajets · ${perKm(type.euroPerKm)}`}
                    value={`${money(type.average)} / trajet`}
                    valueMeta={`${money(type.revenue)} en tout`}
                  />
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
            <ul className="rows-flush divide-y divide-[var(--line)]">
              {list.map(({ label, run, value, detail }) => (
                <li key={label}>
                  <LinkRow
                    hint="Voir ce trajet"
                    onClick={() => openRun(run)}
                    title={label}
                    meta={`${[...new Set(run.restaurants)].join(' + ')} · ${run.date}`}
                    value={value}
                    valueMeta={detail}
                  />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
