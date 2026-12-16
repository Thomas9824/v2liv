import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, X } from 'lucide-react';
import type {
  DeliveryRun,
  PeriodGranularity,
  PeriodSummary,
  PlanningEntry,
} from '../types/database';
import {
  formatCurrency,
  formatNumber,
  getDayKey,
  getISOWeekInfo,
  getMonthKey,
  parseFrenchDate,
} from '../lib/analytics';
import { formatLongDay } from '../lib/display';
import { formatDuration } from '../lib/week';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Money } from './ui/money';
import { InitialsTile, LinkRow, RowsHeading } from './ui/list-row';
import { PayExtras } from './PayExtras';

const MOBILE_ROWS = 6;

interface PeriodBreakdownTableProps {
  summaries: PeriodSummary[];
  granularity: PeriodGranularity;
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
  selectedPeriod: PeriodSummary | null;
  onSelectPeriod: (period: PeriodSummary | null) => void;
  onOpenCourses: (period: PeriodSummary) => void;
}

export function PeriodBreakdownTable({
  summaries,
  granularity,
  runs,
  planning,
  hideAmounts,
  selectedPeriod,
  onSelectPeriod,
  onOpenCourses,
}: PeriodBreakdownTableProps) {
  const [showAll, setShowAll] = useState(false);

  const reversedSummaries = useMemo(
    () => summaries.slice().reverse(),
    [summaries]
  );

  const periodDetails = useMemo(() => {
    if (!selectedPeriod) return { runs: [], shifts: [] };

    const matchKey = (d: Date | null) => {
      if (!d) return false;
      if (granularity === 'day') return getDayKey(d) === selectedPeriod.key;
      if (granularity === 'week') return getISOWeekInfo(d).key === selectedPeriod.key;
      if (granularity === 'month') return getMonthKey(d) === selectedPeriod.key;
      return String(d.getFullYear()) === selectedPeriod.key;
    };

    return {
      runs: runs.filter((r) => matchKey(r.parsedDate)),
      shifts: planning.filter((p) => matchKey(parseFrenchDate(p.Date))),
    };
  }, [selectedPeriod, granularity, runs, planning]);

  const runsByDay: DeliveryRun[][] = [];
  for (const run of periodDetails.runs) {
    const last = runsByDay[runsByDay.length - 1];
    if (last?.[0].date === run.date) last.push(run);
    else runsByDay.push([run]);
  }
  const getDayHeading = ({ date, parsedDate }: DeliveryRun) => {
    const hours = periodDetails.shifts
      .filter((shift) => shift.Date === date)
      .reduce((total, shift) => total + Number(shift.Heure ?? 0), 0);
    return [formatLongDay(parsedDate), hours > 0 && formatDuration(hours)].filter(Boolean).join(' · ');
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle>Détail par période</CardTitle>
          </div>
        </CardHeader>

        <CardContent className="p-0 sm:p-0">
          <div className="border-t border-[var(--line)] lg:hidden">
            {reversedSummaries.slice(0, showAll ? undefined : MOBILE_ROWS).map((period) => (
              <div key={period.key} className="border-b border-[var(--line)] last:border-0">
                <LinkRow
                  onClick={() => onSelectPeriod(period)}
                  title={period.subLabel}
                  meta={`${formatDuration(period.hoursWorked)} · ${period.ordersCount} courses`}
                  value={formatCurrency(period.totalPay, hideAmounts)}
                  valueMeta={hideAmounts ? '•• €/h' : `${formatNumber(period.hourlyRate, 2)} €/h`}
                />
              </div>
            ))}
            {reversedSummaries.length > MOBILE_ROWS && (
              <div className="border-t border-[var(--line)] p-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setShowAll((shown) => !shown)}
                >
                  {showAll ? 'Réduire' : `Tout afficher (${reversedSummaries.length})`}
                </Button>
              </div>
            )}
          </div>
          <div className="hidden max-h-[44rem] overflow-y-auto lg:block">
            <Table>
              <TableHeader className="sticky top-0 bg-white/95 backdrop-blur-sm z-10">
                <TableRow>
                  <TableHead className="pl-5">Période</TableHead>
                  <TableHead className="text-right">Base</TableHead>
                  <TableHead className="text-right">Courses</TableHead>
                  <TableHead className="pr-11 text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reversedSummaries.map((p) => (
                  <TableRow
                    key={p.key}
                    tabIndex={0}
                    aria-label={`Détail de ${p.subLabel}`}
                    onClick={() => onSelectPeriod(p)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      onSelectPeriod(p);
                    }}
                    className="group cursor-pointer focus-visible:outline-offset-[-2px]"
                  >
                    <TableCell className="pl-5">
                      <span className="row-title">{p.subLabel}</span>
                      <span className="row-meta">
                        {formatDuration(p.hoursWorked)} · {p.ordersCount} courses ·{' '}
                        {formatNumber(p.distanceKm, 0)} km
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums text-[var(--ink-soft)]">
                      {formatCurrency(p.basePay, hideAmounts)}
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums text-[var(--ink-soft)]">
                      {formatCurrency(p.deliveryPay, hideAmounts)}
                      {p.tips + p.bonuses > 0 && (
                        <span
                          className="row-meta"
                          title={`Pourboires ${formatCurrency(p.tips, hideAmounts)} · Primes ${formatCurrency(p.bonuses, hideAmounts)}`}
                        >
                          dont {formatCurrency(p.tips + p.bonuses, hideAmounts)} d’extras
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="pr-5">
                      <span className="flex items-center justify-end gap-2.5">
                        <span className="text-right">
                          <span className="row-value">{formatCurrency(p.totalPay, hideAmounts)}</span>
                          <span className="row-meta">
                            {hideAmounts ? '••' : formatNumber(p.hourlyRate, 2)} €/h
                          </span>
                        </span>
                        <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" className="link-row-arrow" />
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Period Drill-Down Dialog */}
      <Dialog
        open={selectedPeriod !== null}
        onOpenChange={(open) => !open && onSelectPeriod(null)}
      >
        <DialogContent className="flex flex-col overflow-hidden sm:max-w-2xl">
          {selectedPeriod && (
            <>
              <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-4 pr-2 sm:pl-5 sm:pr-3">
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate text-[17px]">{selectedPeriod.subLabel}</DialogTitle>
                  <DialogDescription className="text-[13px] tabular-nums">
                    {formatDuration(selectedPeriod.hoursWorked)} · {selectedPeriod.ordersCount} courses ·{' '}
                    {formatNumber(selectedPeriod.distanceKm, 0)} km
                  </DialogDescription>
                </div>
                <DialogClose asChild>
                  <Button variant="ghost" size="icon" aria-label="Fermer" className="shrink-0">
                    <X className="h-4 w-4" />
                  </Button>
                </DialogClose>
              </div>

              <div className="space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
                <div className="key-card">
                  <p>
                    <Money
                      value={selectedPeriod.totalPay}
                      hide={hideAmounts}
                      className="key-amount inline-block text-5xl"
                    />
                  </p>
                  <p className="mt-2 text-[15px] tabular-nums text-[var(--muted)]">
                    {hideAmounts ? '••' : formatNumber(selectedPeriod.hourlyRate, 2)} €/h
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[var(--line)] pt-4 sm:grid-cols-3">
                  <div>
                    <dt className="text-[13px] text-[var(--muted)]">Base horaire</dt>
                    <dd className="row-value mt-0.5">{formatCurrency(selectedPeriod.basePay, hideAmounts)}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] text-[var(--muted)]">Courses</dt>
                    <dd className="row-value mt-0.5">{formatCurrency(selectedPeriod.deliveryPay, hideAmounts)}</dd>
                    <dd>
                      <PayExtras
                        tip={selectedPeriod.tips}
                        bonus={selectedPeriod.bonuses}
                        hideAmounts={hideAmounts}
                      />
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-[13px] text-[var(--muted)]">
                      {selectedPeriod.runsCount} trajets
                    </dt>
                    <dd className="mt-0.5 text-[13px] tabular-nums text-[var(--ink)]">
                      {[
                        [selectedPeriod.simpleRuns, 'simple'],
                        [selectedPeriod.doubleRuns, 'double'],
                        [selectedPeriod.tripleRuns, 'triple'],
                      ]
                        .filter(([count]) => Number(count) > 0)
                        .map(([count, label]) => `${count} ${label}${Number(count) > 1 ? 's' : ''}`)
                        .join(', ')}
                    </dd>
                  </div>
                </dl>

                <div className="rows-flush border-t border-[var(--line)] pt-2">
                  {runsByDay.map((dayRuns) => (
                    <section key={dayRuns[0].date}>
                      <RowsHeading>{getDayHeading(dayRuns[0])}</RowsHeading>
                      <ul>
                        {dayRuns.map((r) => (
                          <li key={r.id}>
                            <LinkRow
                              lead={<InitialsTile name={r.restaurants[0] ?? ''} />}
                              title={[...new Set(r.restaurants)].join(' + ')}
                              meta={[r.type, r.codes.join(', ')].filter(Boolean).join(' · ')}
                              value={formatCurrency(r.gainReal, hideAmounts)}
                              valueMeta={
                                r.tip || r.bonus ? (
                                  <PayExtras tip={r.tip} bonus={r.bonus} hideAmounts={hideAmounts} />
                                ) : (
                                  `${formatNumber(r.distanceReal, 1)} km`
                                )
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </div>
              <div className="border-t border-[var(--line)] p-3 sm:flex sm:justify-end sm:px-5">
                <Button className="w-full sm:w-auto" onClick={() => onOpenCourses(selectedPeriod)}>
                  Ouvrir dans Courses
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
