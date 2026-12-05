import { useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import type { DeliveryRun } from '../types/database';
import { formatCurrency, formatNumber } from '../lib/analytics';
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
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <div>
          <CardTitle>Derniers Trajets</CardTitle>
          <p className="mt-1 text-xs text-zinc-500">
            Commandes groupées jointes au planning et aux adresses géocodées
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Resto, code, adresse..."
              className="w-48 pl-8"
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[120px]">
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

      <CardContent className="p-0">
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
                            · <MapPin className="h-2.5 w-2.5" />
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
                        <p className="text-[10px] text-zinc-400">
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
                  </TableCell>
                  <TableCell className="text-right pr-5 tabular-nums">
                    <Badge variant="outline">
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
