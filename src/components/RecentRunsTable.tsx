import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { DeliveryRun } from '../types/database';
import { formatCurrency, formatNumber } from '../lib/analytics';
import { PayExtras } from './PayExtras';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { Badge } from './ui/badge';
import { Checkbox } from './ui/checkbox';
import { GeometricMark } from './ui/geometric-mark';

interface RecentRunsTableProps {
  runs: DeliveryRun[];
  hideAmounts: boolean;
}

export function RecentRunsTable({ runs, hideAmounts }: RecentRunsTableProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs
      .filter((r) => {
        if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;
        if (!q) return true;
        return (
          r.restaurants.some((name) => name.toLowerCase().includes(q)) ||
          r.codes.some((code) => code.toLowerCase().includes(q)) ||
          r.deliveryPoints.some((pt) => pt.address.toLowerCase().includes(q)) ||
          r.date.includes(q)
        );
      })
      .slice(0, 15);
  }, [runs, query, typeFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-col items-stretch gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Trajets récents</CardTitle>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-48">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Resto, code, adresse..."
              className="w-full pl-8"
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-full sm:w-[120px]">
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous types</SelectItem>
              <SelectItem value="Simple">Simple</SelectItem>
              <SelectItem value="Double">Double</SelectItem>
              <SelectItem value="Triple">Triple</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent className="space-y-2 p-3 sm:hidden">
        {filtered.map((run) => {
          const isSelected = selectedIds.has(run.id);
          return (
            <article
              key={run.id}
              className="surface-inset rounded-lg p-3"
            >
              <div className="flex items-start gap-2.5">
                <Checkbox
                  checked={isSelected}
                  aria-label={`Sélectionner le trajet ${run.restaurants.join(', ')}`}
                  onCheckedChange={() => toggleSelect(run.id)}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-zinc-950">
                    {run.restaurants.join(' + ')}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                    {run.codes.join(' · ')}
                  </p>
                </div>
                <Badge variant={run.orderCount > 1 ? 'default' : 'secondary'}>
                  {run.type}{run.orderCount > 1 ? ` ×${run.orderCount}` : ''}
                </Badge>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-950/[0.07] pt-2.5 text-[11px]">
                <div>
                  <p className="text-zinc-400">Date</p>
                  <p className="mt-0.5 font-medium text-zinc-800">
                    {run.date}
                    {run.shiftType && (
                      <span className="block text-zinc-500">
                        {run.shiftType} · {run.shiftHours}h
                      </span>
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-zinc-400">Distance</p>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-800">
                    {formatNumber(run.distanceReal, 2)} km
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-zinc-400">Gain trajet</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-zinc-950">
                    {formatCurrency(run.gainReal, hideAmounts)}
                  </p>
                  <p className="text-zinc-500">
                    {formatNumber(run.euroPerKm, 2)} €/km
                  </p>
                </div>
              </div>
              <PayExtras
                tip={run.tip}
                bonus={run.bonus}
                hideAmounts={hideAmounts}
                className="mt-2 text-right"
              />
            </article>
          );
        })}
        {filtered.length === 0 && (
          <p className="py-8 text-center text-xs text-zinc-400">
            Aucun trajet trouvé.
          </p>
        )}
      </CardContent>

      <CardContent className="hidden p-0 sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-5"></TableHead>
              <TableHead>Trajet / Restaurants</TableHead>
              <TableHead>Date & Shift</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Distance</TableHead>
              <TableHead className="text-right">Gain trajet</TableHead>
              <TableHead className="text-right pr-5">€/km</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((run) => {
              const isSelected = selectedIds.has(run.id);
              return (
                <TableRow
                  key={run.id}
                  data-state={isSelected ? 'selected' : undefined}
                >
                  <TableCell className="pl-5">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleSelect(run.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-950 truncate max-w-[240px]">
                        {run.restaurants.join(' + ')}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate max-w-[260px]">
                        <span>{run.codes.join(' · ')}</span>
                        {run.deliveryPoints.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-zinc-500">
                            <GeometricMark
                              icon="map"
                              size="xs"
                              className="text-[var(--accent-orange)]"
                            />
                            {run.deliveryPoints.length}
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-zinc-500 tabular-nums whitespace-nowrap">
                    <div>
                      <span className="text-zinc-900">{run.date}</span>
                      {run.shiftType && (
                        <p className="text-[11px] text-zinc-400">
                          {run.shiftType} ({run.shiftHours}h)
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={run.orderCount > 1 ? 'default' : 'secondary'}
                    >
                      {run.type}
                      {run.orderCount > 1 ? ` ×${run.orderCount}` : ''}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-zinc-600 tabular-nums">
                    {formatNumber(run.distanceReal, 2)} km
                  </TableCell>
                  <TableCell className="text-right font-semibold text-zinc-950 tabular-nums">
                    {formatCurrency(run.gainReal, hideAmounts)}
                    <PayExtras tip={run.tip} bonus={run.bonus} hideAmounts={hideAmounts} />
                  </TableCell>
                  <TableCell className="text-right pr-5 tabular-nums">
                    <Badge variant="subtle">
                      {formatNumber(run.euroPerKm, 2)} €/km
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-zinc-400"
                >
                  Aucun trajet trouvé.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
