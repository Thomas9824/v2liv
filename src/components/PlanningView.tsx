import { useMemo, useState } from 'react';
import { Clock, Plus } from 'lucide-react';
import type { DeliveryRun, PlanningEntry } from '../types/database';
import {
  HOURLY_BASE_RATE,
  formatCurrency,
  formatNumber,
  parseFrenchDate,
} from '../lib/analytics';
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
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { PixelGlyph } from './ui/pixel-glyph';

interface PlanningViewProps {
  planning: PlanningEntry[];
  runs: DeliveryRun[];
  hideAmounts: boolean;
  onAddPlanning: (entry: Omit<PlanningEntry, 'id'>) => Promise<void>;
}

export function PlanningView({
  planning,
  runs,
  hideAmounts,
  onAddPlanning,
}: PlanningViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | 'Semaine' | 'Week-End'>('ALL');
  const [newDate, setNewDate] = useState('');
  const [newType, setNewType] = useState<'Semaine' | 'Week-End'>('Semaine');
  const [newHours, setNewHours] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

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

  const filtered = useMemo(() => {
    return planning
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
  }, [planning, filterType]);

  const totalHours = useMemo(
    () => filtered.reduce((acc, p) => acc + Number(p.Heure ?? 0), 0),
    [filtered]
  );

  const now = new Date();
  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59
  );

  const handleAddPlanning = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const hours = Number(newHours.replace(',', '.'));
    if (!newDate || !Number.isFinite(hours) || hours <= 0 || hours > 24) {
      setCreateError('Indiquez une date et une durée comprise entre 0 et 24 heures.');
      return;
    }

    const [year, month, day] = newDate.split('-');
    const date = `${day}/${month}/${year}`;
    if (
      planning.some(
        (entry) =>
          entry.Date === date &&
          entry.TYPE === newType &&
          Number(entry.Heure) === hours
      )
    ) {
      setCreateError('Ce créneau existe déjà dans le planning.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      await onAddPlanning({ Date: date, TYPE: newType, Heure: hours });
      setNewDate('');
      setNewHours('');
    } catch (error) {
      setCreateError(
        error instanceof Error
          ? error.message
          : 'Impossible d’ajouter ce créneau au planning.'
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Ajouter un créneau</CardTitle>
          <p className="text-xs text-zinc-500">
            Enregistre la date, le type de journée et le nombre d’heures dans le planning.
          </p>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAddPlanning}
            className="flex flex-col items-end gap-3 sm:flex-row"
          >
            <label className="w-full space-y-1 text-[11px] text-zinc-500">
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
            <label className="w-full space-y-1 text-[11px] text-zinc-500">
              Type
              <select
                aria-label="Type du créneau"
                value={newType}
                onChange={(event) => setNewType(event.target.value as 'Semaine' | 'Week-End')}
                className="flex h-11 w-full rounded-[9px] border border-zinc-950/10 bg-white/85 px-3 text-xs text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/12 sm:h-8"
              >
                <option value="Semaine">Semaine</option>
                <option value="Week-End">Week-End</option>
              </select>
            </label>
            <label className="w-full space-y-1 text-[11px] text-zinc-500">
              Durée (heures)
              <Input
                type="number"
                min="0.25"
                max="24"
                step="0.25"
                required
                inputMode="decimal"
                placeholder="Ex. 5,5"
                value={newHours}
                onChange={(event) => setNewHours(event.target.value)}
              />
            </label>
            <Button type="submit" disabled={creating} className="h-11 w-full shrink-0 sm:h-8 sm:w-auto">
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
            <div className="dither-dark flex h-9 w-9 items-center justify-center rounded-[8px] text-zinc-50 shadow-[0_1px_2px_rgba(17,17,17,0.2)]">
              <PixelGlyph name="planning" size={16} />
            </div>
            <div>
              <CardTitle>Planning & Shifts ({filtered.length})</CardTitle>
              <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                Total : {formatNumber(totalHours, 2)}h · Base horaire 7,50 €/h incluse
              </p>
            </div>
          </div>

          <Tabs
            value={filterType}
            onValueChange={(v) =>
              setFilterType(v as 'ALL' | 'Semaine' | 'Week-End')
            }
          >
            <TabsList>
              <TabsTrigger value="ALL">Tous</TabsTrigger>
              <TabsTrigger value="Semaine">Semaine</TabsTrigger>
              <TabsTrigger value="Week-End">Week-End</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <CardContent className="p-0">
          <div className="space-y-2 p-3 sm:hidden">
            {filtered.map((entry) => {
              const parsed = parseFrenchDate(entry.Date);
              const isUpcoming = parsed ? parsed > endOfToday : false;
              const dayStats = statsByDate.get(entry.Date);
              const courses = dayStats?.revenue ?? 0;
              const base = Number(entry.Heure ?? 0) * HOURLY_BASE_RATE;
              const total = base + courses;
              const hourly = entry.Heure > 0 ? total / entry.Heure : 0;

              return (
                <article
                  key={entry.id}
                  className="pixel-grid rounded-[10px] border border-zinc-950/[0.08] bg-zinc-50/65 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-zinc-950">
                        {entry.Date}
                      </p>
                      <p className="mt-1 text-[10px] tabular-nums text-zinc-500">
                        {formatNumber(entry.Heure, 2)}h prévues
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={entry.TYPE.toLowerCase().includes('week') ? 'default' : 'secondary'}>
                        {entry.TYPE}
                      </Badge>
                      {isUpcoming && <Badge variant="outline">À venir</Badge>}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-zinc-950/[0.07] pt-2.5 text-[10px]">
                    <div>
                      <p className="text-zinc-400">Fixe</p>
                      <p className="mt-0.5 tabular-nums text-zinc-700">
                        {isUpcoming ? '—' : formatCurrency(base, hideAmounts)}
                      </p>
                    </div>
                    <div>
                      <p className="text-zinc-400">Courses · {dayStats?.runs ?? 0} trajets</p>
                      <p className="mt-0.5 tabular-nums text-zinc-700">
                        {isUpcoming ? '—' : formatCurrency(courses, hideAmounts)}
                      </p>
                    </div>
                    <div>
                      <p className="text-zinc-400">Total jour</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-zinc-950">
                        {isUpcoming ? '—' : formatCurrency(total, hideAmounts)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-zinc-400">Taux horaire</p>
                      <p className="mt-0.5 tabular-nums text-zinc-700">
                        {isUpcoming
                          ? '—'
                          : hideAmounts
                            ? '•• €/h'
                            : `${formatNumber(hourly, 2)} €/h`}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Date</TableHead>
                <TableHead>Créneau</TableHead>
                <TableHead className="text-right">Heures</TableHead>
                <TableHead className="text-right">Fixe (7,50€/h)</TableHead>
                <TableHead className="text-right">Courses</TableHead>
                <TableHead className="text-right">Total jour</TableHead>
                <TableHead className="text-right pr-5">Taux horaire</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => {
                const parsed = parseFrenchDate(p.Date);
                const isUpcoming = parsed ? parsed > endOfToday : false;
                const dayStats = statsByDate.get(p.Date);
                const courses = dayStats?.revenue ?? 0;
                const base = Number(p.Heure ?? 0) * HOURLY_BASE_RATE;
                const total = base + courses;
                const hourly = p.Heure > 0 ? total / p.Heure : 0;

                return (
                  <TableRow key={p.id}>
                    <TableCell className="pl-5 font-medium text-zinc-950 tabular-nums">
                      <div className="flex items-center gap-2">
                        <span>{p.Date}</span>
                        {isUpcoming && <Badge variant="outline">À venir</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.TYPE.toLowerCase().includes('week')
                            ? 'default'
                            : 'secondary'
                        }
                      >
                        {p.TYPE}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-zinc-400" />
                        {formatNumber(p.Heure, 2)}h
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      {isUpcoming ? '—' : formatCurrency(base, hideAmounts)}
                    </TableCell>
                    <TableCell className="text-right text-zinc-600 tabular-nums">
                      {isUpcoming
                        ? '—'
                        : `${formatCurrency(courses, hideAmounts)} (${dayStats?.runs ?? 0})`}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-zinc-950 tabular-nums">
                      {isUpcoming ? '—' : formatCurrency(total, hideAmounts)}
                    </TableCell>
                    <TableCell className="text-right pr-5 tabular-nums">
                      {isUpcoming ? (
                        <span className="text-zinc-400">—</span>
                      ) : (
                        <Badge variant="subtle">
                          {hideAmounts
                            ? '•• €/h'
                            : `${formatNumber(hourly, 2)} €/h`}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
