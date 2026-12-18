import { useMemo } from 'react';
import type { DeliveryRun, PlanningEntry } from '../../types/database';
import { formatCurrency, formatNumber } from '../../lib/analytics';
import { buildRecords, findLatestRecord, getChases, type PersonalRecord, type RecordGroup } from '../../lib/records';
import type { ServiceStats } from '../../lib/services';
import { formatDuration } from '../../lib/week';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { LinkRow } from '../ui/list-row';
import { Overview } from '../ui/overview';
import { openPeriod } from './sections';
import { formatMetric } from './shared';

const GROUPS: RecordGroup[] = ['Gains', 'Rendement', 'Volume', 'Séries'];

const GROUP_NOTES: Partial<Record<RecordGroup, string>> = {
  Gains: 'Pourboires compris, sauf meilleure heure : courses seules',
  Rendement: 'Meilleur taux horaire, hors pourboires',
  Séries: 'Bon jour : au-dessus de votre moyenne de ce jour de semaine',
};

function formatRecord(value: number, unit: PersonalRecord['unit'], hideAmounts: boolean): string {
  switch (unit) {
    case 'money':
      return formatCurrency(value, hideAmounts);
    case 'rate':
      return formatMetric(value, 'payPerHour', hideAmounts);
    case 'orders':
      return `${formatNumber(value, 0)} cmd`;
    case 'distance':
      return `${formatNumber(value, 1)} km`;
    case 'hours':
      return formatDuration(value);
    case 'days':
      return `${formatNumber(value, 0)} jours`;
  }
}

interface RecordsSectionProps {
  runs: DeliveryRun[];
  shifts: PlanningEntry[];
  services: ServiceStats[];
  hideAmounts: boolean;
}

export function RecordsSection({ runs, shifts, services, hideAmounts }: RecordsSectionProps) {
  const { records, latest, chases } = useMemo(() => {
    const records = buildRecords(runs, shifts, services);
    return { records, latest: findLatestRecord(records), chases: getChases(records, runs, shifts) };
  }, [runs, shifts, services]);

  if (records.length === 0) {
    return (
      <Card>
        <CardContent className="p-5 text-[13px] text-[var(--muted)]">
          Les records s’affichent après quelques journées importées.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="stack">
      {latest && (
        <Overview
          hero={{
            label: `Dernier record battu : ${latest.title.toLowerCase()}`,
            value: formatRecord(latest.value, latest.unit, hideAmounts),
            pills: [
              latest.label,
              ...(latest.previous ? [`avant : ${formatRecord(latest.previous.value, latest.unit, hideAmounts)}`] : []),
            ],
            onOpen: () => openPeriod(latest.periodKey),
          }}
          tiles={chases.map(({ label, current, record }) => ({
            label,
            value: formatCurrency(current, hideAmounts),
            note:
              current >= record
                ? 'votre record'
                : `${formatNumber((current / record) * 100, 0)} % du record`,
            fill: Math.min(1, current / record),
          }))}
        />
      )}
      <div className="grid grid-cols-1 items-start gap-[var(--bento-gap)] xl:grid-cols-2">
        {GROUPS.map((group) => {
          const rows = records.filter((record) => record.group === group);
          if (rows.length === 0) return null;
          return (
            <Card key={group} className="min-w-0">
              <CardHeader className="pb-1">
                <CardTitle>{group}</CardTitle>
                {GROUP_NOTES[group] && (
                  <p className="mt-1 text-[13px] text-[var(--muted)]">{GROUP_NOTES[group]}</p>
                )}
              </CardHeader>
              <CardContent>
                <ul className="rows-flush divide-y divide-[var(--line)]">
                  {rows.map((record) => (
                    <li key={record.id}>
                      <LinkRow
                        hint="Voir les courses"
                        // A streak covers several days: no single period to open.
                        onClick={group === 'Séries' ? undefined : () => openPeriod(record.periodKey)}
                        // The card already says it is a rate.
                        title={record.title.replace(/^Meilleur taux /, '')}
                        meta={record.label}
                        value={formatRecord(record.value, record.unit, hideAmounts)}
                        valueMeta={
                          record.average
                            ? `moy. ${formatRecord(record.average, record.unit, hideAmounts)}`
                            : record.previous && `avant ${formatRecord(record.previous.value, record.unit, hideAmounts)}`
                        }
                      />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
