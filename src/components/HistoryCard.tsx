import { useState } from 'react';
import type { DeliveryRun, NavTab, PlanningEntry } from '../types/database';
import { formatCurrency, formatNumber } from '../lib/analytics';
import { formatDayName } from '../lib/display';
import { dayPeriod, type Period } from '../lib/search';
import { formatDuration } from '../lib/week';
import { Card, CardHeader, CardTitle } from './ui/card';
import { DateTile, InitialsTile, LinkRow, RowsHeading } from './ui/list-row';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { OpenButton } from './ui/tile';

const RECENT_RUNS = 7;

type DatedShift = PlanningEntry & { date: Date };

interface HistoryCardProps {
  runs: DeliveryRun[];
  upcoming: (DatedShift & { expected: number })[];
  recent: (DatedShift & { total: number; orders: number; hourly: number })[];
  hideAmounts: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenCourses: (query: string, period: Period) => void;
}

/** The last runs and shifts at a glance: searching and filtering belong to their own pages. */
export function HistoryCard({ runs, upcoming, recent, hideAmounts, onNavigate, onOpenCourses }: HistoryCardProps) {
  const [tab, setTab] = useState<'courses' | 'planning'>('courses');
  const lastRuns = runs.filter((run) => run.orderCount > 0).slice(0, RECENT_RUNS);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3 sm:pb-3">
        <CardTitle>Historique</CardTitle>
        <OpenButton
          label={tab === 'courses' ? 'Ouvrir les courses' : 'Ouvrir le planning'}
          onClick={() => onNavigate(tab)}
        />
      </CardHeader>
      <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)} className="pb-2">
        <div className="px-4 sm:px-5">
          <TabsList aria-label="Historique">
            <TabsTrigger value="courses">Trajets</TabsTrigger>
            <TabsTrigger value="planning">Shifts</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="courses">
          {lastRuns.length === 0 && (
            <p className="px-5 py-6 text-center text-[13px] text-[var(--muted)]">
              Aucun trajet importé pour l’instant.
            </p>
          )}
          <ul className="rows-ruled">
            {lastRuns.map((run) => {
              const name = [...new Set(run.restaurants)].join(' + ');
              return (
                <li key={run.id}>
                  <LinkRow
                    onClick={() =>
                      onOpenCourses(run.codes[0]?.replace('#', '') ?? '', dayPeriod(run.parsedDate))
                    }
                    lead={<InitialsTile name={name} />}
                    title={name}
                    meta={`${run.parsedDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${run.type} · ${formatNumber(run.distanceReal, 1)} km`}
                    value={formatCurrency(run.gainReal, hideAmounts)}
                  />
                </li>
              );
            })}
          </ul>
        </TabsContent>
        <TabsContent value="planning">
          {upcoming.length > 0 && <RowsHeading>À venir</RowsHeading>}
          <ul className="rows-ruled">
            {upcoming.map((shift) => (
              <li key={shift.id}>
                <LinkRow
                  onClick={() => onNavigate('planning')}
                  lead={<DateTile date={shift.date} />}
                  title={formatDayName(shift.date)}
                  meta={formatDuration(shift.Heure)}
                  value={hideAmounts ? '•• €' : `≈ ${formatNumber(shift.expected, 0)} €`}
                  valueMeta="estimé"
                  soft
                />
              </li>
            ))}
          </ul>
          {recent.length > 0 && <RowsHeading>Terminés</RowsHeading>}
          <ul className="rows-ruled">
            {recent.map((shift) => (
              <li key={shift.id}>
                <LinkRow
                  onClick={() => onOpenCourses('', dayPeriod(shift.date))}
                  lead={<DateTile date={shift.date} />}
                  title={formatDayName(shift.date)}
                  meta={`${formatDuration(shift.Heure)} · ${shift.orders} course${shift.orders > 1 ? 's' : ''}`}
                  value={formatCurrency(shift.total, hideAmounts)}
                  valueMeta={`${hideAmounts ? '••' : formatNumber(shift.hourly, 2)} €/h`}
                />
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>
    </Card>
  );
}
