import { useMemo, useState } from 'react';
import { CalendarClock, Clock } from 'lucide-react';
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

interface PlanningViewProps {
  planning: PlanningEntry[];
  runs: DeliveryRun[];
  hideAmounts: boolean;
}

export function PlanningView({
  planning,
  runs,
  hideAmounts,
}: PlanningViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | 'Semaine' | 'Week-End'>('ALL');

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

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-950 text-zinc-50 shadow-[0_1px_2px_rgba(17,17,19,0.2)]">
              <CalendarClock className="h-4 w-4" />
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
        </CardContent>
      </Card>
    </div>
  );
}
