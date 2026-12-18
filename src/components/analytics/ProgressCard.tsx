import { useMemo } from 'react';
import { formatNumber } from '../../lib/analytics';
import { getProgress, type ServiceStats } from '../../lib/services';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { LinkRow } from '../ui/list-row';
import { formatMetric } from './shared';

const formatChange = (change: number) => `${change > 0 ? '+' : ''}${formatNumber(change, 1)} %`;

/** The last eight weeks against the eight before, each kind of service against itself. */
export function ProgressCard({ services, hideAmounts }: { services: ServiceStats[]; hideAmounts: boolean }) {
  const progress = useMemo(() => getProgress(services), [services]);
  if (!progress) return null;
  const { change, clear, kinds } = progress;
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-1">
        <CardTitle>À conditions égales</CardTitle>
        <p className="mt-1 text-[13px] text-[var(--muted)]">
          8 dernières semaines contre les 8 d’avant, hors pourboires
        </p>
      </CardHeader>
      <CardContent>
        <p className="py-2 text-[15px] text-[var(--ink)]">
          {clear
            ? `Votre heure paie ${formatNumber(Math.abs(change), 1)} % de ${change > 0 ? 'plus' : 'moins'}.`
            : `Stable : ${formatChange(change)}, un écart trop faible pour conclure.`}
        </p>
        <ul className="rows-flush divide-y divide-[var(--line)]">
          {kinds.map(({ label, before, after, services: count }) => (
            <li key={label}>
              <LinkRow
                title={label}
                meta={`${count} services récents`}
                value={formatMetric(after, 'payPerHour', hideAmounts)}
                valueMeta={`${formatChange((after / before - 1) * 100)}${hideAmounts ? '' : `, avant ${formatNumber(before, 2)}`}`}
              />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
