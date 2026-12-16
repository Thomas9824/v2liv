import { useMemo, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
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
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { PayExtras } from './PayExtras';
import { GeometricMark } from './ui/geometric-mark';

const MOBILE_ROWS = 6;

interface PeriodBreakdownTableProps {
  summaries: PeriodSummary[];
  granularity: PeriodGranularity;
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
}

export function PeriodBreakdownTable({
  summaries,
  granularity,
  runs,
  planning,
  hideAmounts,
}: PeriodBreakdownTableProps) {
  const [showAll, setShowAll] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodSummary | null>(null);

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

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle>Détail</CardTitle>
          </div>
        </CardHeader>

        <CardContent className="p-0 sm:p-0">
          <div className="border-t border-[var(--line)] lg:hidden">
            {reversedSummaries.slice(0, showAll ? undefined : MOBILE_ROWS).map((period) => (
              <button
                type="button"
                key={period.key}
                onClick={() => setSelectedPeriod(period)}
                className="flex min-h-16 w-full cursor-pointer items-center gap-3 border-b border-[var(--line)] px-4 py-2.5 text-left last:border-0 active:bg-[var(--surface-muted)]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {period.subLabel}
                  </p>
                  <p className="mt-0.5 truncate text-xs tabular-nums text-[var(--muted)]">
                    {formatNumber(period.hoursWorked, 1)} h · {period.ordersCount} courses ·{' '}
                    {formatNumber(period.distanceKm, 0)} km
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    {formatCurrency(period.totalPay, hideAmounts)}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {hideAmounts ? '•• €/h' : `${formatNumber(period.hourlyRate, 2)} €/h`}
                  </p>
                </div>
                <ChevronRight
                  size={16}
                  strokeWidth={1.7}
                  aria-hidden="true"
                  className="shrink-0 text-[var(--muted)]"
                />
              </button>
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
          <div className="hidden max-h-[380px] overflow-y-auto lg:block">
            <Table>
              <TableHeader className="sticky top-0 bg-white/95 backdrop-blur-sm z-10">
                <TableRow>
                  <TableHead className="pl-5">Période</TableHead>
                  <TableHead className="text-right">Heures</TableHead>
                  <TableHead className="text-right">Fixe</TableHead>
                  <TableHead className="text-right">Courses</TableHead>
                  <TableHead className="text-right">Extras</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Taux</TableHead>
                  <TableHead className="text-right">Trajets</TableHead>
                  <TableHead className="text-right pr-5">Distance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reversedSummaries.map((p) => (
                  <TableRow
                    key={p.key}
                    tabIndex={0}
                    aria-label={`Détail de ${p.subLabel}`}
                    onClick={() => setSelectedPeriod(p)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setSelectedPeriod(p);
                    }}
                    className="cursor-pointer focus-visible:outline-offset-[-2px]"
                  >
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-zinc-950">
                          {p.subLabel}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      {formatNumber(p.hoursWorked, 1)}h
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      {formatCurrency(p.basePay, hideAmounts)}
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      {formatCurrency(p.deliveryPay, hideAmounts)}
                    </TableCell>
                    <TableCell
                      className="text-right text-zinc-600 tabular-nums"
                      title={`Pourboires ${formatCurrency(p.tips, hideAmounts)} · Primes ${formatCurrency(p.bonuses, hideAmounts)}`}
                    >
                      {p.tips + p.bonuses > 0
                        ? formatCurrency(p.tips + p.bonuses, hideAmounts)
                        : '—'}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-zinc-950 tabular-nums">
                      {formatCurrency(p.totalPay, hideAmounts)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">
                      <Badge variant="subtle">
                        {hideAmounts
                          ? '•• €/h'
                          : `${formatNumber(p.hourlyRate, 2)} €/h`}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      {p.runsCount}{' '}
                      <span className="text-[var(--muted)]">({p.ordersCount})</span>
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums pr-5">
                      {formatNumber(p.distanceKm, 1)} km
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
        onOpenChange={(open) => !open && setSelectedPeriod(null)}
      >
        <DialogContent className="flex flex-col overflow-hidden sm:max-w-2xl">
          {selectedPeriod && (
            <>
              <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-4 pr-2 sm:pl-5 sm:pr-3">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <GeometricMark icon="planning" className="text-[var(--accent-text)]" />
                  <div>
                    <DialogTitle className="text-sm">{selectedPeriod.subLabel}</DialogTitle>
                    <DialogDescription className="text-xs tabular-nums">
                      {formatNumber(selectedPeriod.hoursWorked, 2)}h ·{' '}
                      {selectedPeriod.runsCount} trajets ({selectedPeriod.ordersCount}{' '}
                      commandes) · {formatNumber(selectedPeriod.distanceKm, 1)} km
                    </DialogDescription>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-bold text-zinc-950 tabular-nums">
                    {formatCurrency(selectedPeriod.totalPay, hideAmounts)}
                  </p>
                  <p className="text-2xs text-zinc-500 tabular-nums">
                    {hideAmounts
                      ? '•• €/h'
                      : `${formatNumber(selectedPeriod.hourlyRate, 2)} €/h`}
                  </p>
                </div>
                <DialogClose asChild>
                  <Button variant="ghost" size="icon" aria-label="Fermer" className="shrink-0">
                    <X className="h-4 w-4" />
                  </Button>
                </DialogClose>
              </div>

              <div className="space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3">
                    <p className="text-zinc-500">Fixe (7,50 €/h)</p>
                    <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                      {formatCurrency(selectedPeriod.basePay, hideAmounts)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3">
                    <p className="text-zinc-500">Gains courses</p>
                    <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                      {formatCurrency(selectedPeriod.deliveryPay, hideAmounts)}
                    </p>
                    <PayExtras
                      tip={selectedPeriod.tips}
                      bonus={selectedPeriod.bonuses}
                      hideAmounts={hideAmounts}
                      className="mt-1"
                    />
                  </div>
                  <div className="col-span-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 sm:col-span-1">
                    <p className="text-zinc-500">Groupage trajets</p>
                    <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                      {selectedPeriod.simpleRuns}S · {selectedPeriod.doubleRuns}D ·{' '}
                      {selectedPeriod.tripleRuns}T
                    </p>
                  </div>
                </div>

                {periodDetails.shifts.length > 0 && (
                  <div>
                    <p className="text-2xs font-medium text-[var(--muted)] mb-2">
                      Shifts Planning ({periodDetails.shifts.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {periodDetails.shifts.map((s) => (
                        <Badge key={s.id} variant="outline" className="py-1 px-2.5">
                          {s.Date} · {s.TYPE} · {formatNumber(s.Heure, 2)}h
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-2xs font-medium text-[var(--muted)] mb-2">
                    Trajets ({periodDetails.runs.length})
                  </p>
                  <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200/80">
                    {periodDetails.runs.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 pr-3">
                          <p className="font-medium text-zinc-900 truncate">
                            {r.restaurants.join(' + ')}
                          </p>
                          <p className="text-2xs text-[var(--muted)] tabular-nums">
                            {r.date} · {r.codes.join(', ')}
                          </p>
                          <PayExtras tip={r.tip} bonus={r.bonus} hideAmounts={hideAmounts} />
                        </div>
                        <div className="flex shrink-0 flex-col-reverse items-end gap-1 tabular-nums sm:flex-row sm:items-center sm:gap-3">
                          <Badge variant="secondary" className="hidden sm:inline-flex">
                            {r.type}
                          </Badge>
                          <span className="text-zinc-500">
                            {formatNumber(r.distanceReal, 2)} km
                          </span>
                          <span className="font-semibold text-right text-zinc-950 sm:w-16">
                            {formatCurrency(r.gainReal, hideAmounts)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
