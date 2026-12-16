import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { DeliveryRun, PlanningEntry } from '../types/database';
import { formatCurrency, formatNumber, getISOWeekInfo } from '../lib/analytics';
import {
  buildWeek,
  formatDuration,
  getShiftRates,
  getWeekBounds,
  type WeekDay,
  type WeekOverview,
} from '../lib/week';
import { cn } from '../lib/utils';
import { Money } from './ui/money';
import { Pill, TrendPill } from './ui/tile';

interface WeekPanelProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
  onOpenDay: (date: Date) => void;
  onOpenPlanning: () => void;
  onOpenImport: () => void;
}

/** A worked day stays visible next to a much better one. */
const MIN_BAR = 10;

const addWeeks = (date: Date, weeks: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7 * weeks);

function getTitle(offset: number, week: WeekOverview): string {
  if (offset === 0) return 'Cette semaine';
  if (offset === -1) return 'Semaine dernière';
  if (offset === 1) return 'Semaine prochaine';
  return `Semaine ${week.weekNumber}`;
}

function formatRange({ monday, sunday }: WeekOverview): string {
  const sameMonth = monday.getMonth() === sunday.getMonth();
  const end = sunday.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: sunday.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
  const start = monday.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: sameMonth ? undefined : 'long',
  });
  return `${start} – ${end}`;
}

function describeDay(day: WeekDay, hideAmounts: boolean): string {
  const date = day.date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const hours = formatDuration(day.hours);
  switch (day.status) {
    case 'done':
      return `${date} : ${formatCurrency(day.earned, hideAmounts)}, ${day.orders} courses. Ouvrir les courses`;
    case 'planned':
      return `${date} : ${hours} prévues, environ ${formatCurrency(day.expected, hideAmounts)}. Ouvrir le planning`;
    case 'missing':
      return `${date} : ${hours} travaillées, aucune course importée. Importer des captures`;
    case 'off':
      return `${date} : rien de prévu`;
  }
}

export function WeekPanel({
  runs,
  planning,
  hideAmounts,
  onOpenDay,
  onOpenPlanning,
  onOpenImport,
}: WeekPanelProps) {
  const [offset, setOffset] = useState(0);
  const [direction, setDirection] = useState(0);

  const rates = useMemo(() => getShiftRates(runs, planning), [runs, planning]);
  const { first, last } = useMemo(() => getWeekBounds(runs, planning), [runs, planning]);
  const currentMonday = getISOWeekInfo(new Date()).monday;
  const monday = addWeeks(currentMonday, offset);
  const mondayTime = monday.getTime();
  const { week, previous } = useMemo(() => {
    const date = new Date(mondayTime);
    return {
      week: buildWeek(runs, planning, rates, date),
      previous: buildWeek(runs, planning, rates, addWeeks(date, -1)),
    };
  }, [runs, planning, rates, mondayTime]);

  const move = (step: number) => {
    setDirection(Math.sign(step));
    setOffset((current) => current + step);
  };

  const upcoming = offset > 0;
  const highest = Math.max(1, ...week.days.map((day) => Math.max(day.earned, day.expected)));
  const totalHours = week.hoursDone + week.hoursPlanned;
  const inProgress = offset === 0 && week.hoursPlanned > 0;
  const facts = [
    upcoming
      ? `${formatDuration(totalHours)} prévues`
      : `${formatDuration(week.hoursDone)}${inProgress ? ` sur ${formatDuration(totalHours)}` : ''}`,
    ...(week.hoursDone > 0
      ? [hideAmounts ? '•• €/h' : `${formatNumber(week.earned / week.hoursDone, 2)} €/h`]
      : []),
    ...(week.orders > 0 ? [`${week.orders} course${week.orders > 1 ? 's' : ''}`] : []),
  ];
  const change = previous.earned > 0 ? (week.earned / previous.earned - 1) * 100 : null;

  return (
    <section className="week-panel surface-card text-[var(--ink)]" aria-label="Revenus de la semaine">
      <div className="flex items-start justify-between gap-3">
        <div aria-live="polite">
          <h2 className="card-title">{getTitle(offset, week)}</h2>
          <p className="mt-0.5 text-[13px] tabular-nums text-[var(--muted)]">{formatRange(week)}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {offset !== 0 && (
            <button
              type="button"
              onClick={() => move(-offset)}
              className="week-button px-3.5 text-[13px] font-medium"
            >
              Aujourd’hui
            </button>
          )}
          <button
            type="button"
            onClick={() => move(-1)}
            disabled={monday <= first}
            aria-label="Semaine précédente"
            className="week-button w-11 md:w-9"
          >
            <ChevronLeft size={18} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={() => move(1)}
            disabled={monday >= last}
            aria-label="Semaine suivante"
            className="week-button w-11 md:w-9"
          >
            <ChevronRight size={18} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div className="week-body">
        <div key={`total-${week.key}`} data-direction={direction} className="week-slide">
          <p>
            <Money
              value={upcoming ? week.forecast : week.earned}
              hide={hideAmounts}
              className="week-amount"
            />
          </p>
          <p className="week-pills">
            {upcoming && <Pill>Estimation</Pill>}
            {offset < 0 && change !== null && (
              <TrendPill value={change} hint="par rapport à la semaine d’avant" />
            )}
            {facts.map((fact) => (
              <Pill key={fact}>{fact}</Pill>
            ))}
          </p>
        </div>

        <div key={`days-${week.key}`} data-direction={direction} className="week-slide week-chart">
          {week.hoursPlanned > 0 && week.hoursDone > 0 && (
            <p aria-hidden="true" className="week-legend">
              <span data-status="done">Gagné</span>
              <span data-status="planned">Prévu</span>
            </p>
          )}
          <ul className="week-days">
            {week.days.map((day, index) => {
              const value = day.status === 'done' ? day.earned : day.expected;
              return (
                <li key={day.key} className="min-w-0">
                  <button
                    type="button"
                    data-status={day.status}
                    disabled={day.status === 'off'}
                    aria-label={describeDay(day, hideAmounts)}
                    onClick={() => {
                      if (day.status === 'done') onOpenDay(day.date);
                      else if (day.status === 'missing') onOpenImport();
                      else onOpenPlanning();
                    }}
                    className="week-day"
                  >
                    <span className="week-track" aria-hidden="true">
                      {value > 0 && (
                        <span className="week-value">
                          {hideAmounts ? '••' : `${Math.round(value)} €`}
                        </span>
                      )}
                      <span
                        className="week-bar"
                        style={{
                          height: value > 0 ? `calc((100% - 1.5rem) * ${Math.max(MIN_BAR, (value / highest) * 100) / 100})` : undefined,
                          animationDelay: `${index * 35}ms`,
                        }}
                      >
                        {day.status === 'missing' && <Plus size={16} strokeWidth={2.2} />}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn('week-label', day.isToday && 'week-label--today')}
                    >
                      <span>{day.date.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3)}</span>
                      <span className="font-semibold tabular-nums">{day.date.getDate()}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {week.missingDays > 0 && (
        <button type="button" onClick={onOpenImport} className="week-missing">
          <span>
            {week.missingDays === 1
              ? '1 jour travaillé n’a pas encore de captures'
              : `${week.missingDays} jours travaillés n’ont pas encore de captures`}
          </span>
          <span className="font-semibold underline underline-offset-4">Importer</span>
        </button>
      )}
    </section>
  );
}
