import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Livraison } from '../types/database';
import {
  aggregateRestaurants,
  formatCurrency,
  formatMonthKeyLabel,
  formatNumber,
  getAvailableMonths,
} from '../lib/analytics';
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

interface RestaurantsViewProps {
  livraisons: Livraison[];
  hideAmounts: boolean;
}

type RestaurantSortKey =
  | 'count'
  | 'totalRevenue'
  | 'tips'
  | 'avgRevenue'
  | 'euroPerKm'
  | 'avgDistance';

export function RestaurantsView({
  livraisons,
  hideAmounts,
}: RestaurantsViewProps) {
  const [query, setQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<RestaurantSortKey>('count');

  const availableMonths = useMemo(
    () => getAvailableMonths(livraisons),
    [livraisons]
  );

  const restaurants = useMemo(() => {
    const all = aggregateRestaurants(livraisons, monthFilter);
    const q = query.trim().toLowerCase();
    const filtered = q
      ? all.filter((r) => r.name.toLowerCase().includes(q))
      : all;

    return filtered.slice().sort((a, b) => {
      if (sortBy === 'totalRevenue') return b.totalRevenue - a.totalRevenue;
      if (sortBy === 'tips') return b.tips - a.tips;
      if (sortBy === 'avgRevenue') return b.avgRevenue - a.avgRevenue;
      if (sortBy === 'euroPerKm') return b.euroPerKm - a.euroPerKm;
      if (sortBy === 'avgDistance') return b.avgDistance - a.avgDistance;
      return b.count - a.count || b.totalRevenue - a.totalRevenue;
    });
  }, [livraisons, monthFilter, query, sortBy]);

  const totalDeliveries = useMemo(
    () => restaurants.reduce((acc, r) => acc + r.count, 0),
    [restaurants]
  );

  return (
    <Card>
      <CardHeader className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div>
            <CardTitle>
              Restaurants ({restaurants.length})
            </CardTitle>
            <p className="mt-1 text-xs text-zinc-500 tabular-nums">
              {totalDeliveries.toLocaleString('fr-FR')} livraisons sur{' '}
              {monthFilter === 'ALL'
                ? 'toute la période'
                : formatMonthKeyLabel(monthFilter)}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 sm:w-48">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer un restaurant..."
              className="w-full pl-8"
            />
          </div>

          <Select value={monthFilter} onValueChange={setMonthFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="Période" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous les mois</SelectItem>
              {availableMonths.map((m) => (
                <SelectItem key={m} value={m}>
                  {formatMonthKeyLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={sortBy}
            onValueChange={(v) => setSortBy(v as RestaurantSortKey)}
          >
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Trier par" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="count">Plus de livraisons</SelectItem>
              <SelectItem value="totalRevenue">Revenu total</SelectItem>
              <SelectItem value="tips">Pourboires</SelectItem>
              <SelectItem value="avgRevenue">Gain moyen</SelectItem>
              <SelectItem value="euroPerKm">Rentabilité (€/km)</SelectItem>
              <SelectItem value="avgDistance">Distance moyenne</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent className="space-y-2 p-3 sm:hidden">
        {restaurants.slice(0, 100).map((restaurant, index) => (
          <article
            key={restaurant.name}
            className="surface-inset rounded-lg p-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-950">
                  <span className="mr-1.5 font-mono text-[11px] text-zinc-400">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {restaurant.name}
                </p>
                {restaurant.uniqueAddresses > 0 && (
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {restaurant.uniqueAddresses} adresses livrées
                  </p>
                )}
              </div>
              <p className="shrink-0 text-right">
                <span className="block text-xs font-semibold tabular-nums text-zinc-950">
                  {formatCurrency(restaurant.totalRevenue, hideAmounts)}
                </span>
                <span className="text-[11px] text-zinc-500">
                  {restaurant.count} livraisons
                </span>
              </p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-950/[0.07] pt-2.5 text-[11px]">
              <div>
                <p className="text-zinc-400">Groupées</p>
                <p className="mt-0.5 tabular-nums text-zinc-700">
                  {formatNumber(restaurant.groupedSharePct, 0)}%
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Gain moyen</p>
                <p className="mt-0.5 tabular-nums text-zinc-700">
                  {formatCurrency(restaurant.avgRevenue, hideAmounts)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-zinc-400">Distance moyenne</p>
                <p className="mt-0.5 tabular-nums text-zinc-700">
                  {formatNumber(restaurant.avgDistance, 2)} km
                </p>
                <p className="mt-0.5 tabular-nums text-zinc-500">
                  {formatNumber(restaurant.euroPerKm, 2)} €/km
                </p>
              </div>
            </div>
            <PayExtras
              tip={restaurant.tips}
              bonus={null}
              hideAmounts={hideAmounts}
              className="mt-2"
            />
          </article>
        ))}
        {restaurants.length === 0 && (
          <p className="py-8 text-center text-xs text-zinc-400">
            Aucun restaurant trouvé pour cette sélection.
          </p>
        )}
      </CardContent>

      <CardContent className="hidden p-0 sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5 w-10">#</TableHead>
              <TableHead>Restaurant</TableHead>
              <TableHead className="text-right">Livraisons</TableHead>
              <TableHead className="text-right">Groupées</TableHead>
              <TableHead className="text-right">Gains</TableHead>
              <TableHead className="text-right">Pourboires</TableHead>
              <TableHead className="text-right">Part</TableHead>
              <TableHead className="text-right">Gain Moy.</TableHead>
              <TableHead className="text-right">Dist. Moy.</TableHead>
              <TableHead className="text-right pr-5">€/km</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {restaurants.slice(0, 100).map((r, idx) => (
              <TableRow key={r.name}>
                <TableCell className="pl-5 text-zinc-400 tabular-nums">
                  {idx + 1}
                </TableCell>
                <TableCell>
                  <div>
                    <p className="font-medium text-zinc-950">{r.name}</p>
                    {r.uniqueAddresses > 0 && (
                      <p className="text-[11px] text-zinc-400 tabular-nums">
                        {r.uniqueAddresses} adresses livrées
                      </p>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right font-semibold text-zinc-950 tabular-nums">
                  {r.count}
                </TableCell>
                <TableCell className="text-right text-zinc-600 tabular-nums">
                  {formatNumber(r.groupedSharePct, 0)}%
                </TableCell>
                <TableCell className="text-right font-medium text-zinc-900 tabular-nums">
                  {formatCurrency(r.totalRevenue, hideAmounts)}
                </TableCell>
                <TableCell className="text-right text-zinc-600 tabular-nums">
                  {r.tips > 0 ? formatCurrency(r.tips, hideAmounts) : '—'}
                </TableCell>
                <TableCell className="text-right text-zinc-500 tabular-nums">
                  {formatNumber(r.revenueSharePct, 1)}%
                </TableCell>
                <TableCell className="text-right text-zinc-600 tabular-nums">
                  {formatCurrency(r.avgRevenue, hideAmounts)}
                </TableCell>
                <TableCell className="text-right text-zinc-600 tabular-nums">
                  {formatNumber(r.avgDistance, 2)} km
                </TableCell>
                <TableCell className="text-right pr-5 tabular-nums">
                  <Badge variant="subtle">
                    {formatNumber(r.euroPerKm, 2)} €/km
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {restaurants.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={10}
                  className="py-8 text-center text-zinc-400"
                >
                  Aucun restaurant trouvé pour cette sélection.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
