import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { PeriodSummary, PlanningEntry } from '../../types/database';
import { WEEKDAYS_ORDERED, formatCurrency, formatNumber, getDayKey, parseFrenchDate } from '../../lib/analytics';
import {
  MIN_SERVICES,
  buildServiceGrid,
  buildServices,
  buildShiftMoments,
  buildTimeSlots,
  findExtremes,
  mergeMoments,
  type Metric,
  type Moment,
  type ServiceCell,
  type ShiftMoment,
  type WorkedDay,
} from '../../lib/insights';
import { DAY_GROUPS, SERVICE_LABELS, SHIFT_TEMPLATES, type DayGroup } from '../../lib/shifts';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import { MetricTabs, formatMetric } from './shared';

const VISIBLE_SHIFTS = 5;

const LONG_DAY_HOURS = 4;

interface ShiftsSectionProps {
  shifts: PlanningEntry[];
  days: PeriodSummary[];
  worked: WorkedDay[];
  metric: Metric;
  onMetricChange: (metric: Metric) => void;
  hideAmounts: boolean;
}

export function ShiftsSection({
  shifts,
  days,
  worked,
  metric,
  onMetricChange,
  hideAmounts,
}: ShiftsSectionProps) {
  const cells = useMemo(() => buildServiceGrid(worked), [worked]);
  if (worked.length === 0) {
    return (
      <Card>
        <CardContent className="p-5 text-xs text-[var(--muted)]">
          Les créneaux s’affichent dès que les courses ont leur heure de livraison. Elle est lue
          sur les captures à l’import.
        </CardContent>
      </Card>
    );
  }
  const uncertain = worked.filter((day) => !day.certain).length;
  return (
    <div className="space-y-3 sm:space-y-4">
      <MetricTabs value={metric} onChange={onMetricChange} />
      <div className="grid grid-cols-1 items-start gap-3 sm:gap-4 xl:grid-cols-2">
        <ShiftRanking days={worked} metric={metric} hideAmounts={hideAmounts} />
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <TypicalWeek days={worked} cells={cells} metric={metric} hideAmounts={hideAmounts} />
          <Comparisons shifts={shifts} days={days} worked={worked} metric={metric} hideAmounts={hideAmounts} />
        </div>
      </div>
      <p className="px-1 text-2xs text-[var(--muted)]">
        Créneaux déduits des heures du planning et de livraison, sur {worked.length} jours sur{' '}
        {days.length}.
        {uncertain > 0 &&
          ` Pour ${uncertain} d’entre eux, plusieurs créneaux étaient possibles : le plus court est retenu.`}
      </p>
    </div>
  );
}

function Comparisons({
  shifts,
  days,
  worked,
  metric,
  hideAmounts,
}: Omit<ShiftsSectionProps, 'onMetricChange'>) {
  const groups = useMemo(() => {
    const weekend = new Set(
      shifts.flatMap((shift) => {
        const date = parseFrenchDate(shift.Date);
        return date && shift.TYPE !== 'Semaine' ? [getDayKey(date)] : [];
      })
    );
    const split = (
      [firstLabel, secondLabel]: [string, string],
      isFirst: (day: PeriodSummary) => boolean
    ) => [
      mergeMoments(firstLabel, firstLabel, days.filter(isFirst)),
      mergeMoments(secondLabel, secondLabel, days.filter((day) => !isFirst(day))),
    ];
    return [
      buildServices(worked),
      split(['En semaine', 'Week-end'], (day) => !weekend.has(day.key)),
      split(
        [`Moins de ${LONG_DAY_HOURS} h`, `${LONG_DAY_HOURS} h et plus`],
        (day) => day.hoursWorked < LONG_DAY_HOURS
      ),
    ].filter((group) => group.length > 1 && group.every((moment) => moment.hours > 0));
  }, [shifts, days, worked]);

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle>Comparer</CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-[var(--line)]">
        {groups.map((group) => {
          const max = Math.max(...group.map((moment) => moment[metric]));
          return (
            <dl key={group[0].key} className="grid grid-cols-3 gap-3 py-3">
              {group.map((moment) => (
                <div key={moment.key} className="min-w-0">
                  <dt className="text-2xs text-[var(--muted)]">{moment.label}</dt>
                  <dd
                    className={`stat-number mt-0.5 text-sm ${
                      moment[metric] === max
                        ? 'font-semibold text-[var(--accent-text)]'
                        : 'font-medium text-[var(--ink)]'
                    }`}
                  >
                    {formatMetric(moment[metric], metric, hideAmounts)}
                  </dd>
                  <dd className="mt-0.5 text-2xs tabular-nums text-[var(--muted)]">{moment.detail}</dd>
                </div>
              ))}
            </dl>
          );
        })}
      </CardContent>
    </Card>
  );
}

interface ShiftCardProps {
  days: WorkedDay[];
  metric: Metric;
  hideAmounts: boolean;
}

function ShiftRanking({
  days,
  metric,
  hideAmounts,
}: ShiftCardProps) {
  const [group, setGroup] = useState<DayGroup>('semaine');
  const [expanded, setExpanded] = useState(false);

  const { ranked, rare, missing } = useMemo(() => {
    const shifts = buildShiftMoments(days, group).sort((a, b) => b[metric] - a[metric]);
    const worked = new Set(shifts.map((shift) => shift.key));
    return {
      ranked: shifts.filter((shift) => shift.services >= MIN_SERVICES),
      rare: shifts.filter((shift) => shift.services < MIN_SERVICES),
      missing: SHIFT_TEMPLATES[group].filter(({ key }) => !worked.has(key)),
    };
  }, [days, group, metric]);

  const max = Math.max(...ranked.map((shift) => shift[metric]), 0);
  const hidden = Math.max(0, ranked.length - VISIBLE_SHIFTS) + rare.length;
  const visible = expanded ? ranked : ranked.slice(0, VISIBLE_SHIFTS);

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2">
        <CardTitle>Créneaux</CardTitle>
        <Tabs value={group} onValueChange={(value) => setGroup(value as DayGroup)} className="mt-3">
          <TabsList aria-label="Jours" className="sm:flex sm:w-full">
            {DAY_GROUPS.map(({ id, label }) => (
              <TabsTrigger key={id} value={id} className="px-1.5 sm:flex-1">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent>
        {ranked.length === 0 && (
          <p className="py-3 text-xs text-[var(--muted)]">
            Il faut au moins {MIN_SERVICES} services sur un même créneau pour le classer.
          </p>
        )}
        <ol className="divide-y divide-[var(--line)]">
          {visible.map((shift) => (
            <ShiftRow
              key={`${group}-${shift.key}`}
              shift={shift}
              share={max > 0 ? shift[metric] / max : 0}
              isBest={shift === ranked[0] && ranked.length > 1}
              showWeekdays={group === 'semaine'}
              metric={metric}
              hideAmounts={hideAmounts}
            />
          ))}
        </ol>
        {expanded && rare.length > 0 && (
          <div className="border-t border-[var(--line)] pt-3">
            <p className="text-2xs text-[var(--muted)]">
              Moins de {MIN_SERVICES} services, trop peu pour comparer
            </p>
            <ul className="mt-2 space-y-1.5">
              {rare.map((shift) => (
                <li key={shift.key} className="flex justify-between gap-3 text-xs text-[var(--muted)] tabular-nums">
                  <span>
                    {shift.label} · {shift.detail}
                  </span>
                  <span>{formatMetric(shift[metric], metric, hideAmounts)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {expanded && missing.length > 0 && (
          <p className="mt-3 text-2xs text-[var(--muted)] tabular-nums">
            Jamais faits : {missing.map(({ key }) => key.replace('-', ' – ')).join(', ')}
          </p>
        )}
        {hidden > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
            className="mt-1 min-h-11 w-full cursor-pointer text-xs text-[var(--muted)] hover:text-[var(--ink)] sm:min-h-9"
          >
            {expanded ? 'Réduire' : `Voir ${hidden} de plus`}
          </button>
        )}
      </CardContent>
    </Card>
  );
}

function ShiftRow({
  shift,
  share,
  isBest,
  showWeekdays,
  metric,
  hideAmounts,
}: {
  shift: ShiftMoment;
  share: number;
  isBest: boolean;
  showWeekdays: boolean;
  metric: Metric;
  hideAmounts: boolean;
}) {
  const busiest = Math.max(...shift.rhythm.map(({ orders }) => orders));
  const facts = [
    { label: 'Gain par service', value: formatCurrency(shift.payPerService, hideAmounts) },
    { label: 'Commandes', value: formatNumber(shift.ordersPerService, 1) },
    {
      label: 'Du pire au meilleur',
      value: hideAmounts
        ? '••'
        : `${formatNumber(shift.range[0], 0)} – ${formatNumber(shift.range[1], 0)} €`,
    },
  ];
  return (
    <li>
      <details className="group">
        <summary className="cursor-pointer list-none rounded-lg py-3 [&::-webkit-details-marker]:hidden">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-medium text-[var(--ink)] tabular-nums">{shift.label}</span>
            <span className="flex items-center gap-1.5">
              <span
                className={`stat-number text-sm font-semibold ${isBest ? 'text-[var(--accent-text)]' : 'text-[var(--ink)]'}`}
              >
                {formatMetric(shift[metric], metric, hideAmounts)}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[var(--muted)] transition-transform group-open:rotate-180"
              />
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-[var(--surface-muted)]">
            <div
              className="h-full rounded-full"
              style={{
                width: `${share * 100}%`,
                backgroundColor: isBest ? 'var(--chart-secondary)' : 'var(--chart-primary)',
              }}
            />
          </div>
          <p className="mt-1.5 text-2xs text-[var(--muted)] tabular-nums">
            {SERVICE_LABELS[shift.kind]} · {shift.detail}
          </p>
        </summary>
        <div className="space-y-4 pb-4 pt-1">
          <dl className="grid grid-cols-3 gap-3">
            {facts.map((fact) => (
              <div key={fact.label} className="min-w-0">
                <dt className="text-2xs text-[var(--muted)]">{fact.label}</dt>
                <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-[var(--ink)]">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
          {busiest > 0 && (
            <div>
              <p className="text-2xs text-[var(--muted)]">Commandes livrées à chaque heure</p>
              <ul className="mt-2 flex gap-1.5">
                {shift.rhythm.map(({ hour, orders }) => (
                  <li key={hour} className="flex min-w-0 max-w-20 flex-1 flex-col justify-end text-center text-2xs tabular-nums">
                    <span className="text-[var(--ink)]">{formatNumber(orders, 1)}</span>
                    <span
                      aria-hidden="true"
                      className="mt-1 w-full rounded-t-[3px] bg-[var(--chart-primary)]"
                      style={{ height: `${Math.max(2, (orders / busiest) * 32)}px` }}
                    />
                    <span className="mt-1 text-[var(--muted)]">{hour}&nbsp;h</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {showWeekdays && shift.weekdays.length > 1 && (
            <ul className="space-y-1.5">
              {[...shift.weekdays]
                .sort((a, b) => b[metric] - a[metric])
                .map((weekday) => (
                  <li key={weekday.key} className="flex justify-between gap-3 text-xs tabular-nums">
                    <span className="text-[var(--muted)]">
                      {weekday.label} · {weekday.detail}
                    </span>
                    <span className="text-[var(--ink)]">
                      {formatMetric(weekday[metric], metric, hideAmounts)}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}

type WeekView = 'services' | 'hours';

function TypicalWeek({
  days,
  cells,
  metric,
  hideAmounts,
}: ShiftCardProps & { cells: ServiceCell[] }) {
  const [view, setView] = useState<WeekView>('services');
  const slots = useMemo(() => buildTimeSlots(days), [days]);

  const rows =
    view === 'services'
      ? [...new Set(cells.map((cell) => cell.kind))]
          .sort((a, b) => Object.keys(SERVICE_LABELS).indexOf(a) - Object.keys(SERVICE_LABELS).indexOf(b))
          .map((kind) => ({ key: kind as string, label: SERVICE_LABELS[kind] }))
      : [...new Set(slots.map((slot) => slot.hour))]
          .sort((a, b) => a - b)
          .map((hour) => ({ key: String(hour), label: `${hour} h` }));
  const moments: Moment[] = view === 'services' ? cells : slots;

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Semaine type</CardTitle>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {metric === 'payPerHour' ? 'Gain par heure, en euros' : 'Commandes par heure'}
            </p>
          </div>
          <Tabs value={view} onValueChange={(value) => setView(value as WeekView)}>
            <TabsList aria-label="Découpage">
              <TabsTrigger value="services">Service</TabsTrigger>
              <TabsTrigger value="hours">Heure</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </CardHeader>
      <CardContent>
        {moments.length < 2 ? (
          <p className="text-xs text-[var(--muted)]">Pas encore assez de services à comparer.</p>
        ) : (
          <HeatTable rows={rows} moments={moments} metric={metric} hideAmounts={hideAmounts} tall={view === 'services'} />
        )}
      </CardContent>
    </Card>
  );
}

function HeatTable({
  rows,
  moments,
  metric,
  hideAmounts,
  tall,
}: {
  rows: { key: string; label: string }[];
  /** Keyed by weekday and row. */
  moments: Moment[];
  metric: Metric;
  hideAmounts: boolean;
  tall: boolean;
}) {
  const byKey = new Map(moments.map((moment) => [moment.key, moment]));
  const values = moments.map((moment) => moment[metric]);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const best = findExtremes(moments, metric)?.best;
  const height = tall ? 'h-14' : 'h-10';

  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-2xs tabular-nums sm:text-xs">
      <thead>
        <tr className="text-[var(--muted)]">
          <th scope="col" className={tall ? 'w-11 sm:w-20' : 'w-8 sm:w-14'}>
            <span className="sr-only">Moment</span>
          </th>
          {WEEKDAYS_ORDERED.map((day) => (
            <th key={day.dayIndex} scope="col" className="pb-1.5 font-normal">
              {day.shortName}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th
              scope="row"
              className={`pr-1 text-right font-normal leading-tight text-[var(--muted)] sm:pr-2 ${tall ? '' : 'whitespace-nowrap'}`}
            >
              {row.label}
            </th>
            {WEEKDAYS_ORDERED.map(({ dayIndex }) => {
              const moment = byKey.get(`${dayIndex}-${row.key}`);
              if (!moment) {
                return (
                  <td key={dayIndex} className={`${height} text-[var(--muted)]`}>
                    <span aria-hidden="true">·</span>
                    <span className="sr-only">Pas assez de données</span>
                  </td>
                );
              }
              // Stops at 40% so that the figures stay readable on every palette.
              const strength = 5 + ((moment[metric] - min) / range) * 35;
              const isBest = moment.key === best?.key;
              return (
                <td
                  key={dayIndex}
                  title={`${moment.label} : ${formatMetric(moment.payPerHour, 'payPerHour', hideAmounts)} · ${formatMetric(moment.ordersPerHour, 'ordersPerHour', hideAmounts)} · ${moment.detail}`}
                  className={`${height} rounded-md text-[var(--ink)]`}
                  style={{
                    backgroundColor: `color-mix(in srgb, var(--accent) ${strength.toFixed(0)}%, var(--surface-raised))`,
                    boxShadow: isBest ? 'inset 0 0 0 1.5px var(--ink)' : undefined,
                    fontWeight: isBest ? 600 : undefined,
                  }}
                >
                  {metric === 'payPerHour' && hideAmounts ? '••' : formatNumber(moment[metric], 1)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
