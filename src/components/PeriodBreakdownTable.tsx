import { useMemo, useState } from 'react';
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
import { Dialog, DialogContent } from './ui/dialog';
import { PayExtras } from './PayExtras';
import { GeometricMark } from './ui/geometric-mark';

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

        <CardContent className="p-0">
          <div className="max-h-[55vh] space-y-2 overflow-y-auto p-3 sm:hidden">
            {reversedSummaries.map((period) => (
              <button
                key={period.key}
                onClick={() => setSelectedPeriod(period)}
                className="surface-inset w-full rounded-lg p-3 text-left transition-colors hover:brightness-[0.98]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-zinc-950">
                      {period.subLabel}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {period.runsCount} trajets · {period.ordersCount} commandes
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="stat-number text-sm font-semibold text-zinc-950">
                      {formatCurrency(period.totalPay, hideAmounts)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {hideAmounts
                        ? '•• €/h'
                        : `${formatNumber(period.hourlyRate, 2)} €/h`}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-zinc-950/[0.07] pt-2 text-[11px]">
                  <span className="text-zinc-500">
                    <span className="block text-zinc-400">Heures</span>
                    {formatNumber(period.hoursWorked, 1)}h
                  </span>
                  <span className="text-zinc-500">
                    <span className="block text-zinc-400">Courses</span>
                    {formatCurrency(period.deliveryPay, hideAmounts)}
                  </span>
                  <span className="text-right text-zinc-500">
                    <span className="block text-zinc-400">Distance</span>
                    {formatNumber(period.distanceKm, 1)} km
                  </span>
                </div>
                <PayExtras
                  tip={period.tips}
                  bonus={period.bonuses}
                  hideAmounts={hideAmounts}
                  className="mt-2"
                />
              </button>
            ))}
          </div>
          <div className="hidden max-h-[380px] overflow-y-auto sm:block">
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
                    onClick={() => setSelectedPeriod(p)}
                    className="cursor-pointer"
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
                      <span className="text-zinc-400">({p.ordersCount})</span>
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
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-1rem)] -translate-y-1/2 top-1/2 flex flex-col overflow-hidden p-0 sm:top-[18%] sm:max-h-[80vh] sm:max-w-2xl sm:translate-y-0">
          {selectedPeriod && (
            <>
              <div className="border-b border-zinc-100 px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <GeometricMark icon="planning" className="text-[var(--accent-hot)]" />
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-950">
                      {selectedPeriod.subLabel}
                    </h3>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      {formatNumber(selectedPeriod.hoursWorked, 2)}h ·{' '}
                      {selectedPeriod.runsCount} trajets ({selectedPeriod.ordersCount}{' '}
                      commandes) · {formatNumber(selectedPeriod.distanceKm, 1)} km
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-zinc-950 tabular-nums">
                    {formatCurrency(selectedPeriod.totalPay, hideAmounts)}
                  </p>
                  <p className="text-[11px] text-zinc-500 tabular-nums">
                    {hideAmounts
                      ? '•• €/h'
                      : `${formatNumber(selectedPeriod.hourlyRate, 2)} €/h`}
                  </p>
                </div>
              </div>

              <div className="overflow-y-auto p-5 space-y-4">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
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
                  <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3">
                    <p className="text-zinc-500">Groupage trajets</p>
                    <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                      {selectedPeriod.simpleRuns}S · {selectedPeriod.doubleRuns}D ·{' '}
                      {selectedPeriod.tripleRuns}T
                    </p>
                  </div>
                </div>

                {periodDetails.shifts.length > 0 && (
                  <div>
                    <p className="text-[11px] font-medium text-zinc-400 mb-2">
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
                  <p className="text-[11px] font-medium text-zinc-400 mb-2">
                    Trajets ({periodDetails.runs.length})
                  </p>
                  <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200/80">
                    {periodDetails.runs.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-col items-start justify-between gap-2 px-3 py-2 text-xs sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 pr-3">
                          <p className="font-medium text-zinc-900 truncate">
                            {r.restaurants.join(' + ')}
                          </p>
                          <p className="text-[11px] text-zinc-400 tabular-nums">
                            {r.date} · {r.codes.join(', ')}
                          </p>
                          <PayExtras tip={r.tip} bonus={r.bonus} hideAmounts={hideAmounts} />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums sm:gap-3">
                          <Badge variant="secondary">{r.type}</Badge>
                          <span className="text-zinc-500">
                            {formatNumber(r.distanceReal, 2)} km
                          </span>
                          <span className="font-semibold text-zinc-950 w-16 text-right">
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
