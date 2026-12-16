import { Fragment, useMemo, useState } from 'react';
import { ArrowRight, Pencil, Plus, Trash2 } from 'lucide-react';
import type { DeliveryRun, PlanningEntry } from '../types/database';
import {
  HOURLY_BASE_RATE,
  buildPeriodSummaries,
  formatCurrency,
  formatMonthKeyLabel,
  formatNumber,
  getMonthKey,
  parseFrenchDate,
  splitPlanningByDate,
} from '../lib/analytics';
import {
  getPlanningDuration,
  getPlanningDurationParts,
} from '../lib/planningDuration';
import { formatDayName } from '../lib/display';
import { getNextShiftAnswer } from '../lib/nextShift';
import { estimateShift, formatDuration, getShiftRates } from '../lib/week';
import { cn } from '../lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { Button } from './ui/button';
import { Money } from './ui/money';
import { Overview } from './ui/overview';
import { Input } from './ui/input';
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { DateTile, ListDetails, ListGroupHeader, ListRow, LoadMore } from './ui/list-row';

const PAGE_SIZE = 30;

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return fallback;
}

interface PlanningViewProps {
  planning: PlanningEntry[];
  runs: DeliveryRun[];
  hideAmounts: boolean;
  onAddPlanning: (entry: Omit<PlanningEntry, 'id'>) => Promise<void>;
  onUpdatePlanning: (
    id: number,
    changes: Partial<Omit<PlanningEntry, 'id'>>
  ) => Promise<void>;
  onDeletePlanning: (id: number) => Promise<void>;
  onOpenDay: (date: Date) => void;
  onOpenImport: () => void;
}

const UPCOMING_KEY = 'upcoming';

function toInputValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function getTomorrow(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

const getDayType = (date: Date) =>
  date.getDay() === 0 || date.getDay() === 6 ? 'Week-End' : 'Semaine';

interface DurationFieldsProps {
  hours: string;
  minutes: string;
  onHoursChange: (value: string) => void;
  onMinutesChange: (value: string) => void;
  label: string;
}

function DurationFields({
  hours,
  minutes,
  onHoursChange,
  onMinutesChange,
  label,
}: DurationFieldsProps) {
  const minuteOptions =
    hours === '12'
      ? [0]
      : Array.from({ length: 12 }, (_, index) => index * 5);

  return (
    <>
      <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
        Heures
        <Select value={hours} onValueChange={onHoursChange}>
          <SelectTrigger
            aria-label={`Heures ${label}`}
            className="h-11 w-full sm:h-9"
          >
            <SelectValue placeholder="Heures" />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 13 }, (_, value) => (
              <SelectItem key={value} value={String(value)}>
                {value} h
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
        Minutes
        <Select value={minutes} onValueChange={onMinutesChange}>
          <SelectTrigger
            aria-label={`Minutes ${label}`}
            className="h-11 w-full sm:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {minuteOptions.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {String(value).padStart(2, '0')} min
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
    </>
  );
}

export function PlanningView({
  planning,
  runs,
  hideAmounts,
  onAddPlanning,
  onUpdatePlanning,
  onDeletePlanning,
  onOpenDay,
  onOpenImport,
}: PlanningViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | 'Semaine' | 'Week-End'>('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [formOpen, setFormOpen] = useState(false);
  const [newDate, setNewDate] = useState(() => toInputValue(getTomorrow()));
  const [newType, setNewType] = useState<'Semaine' | 'Week-End'>(() => getDayType(getTomorrow()));
  const [newHours, setNewHours] = useState('');
  const [newMinutes, setNewMinutes] = useState('0');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<PlanningEntry | null>(null);
  const [dialogMode, setDialogMode] = useState<'edit' | 'delete'>('edit');
  const [editDate, setEditDate] = useState('');
  const [editType, setEditType] = useState<'Semaine' | 'Week-End'>('Semaine');
  const [editHours, setEditHours] = useState('');
  const [editMinutes, setEditMinutes] = useState('0');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [savingDialog, setSavingDialog] = useState(false);

  const dateToInputValue = (date: string) => {
    const parsed = parseFrenchDate(date);
    return parsed ? toInputValue(parsed) : '';
  };

  const inputValueToDate = (value: string) => {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  };

  const openEditDialog = (entry: PlanningEntry) => {
    setDialogMode('edit');
    setSelectedEntry(entry);
    setEditDate(dateToInputValue(entry.Date));
    setEditType(entry.TYPE.toLowerCase().includes('week') ? 'Week-End' : 'Semaine');
    const durationParts = getPlanningDurationParts(Number(entry.Heure));
    setEditHours(durationParts.hours);
    setEditMinutes(durationParts.minutes);
    setDialogError(null);
  };

  const openDeleteDialog = (entry: PlanningEntry) => {
    setDialogMode('delete');
    setSelectedEntry(entry);
    setDialogError(null);
  };

  const statsByDate = useMemo(() => {
    const map = new Map<string, { revenue: number; runs: number; orders: number }>();
    for (const r of runs) {
      const prev = map.get(r.date) ?? { revenue: 0, runs: 0, orders: 0 };
      prev.revenue += r.gainReal;
      prev.runs += 1;
      prev.orders += r.orderCount;
      map.set(r.date, prev);
    }
    return map;
  }, [runs]);

  const now = new Date();
  const todayTime = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  // What comes next first, soonest on top; then the history, latest on top.
  const { filtered, upcomingIds } = useMemo(() => {
    const isUpcoming = (entry: PlanningEntry) =>
      (parseFrenchDate(entry.Date)?.getTime() ?? 0) >= todayTime && !statsByDate.has(entry.Date);
    const entries = planning
      .filter((p) => {
        if (filterType === 'ALL') return true;
        return p.TYPE.toLowerCase() === filterType.toLowerCase();
      })
      .slice()
      .sort((a, b) => {
        const da = parseFrenchDate(a.Date)?.getTime() ?? 0;
        const db = parseFrenchDate(b.Date)?.getTime() ?? 0;
        return db - da;
      });
    const upcoming = entries.filter(isUpcoming).reverse();
    return {
      filtered: [...upcoming, ...entries.filter((entry) => !isUpcoming(entry))],
      upcomingIds: new Set(upcoming.map(({ id }) => id)),
    };
  }, [planning, filterType, statsByDate, todayTime]);

  const totalHours = useMemo(
    () => filtered.reduce((acc, p) => acc + Number(p.Heure ?? 0), 0),
    [filtered]
  );

  const upcomingHours = filtered.reduce(
    (total, entry) => total + (upcomingIds.has(entry.id) ? Number(entry.Heure ?? 0) : 0),
    0
  );

  const visible = filtered.slice(0, visibleCount);
  const rates = useMemo(() => getShiftRates(runs, planning), [runs, planning]);
  const monthTotals = useMemo(() => {
    const totals = new Map<string, { hours: number; paidHours: number; pay: number; dates: Set<string> }>();
    for (const entry of filtered) {
      const date = parseFrenchDate(entry.Date);
      if (!date) continue;
      const upcoming = upcomingIds.has(entry.id);
      const key = upcoming ? UPCOMING_KEY : getMonthKey(date);
      const total = totals.get(key) ?? { hours: 0, paidHours: 0, pay: 0, dates: new Set<string>() };
      const hours = Number(entry.Heure ?? 0);
      total.hours += hours;
      const deliveries = statsByDate.get(entry.Date)?.revenue;
      if (upcoming) {
        total.pay += estimateShift(entry, rates);
      } else if (deliveries !== undefined) {
        // Like everywhere else, a month only counts the days whose captures were imported.
        total.paidHours += hours;
        if (!total.dates.has(entry.Date)) total.pay += deliveries;
        total.dates.add(entry.Date);
      }
      totals.set(key, total);
    }
    return totals;
  }, [filtered, upcomingIds, statsByDate, rates]);
  const getMonthDetail = (key: string) => {
    const total = monthTotals.get(key);
    const hours = total?.hours ?? 0;
    // Rounded as in buildPeriodSummaries, so that both pages show the same cent.
    const pay = Number(((total?.paidHours ?? 0) * HOURLY_BASE_RATE + (total?.pay ?? 0)).toFixed(2));
    return (
      <>
        {formatDuration(hours)}
        <span className={cn('ml-3', key !== UPCOMING_KEY && 'font-semibold text-[var(--ink)]')}>
          {key === UPCOMING_KEY ? formatEstimate(pay) : formatCurrency(pay, hideAmounts)}
        </span>
      </>
    );
  };
  const formatEstimate = (pay: number) => (hideAmounts ? '•• €' : `≈ ${formatNumber(pay, 0)} €`);
  const visibleMonths: { key: string; entries: PlanningEntry[] }[] = [];
  for (const entry of visible) {
    const date = parseFrenchDate(entry.Date);
    if (!date) continue;
    const key = upcomingIds.has(entry.id) ? UPCOMING_KEY : getMonthKey(date);
    const last = visibleMonths[visibleMonths.length - 1];
    if (last?.key === key) last.entries.push(entry);
    else visibleMonths.push({ key, entries: [entry] });
  }

  // The top of the page ignores the filter of the list. The month counts as on the home page.
  const { coming, month, monthDays } = useMemo(() => {
    const today = new Date(todayTime);
    const worked = splitPlanningByDate(planning).realized.filter(({ Date: day }) => statsByDate.has(day));
    const inMonth = worked.filter(({ Date: day }) => {
      const date = parseFrenchDate(day);
      return date !== null && getMonthKey(date) === getMonthKey(today);
    });
    return {
      coming: planning
        .flatMap((entry) => {
          const date = parseFrenchDate(entry.Date);
          return date && date.getTime() >= todayTime && !statsByDate.has(entry.Date)
            ? [{ ...entry, date, expected: estimateShift(entry, rates) }]
            : [];
        })
        .sort((a, b) => a.date.getTime() - b.date.getTime()),
      month: buildPeriodSummaries(runs, worked, 'month').find(({ key }) => key === getMonthKey(today)),
      monthDays: new Set(inMonth.map(({ Date: day }) => day)).size,
    };
  }, [planning, runs, rates, statsByDate, todayTime]);

  const getGroupLabel = (key: string) =>
    key === UPCOMING_KEY ? 'À venir' : formatMonthKeyLabel(key);
  const getDayLabel = (entry: PlanningEntry) => {
    const date = parseFrenchDate(entry.Date);
    return date ? formatDayName(date) : entry.Date;
  };

  const handleAddPlanning = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const duration = getPlanningDuration(newHours, newMinutes);
    if (!newDate || !duration) {
      setCreateError(
        'Indiquez une date et une durée par pas de 5 minutes, supérieure à 0 et limitée à 12 heures.'
      );
      return;
    }

    const date = inputValueToDate(newDate);
    if (
      planning.some(
        (entry) =>
          entry.Date === date &&
          entry.TYPE === newType &&
          Math.round(Number(entry.Heure) * 60) === duration.minutes
      )
    ) {
      setCreateError('Ce shift existe déjà dans le planning.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      await onAddPlanning({
        Date: date,
        TYPE: newType,
        Heure: duration.decimalHours,
      });
      // The next shift is often the day after.
      const [year, month, day] = newDate.split('-').map(Number);
      const next = new Date(year, month - 1, day + 1);
      setNewDate(toInputValue(next));
      setNewType(getDayType(next));
      setNewHours('');
      setNewMinutes('0');
      setFormOpen(false);
    } catch (error) {
      setCreateError(
        getErrorMessage(error, 'Impossible d’ajouter ce shift au planning.')
      );
    } finally {
      setCreating(false);
    }
  };

  const handleUpdatePlanning = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!selectedEntry) return;

    const duration = getPlanningDuration(editHours, editMinutes);
    if (!editDate || !duration) {
      setDialogError(
        'Indiquez une date et une durée par pas de 5 minutes, supérieure à 0 et limitée à 12 heures.'
      );
      return;
    }

    const date = inputValueToDate(editDate);
    const hasChanged =
      date !== selectedEntry.Date ||
      editType !== selectedEntry.TYPE ||
      duration.minutes !== Math.round(Number(selectedEntry.Heure) * 60);
    if (
      hasChanged &&
      planning.some(
        (entry) =>
          entry.id !== selectedEntry.id &&
          entry.Date === date &&
          entry.TYPE === editType &&
          Math.round(Number(entry.Heure) * 60) === duration.minutes
      )
    ) {
      setDialogError('Ce shift existe déjà dans le planning.');
      return;
    }

    setSavingDialog(true);
    setDialogError(null);
    try {
      await onUpdatePlanning(selectedEntry.id, {
        Date: date,
        TYPE: editType,
        Heure: duration.decimalHours,
      });
      setSelectedEntry(null);
    } catch (error) {
      setDialogError(getErrorMessage(error, 'Impossible de modifier ce shift.'));
    } finally {
      setSavingDialog(false);
    }
  };

  const handleDeletePlanning = async () => {
    if (!selectedEntry) return;

    setSavingDialog(true);
    setDialogError(null);
    try {
      await onDeletePlanning(selectedEntry.id);
      setSelectedEntry(null);
    } catch (error) {
      setDialogError(getErrorMessage(error, 'Impossible de supprimer ce shift.'));
    } finally {
      setSavingDialog(false);
    }
  };

  return (
    <div className="stack">
      {planning.length > 0 && (
        <Overview
          hero={
            coming.length > 0
              ? {
                  label: 'À venir',
                  value: formatEstimate(coming.reduce((total, { expected }) => total + expected, 0)),
                  pills: [
                    'Estimation',
                    formatDuration(coming.reduce((total, { Heure }) => total + Number(Heure), 0)),
                    `${coming.length} shift${coming.length > 1 ? 's' : ''}`,
                  ],
                }
              : {
                  label: 'Ce mois-ci',
                  value: <Money value={month?.totalPay ?? 0} hide={hideAmounts} />,
                  pills: [`${month?.ordersCount ?? 0} courses`],
                }
          }
          tiles={[
            {
              label: now.toLocaleDateString('fr-FR', { month: 'long' }),
              value: formatDuration(month?.hoursWorked ?? 0),
              pill: `${monthDays} jour${monthDays > 1 ? 's' : ''}`,
            },
            {
              label: 'Par jour',
              value: <Money value={monthDays > 0 ? (month?.totalPay ?? 0) / monthDays : 0} hide={hideAmounts} />,
              pill: `${hideAmounts ? '••' : formatNumber(month?.hourlyRate ?? 0, 2)} €/h`,
            },
          ]}
          night={getNextShiftAnswer(coming[0], hideAmounts)}
        />
      )}
      <Card>
        <CardHeader className="hidden sm:flex">
          <CardTitle>Ajouter un shift</CardTitle>
        </CardHeader>
        <button
          type="button"
          aria-expanded={formOpen}
          aria-controls="planning-form"
          onClick={() => setFormOpen((open) => !open)}
          className="flex min-h-14 w-full cursor-pointer items-center justify-between px-4 text-sm font-semibold tracking-tight text-[var(--ink)] sm:hidden"
        >
          Ajouter un shift
          <Plus
            size={18}
            strokeWidth={1.8}
            aria-hidden="true"
            className={cn('transition-transform', formOpen && 'rotate-45')}
          />
        </button>
        <CardContent id="planning-form" className={cn(!formOpen && 'hidden sm:block')}>
          <form
            onSubmit={handleAddPlanning}
            className="grid min-w-0 grid-cols-2 items-end gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(5rem,0.7fr)_minmax(5rem,0.7fr)_auto]"
          >
            <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
              Date
              <Input
                type="date"
                required
                value={newDate}
                onChange={(event) => {
                  const value = event.target.value;
                  setNewDate(value);
                  if (value) {
                    const weekday = new Date(`${value}T12:00:00`).getDay();
                    setNewType(weekday === 0 || weekday === 6 ? 'Week-End' : 'Semaine');
                  }
                }}
              />
            </label>
            <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
              Type
              <Select
                value={newType}
                onValueChange={(value) =>
                  setNewType(value === 'Week-End' ? 'Week-End' : 'Semaine')
                }
              >
                <SelectTrigger
                  aria-label="Type du shift"
                  className="h-11 w-full sm:h-9"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Semaine">Semaine</SelectItem>
                  <SelectItem value="Week-End">Week-End</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <DurationFields
              hours={newHours}
              minutes={newMinutes}
              onHoursChange={(value) => {
                setNewHours(value);
                if (value === '12') setNewMinutes('0');
              }}
              onMinutesChange={setNewMinutes}
              label="du shift"
            />
            <Button
              type="submit"
              disabled={creating}
              className="col-span-2 w-full shrink-0 xl:col-span-1 xl:w-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? 'Ajout…' : 'Ajouter'}
            </Button>
          </form>
          {createError && (
            <p role="alert" className="mt-3 text-xs text-red-700">
              {createError}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div>
              <CardTitle className="tabular-nums">
                {filtered.length} shift{filtered.length > 1 ? 's' : ''}
              </CardTitle>
              <p className="mt-1 text-[13px] tabular-nums text-[var(--muted)]">
                {formatDuration(totalHours)}
                {upcomingHours > 0 && `, dont ${formatDuration(upcomingHours)} à venir`}
              </p>
            </div>
          </div>

          <Tabs
            value={filterType}
            onValueChange={(v) => {
              setFilterType(v as 'ALL' | 'Semaine' | 'Week-End');
              setVisibleCount(PAGE_SIZE);
            }}
          >
            <TabsList>
              <TabsTrigger value="ALL">Tous</TabsTrigger>
              <TabsTrigger value="Semaine">Semaine</TabsTrigger>
              <TabsTrigger value="Week-End">Week-End</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <CardContent className="p-0 sm:p-0">
          <div className="lg:hidden">
            {visibleMonths.map((month) => (
              <section key={month.key}>
                <ListGroupHeader
                  label={getGroupLabel(month.key)}
                  detail={getMonthDetail(month.key)}
                />
                {month.entries.map((entry) => {
                  const parsed = parseFrenchDate(entry.Date);
                  const isUpcoming = upcomingIds.has(entry.id);
                  const dayStats = statsByDate.get(entry.Date);
                  const courses = dayStats?.revenue ?? 0;
                  const base = Number(entry.Heure ?? 0) * HOURLY_BASE_RATE;
                  const total = base + courses;
                  const hourly = entry.Heure > 0 ? total / entry.Heure : 0;

                  return (
                    <ListRow
                      key={entry.id}
                      lead={parsed && <DateTile date={parsed} />}
                      title={getDayLabel(entry)}
                      meta={`${formatDuration(entry.Heure)}${dayStats ? ` · ${dayStats.orders} course${dayStats.orders > 1 ? 's' : ''}` : ''}`}
                      soft={!dayStats}
                      value={
                        isUpcoming
                          ? formatEstimate(estimateShift(entry, rates))
                          : formatCurrency(total, hideAmounts)
                      }
                      valueMeta={
                        isUpcoming
                          ? 'estimé'
                          : dayStats
                            ? `${hideAmounts ? '••' : formatNumber(hourly, 2)} €/h`
                            : 'base seule'
                      }
                    >
                      {!isUpcoming && (
                        <ListDetails
                          items={[
                            { label: 'Type', value: entry.TYPE },
                            { label: 'Base horaire', value: formatCurrency(base, hideAmounts) },
                            {
                              label: `Courses, ${dayStats?.runs ?? 0} trajets`,
                              value: formatCurrency(courses, hideAmounts),
                            },
                          ]}
                        />
                      )}
                      {!isUpcoming && parsed && (
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full"
                          onClick={() => (dayStats ? onOpenDay(parsed) : onOpenImport())}
                        >
                          {dayStats ? 'Voir les courses du jour' : 'Importer les captures du jour'}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      )}
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="flex-1"
                          aria-label={`Modifier le shift du ${entry.Date}`}
                          onClick={() => openEditDialog(entry)}
                        >
                          <Pencil className="h-4 w-4" />
                          Modifier
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="flex-1 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                          aria-label={`Supprimer le shift du ${entry.Date}`}
                          onClick={() => openDeleteDialog(entry)}
                        >
                          <Trash2 className="h-4 w-4" />
                          Supprimer
                        </Button>
                      </div>
                    </ListRow>
                  );
                })}
              </section>
            ))}
            {filtered.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">Aucun shift.</p>
            )}
          </div>
          <div className="hidden lg:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Jour</TableHead>
                <TableHead className="text-right">Durée</TableHead>
                <TableHead className="text-right">Base</TableHead>
                <TableHead className="text-right">Courses</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="pr-5">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleMonths.map((month) => (
                <Fragment key={month.key}>
                  <tr className="group-band border-y border-[var(--line)]">
                    <th scope="rowgroup" colSpan={2} className="px-5 py-2.5 text-left text-[13px] font-semibold text-[var(--ink)]">
                      {getGroupLabel(month.key)}
                    </th>
                    <td colSpan={3} className="px-[var(--cell-x)] py-2.5 text-right text-[13px] tabular-nums text-[var(--muted)]">
                      {getMonthDetail(month.key)}
                    </td>
                    <td />
                  </tr>
                  {month.entries.map((p) => {
                const parsed = parseFrenchDate(p.Date);
                const isUpcoming = upcomingIds.has(p.id);
                const dayStats = statsByDate.get(p.Date);
                const courses = dayStats?.revenue ?? 0;
                const base = Number(p.Heure ?? 0) * HOURLY_BASE_RATE;
                const total = base + courses;
                const hourly = p.Heure > 0 ? total / p.Heure : 0;

                return (
                  <TableRow key={p.id}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-3">
                        {parsed && <DateTile date={parsed} />}
                        <div className="min-w-0">
                          {dayStats && parsed ? (
                            <button
                              type="button"
                              title="Voir les courses du jour"
                              onClick={() => onOpenDay(parsed)}
                              className="row-title text-link"
                            >
                              <span>{getDayLabel(p)}</span>
                            </button>
                          ) : (
                            <span className="row-title">{getDayLabel(p)}</span>
                          )}
                          <span className="row-meta">{p.TYPE}</span>
                        </div>
                        {!isUpcoming && !dayStats && (
                          <Button type="button" variant="secondary" size="sm" onClick={onOpenImport}>
                            Importer
                          </Button>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-sm tabular-nums text-[var(--ink)]">
                      {formatDuration(p.Heure)}
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums text-[var(--muted)]">
                      {!isUpcoming && formatCurrency(base, hideAmounts)}
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums text-[var(--muted)]">
                      {dayStats && (
                        <>
                          <span className="block text-[var(--ink-soft)]">{formatCurrency(courses, hideAmounts)}</span>
                          <span className="row-meta">
                            {dayStats.orders} course{dayStats.orders > 1 ? 's' : ''}
                          </span>
                        </>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="row-value" data-soft={!dayStats}>
                        {isUpcoming
                          ? formatEstimate(estimateShift(p, rates))
                          : formatCurrency(total, hideAmounts)}
                      </span>
                      <span className="row-meta">
                        {isUpcoming
                          ? 'estimé'
                          : dayStats
                            ? `${hideAmounts ? '••' : formatNumber(hourly, 2)} €/h`
                            : 'base seule'}
                      </span>
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title="Modifier le shift"
                          aria-label={`Modifier le shift du ${p.Date}`}
                          onClick={() => openEditDialog(p)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                          title="Supprimer le shift"
                          aria-label={`Supprimer le shift du ${p.Date}`}
                          onClick={() => openDeleteDialog(p)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
                  })}
                </Fragment>
              ))}
            </TableBody>
          </Table>
          </div>
        </CardContent>
        <LoadMore
          visible={visibleCount}
          total={filtered.length}
          step={PAGE_SIZE}
          noun="shifts"
          onMore={() => setVisibleCount((count) => count + PAGE_SIZE)}
        />
      </Card>

      <Dialog
        open={selectedEntry !== null}
        onOpenChange={(open) => {
          if (!open && !savingDialog) {
            setSelectedEntry(null);
            setDialogError(null);
          }
        }}
      >
        <DialogContent className="px-4 pt-5 sm:max-w-md sm:px-5">
          {selectedEntry && dialogMode === 'edit' && (
            <form onSubmit={handleUpdatePlanning} className="space-y-4">
              <div>
                <DialogTitle>Modifier le shift</DialogTitle>
                <DialogDescription className="mt-1">
                  Modifiez la date, le type ou la durée de ce shift.
                </DialogDescription>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Date
                  <Input
                    type="date"
                    required
                    value={editDate}
                    onChange={(event) => {
                      const value = event.target.value;
                      setEditDate(value);
                      if (value) {
                        const weekday = new Date(`${value}T12:00:00`).getDay();
                        setEditType(
                          weekday === 0 || weekday === 6 ? 'Week-End' : 'Semaine'
                        );
                      }
                    }}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Type
                  <Select
                    value={editType}
                    onValueChange={(value) =>
                      setEditType(value === 'Week-End' ? 'Week-End' : 'Semaine')
                    }
                  >
                    <SelectTrigger aria-label="Type du shift" className="h-11 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Semaine">Semaine</SelectItem>
                      <SelectItem value="Week-End">Week-End</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <DurationFields
                  hours={editHours}
                  minutes={editMinutes}
                  onHoursChange={(value) => {
                    setEditHours(value);
                    if (value === '12') setEditMinutes('0');
                  }}
                  onMinutesChange={setEditMinutes}
                  label="du shift"
                />
              </div>
              {dialogError && (
                <p role="alert" className="text-xs text-red-700">
                  {dialogError}
                </p>
              )}
              <DialogActions>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={savingDialog}
                  onClick={() => setSelectedEntry(null)}
                >
                  Annuler
                </Button>
                <Button type="submit" disabled={savingDialog}>
                  {savingDialog ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
              </DialogActions>
            </form>
          )}

          {selectedEntry && dialogMode === 'delete' && (
            <div className="space-y-4 pb-5">
              <div>
                <DialogTitle>Supprimer ce shift ?</DialogTitle>
                <DialogDescription className="mt-1">
                  Le shift du {selectedEntry.Date} sera retiré du planning. Les courses
                  déjà enregistrées pour cette date resteront intactes.
                </DialogDescription>
              </div>
              {dialogError && (
                <p role="alert" className="text-xs text-red-700">
                  {dialogError}
                </p>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={savingDialog}
                  onClick={() => setSelectedEntry(null)}
                  className="h-11 sm:h-9"
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 border-red-200 text-red-700 hover:bg-red-50 sm:h-9"
                  disabled={savingDialog}
                  onClick={handleDeletePlanning}
                >
                  {savingDialog ? 'Suppression…' : 'Supprimer le shift'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
