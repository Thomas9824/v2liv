import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { DeliveryRun } from '../types/database';
import { formatCurrency, formatNumber } from '../lib/analytics';
import { PayExtras } from './PayExtras';
import { ListDetails, ListRow } from './ui/list-row';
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
import { GeometricMark } from './ui/geometric-mark';

interface RecentRunsTableProps {
  runs: DeliveryRun[];
  hideAmounts: boolean;
}

export function RecentRunsTable({ runs, hideAmounts }: RecentRunsTableProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs
      .filter((r) => {
        if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;
        if (!q) return true;
        return (
          r.restaurants.some((name) => name.toLowerCase().includes(q)) ||
          r.codes.some((code) => code.toLowerCase().includes(q)) ||
          r.orders.some((order) => order['Adresse livraison']?.toLowerCase().includes(q)) ||
          r.date.includes(q)
        );
      })
      .slice(0, 15);
  }, [runs, query, typeFilter]);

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
              placeholder="Resto, code, adresse…"
              aria-label="Rechercher un trajet"
              type="search"
              enterKeyHint="search"
              className="w-full pl-8"
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-full sm:w-[120px]" aria-label="Type de trajet">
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

      <CardContent className="border-t border-[var(--line)] p-0 sm:p-0 lg:hidden">
        {filtered.map((run) => (
          <ListRow
            key={run.id}
            title={run.restaurants.join(' + ')}
            meta={`${run.date} · ${run.type} · ${formatNumber(run.distanceReal, 2)} km`}
            value={formatCurrency(run.gainReal, hideAmounts)}
          >
            <ListDetails
              items={[
                { label: run.codes.length > 1 ? 'Codes' : 'Code', value: run.codes.join(' · ') },
                { label: 'Rentabilité', value: `${formatNumber(run.euroPerKm, 2)} €/km` },
                ...(run.shiftType
                  ? [
                      {
                        label: 'Shift',
                        value: `${run.shiftType} · ${formatNumber(run.shiftHours ?? 0, 2)} h`,
                      },
                    ]
                  : []),
                ...(run.tip
                  ? [{ label: 'Pourboire', value: formatCurrency(run.tip, hideAmounts) }]
                  : []),
                ...(run.bonus
                  ? [{ label: 'Prime', value: formatCurrency(run.bonus, hideAmounts) }]
                  : []),
              ]}
            />
          </ListRow>
        ))}
        {filtered.length === 0 && (
          <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">Aucun trajet trouvé.</p>
        )}
      </CardContent>

      <CardContent className="hidden p-0 sm:p-0 lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Trajet / Restaurants</TableHead>
              <TableHead>Date & Shift</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Distance</TableHead>
              <TableHead className="text-right">Gain trajet</TableHead>
              <TableHead className="text-right pr-5">€/km</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="pl-5">
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-950 max-w-[190px] truncate min-[1400px]:max-w-[240px]">
                        {run.restaurants.join(' + ')}
                      </p>
                      <div className="flex items-center gap-1.5 text-2xs text-zinc-400 max-w-[190px] truncate min-[1400px]:max-w-[260px]">
                        <span>{run.codes.join(' · ')}</span>
                        {run.orders.some((order) => order['Adresse livraison']) && (
                          <span className="inline-flex items-center gap-0.5 text-zinc-500">
                            <GeometricMark
                              icon="map"
                              size="xs"
                              className="text-[var(--accent-text)]"
                            />
                            {run.orders.filter((order) => order['Adresse livraison']).length}
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-zinc-500 tabular-nums whitespace-nowrap">
                    <div>
                      <span className="text-zinc-900">{run.date}</span>
                      {run.shiftType && (
                        <p className="text-2xs text-zinc-400">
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
            ))}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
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
