import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Search } from 'lucide-react';
import type { Livraison } from '../types/database';
import {
  aggregateRestaurants,
  formatCurrency,
  formatMonthKeyLabel,
  formatNumber,
  getAvailableMonths,
} from '../lib/analytics';
import { useRouteParam } from '../lib/navigation';
import { parsePeriod } from '../lib/route';
import type { Period } from '../lib/search';
import { ListDetails, ListRow, LoadMore, Rank } from './ui/list-row';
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
import { Button } from './ui/button';
import { Money } from './ui/money';
import { Overview } from './ui/overview';

interface RestaurantsViewProps {
  livraisons: Livraison[];
  hideAmounts: boolean;
  onOpenCourses: (query: string, period: Period | null) => void;
}

/** Every month: the filter is then left out of the address. */
const ALL_MONTHS = 'ALL';

const PAGE_SIZE = 30;

/** Below, the gain per kilometre of a restaurant is a matter of luck. */
const MIN_DELIVERIES = 10;

export function RestaurantsView({
  livraisons,
  hideAmounts,
  onOpenCourses,
}: RestaurantsViewProps) {
  const [query, setQuery] = useRouteParam('q');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [monthFilter, setMonthFilter] = useRouteParam('mois', ALL_MONTHS);
  const [sortBy, setSortBy] = useRouteParam('tri', 'count');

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

  const openCourses = (name: string) =>
    onOpenCourses(name, monthFilter === ALL_MONTHS ? null : parsePeriod(monthFilter));
  const highestShare = Math.max(1, ...restaurants.map((r) => r.revenueSharePct));

  const sum = (key: 'totalRevenue' | 'tips') => restaurants.reduce((total, r) => total + r[key], 0);
  const byRevenue = restaurants.slice().sort((a, b) => b.totalRevenue - a.totalRevenue);
  const top = byRevenue[0];
  const bestPerKm = restaurants
    .filter((r) => r.count >= MIN_DELIVERIES && r.euroPerKm > 0)
    .reduce<(typeof restaurants)[number] | null>((best, r) => (best && best.euroPerKm >= r.euroPerKm ? best : r), null);

  return (
    <div className="stack">
    {top && (
      <Overview
        compact
        hero={{
          label: 'Rapporte le plus',
          value: top.name,
          pills: [
            formatCurrency(top.totalRevenue, hideAmounts),
            `${formatNumber(top.revenueSharePct, 0)} % des gains`,
            `${top.count} livraisons`,
          ],
          bars: byRevenue.slice(0, PAGE_SIZE).map((r) => r.totalRevenue).reverse(),
          onOpen: () => openCourses(top.name),
        }}
        tiles={[
          {
            label: 'Par livraison',
            value: <Money value={totalDeliveries > 0 ? sum('totalRevenue') / totalDeliveries : 0} hide={hideAmounts} />,
          },
          { label: 'Pourboires', value: <Money value={sum('tips')} hide={hideAmounts} /> },
        ]}
        night={
          bestPerKm
            ? {
                label: 'Paie le mieux au kilomètre',
                value: bestPerKm.name,
                pills: [`${hideAmounts ? '••' : formatNumber(bestPerKm.euroPerKm, 2)} €/km`, `${bestPerKm.count} livraisons`],
                onOpen: () => openCourses(bestPerKm.name),
              }
            : undefined
        }
      />
    )}
    <Card>
      <CardHeader className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div>
            <CardTitle>
              {restaurants.length} restaurant{restaurants.length > 1 ? 's' : ''}
            </CardTitle>
            <p className="mt-1 text-[13px] text-[var(--muted)] tabular-nums">
              {totalDeliveries.toLocaleString('fr-FR')} livraisons sur{' '}
              {monthFilter === ALL_MONTHS
                ? 'toute la période'
                : formatMonthKeyLabel(monthFilter)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 min-w-0 sm:w-48">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer un restaurant…"
              aria-label="Filtrer un restaurant"
              type="search"
              enterKeyHint="search"
              className="w-full pl-8"
            />
          </div>

          <Select value={monthFilter} onValueChange={setMonthFilter}>
            <SelectTrigger className="w-full sm:w-[160px]" aria-label="Période">
              <SelectValue placeholder="Période" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_MONTHS}>Tous les mois</SelectItem>
              {availableMonths.map((m) => (
                <SelectItem key={m} value={m}>
                  {formatMonthKeyLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={sortBy}
            onValueChange={setSortBy}
          >
            <SelectTrigger className="w-full sm:w-[180px]" aria-label="Trier par">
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

      <CardContent className="border-t border-[var(--line)] p-0 sm:p-0 lg:hidden">
        {restaurants.slice(0, visibleCount).map((restaurant, index) => (
          <ListRow
            key={restaurant.name}
            lead={<Rank value={index + 1} />}
            title={restaurant.name}
            meta={`${restaurant.count} livraisons`}
            value={formatCurrency(restaurant.totalRevenue, hideAmounts)}
            valueMeta={`${formatNumber(restaurant.revenueSharePct, 1)} % du total`}
          >
            <ListDetails
              items={[
                { label: 'Par km', value: formatCurrency(restaurant.euroPerKm, hideAmounts) },
                { label: 'Gain moyen', value: formatCurrency(restaurant.avgRevenue, hideAmounts) },
                {
                  label: 'Distance moyenne',
                  value: `${formatNumber(restaurant.avgDistance, 2)} km`,
                },
                { label: 'Groupées', value: `${formatNumber(restaurant.groupedSharePct, 0)} %` },
                { label: 'Pourboires', value: formatCurrency(restaurant.tips, hideAmounts) },
                { label: 'Adresses livrées', value: restaurant.uniqueAddresses },
              ]}
            />
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => openCourses(restaurant.name)}
            >
              Voir ses courses
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </ListRow>
        ))}
        {restaurants.length === 0 && (
          <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">
            Aucun restaurant trouvé pour cette sélection.
          </p>
        )}
      </CardContent>

      <CardContent className="hidden p-0 sm:p-0 lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16 pl-5">
                <span className="sr-only">Rang</span>
              </TableHead>
              <TableHead>Restaurant</TableHead>
              <TableHead className="text-right">Gains</TableHead>
              <TableHead>
                <span className="sr-only">Part des gains</span>
              </TableHead>
              <TableHead className="text-right">Par livraison</TableHead>
              <TableHead className="text-right">Par km</TableHead>
              <TableHead className="pr-11 text-right">Pourboires</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {restaurants.slice(0, visibleCount).map((r, idx) => (
              <TableRow
                key={r.name}
                tabIndex={0}
                aria-label={`Voir les courses de ${r.name}`}
                onClick={() => openCourses(r.name)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') openCourses(r.name);
                }}
                className="group cursor-pointer focus-visible:outline-offset-[-2px]"
              >
                <TableCell className="pl-5">
                  <Rank value={idx + 1} />
                </TableCell>
                <TableCell>
                  <span className="row-title">{r.name}</span>
                  <span className="row-meta">
                    {r.count} livraisons, {formatNumber(r.groupedSharePct, 0)} % groupées
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <span className="row-value">{formatCurrency(r.totalRevenue, hideAmounts)}</span>
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-2.5 text-[13px] tabular-nums text-[var(--muted)]">
                    <span aria-hidden="true" className="h-2 w-20 rounded-full bg-[var(--surface-muted)]">
                      <span
                        className="block h-full rounded-full bg-[var(--chart-accent)]"
                        style={{ width: `${(r.revenueSharePct / highestShare) * 100}%` }}
                      />
                    </span>
                    <span className="whitespace-nowrap">{formatNumber(r.revenueSharePct, 1)} %</span>
                  </span>
                </TableCell>
                <TableCell className="text-right text-[13px] tabular-nums text-[var(--ink-soft)]">
                  {formatCurrency(r.avgRevenue, hideAmounts)}
                  <span className="row-meta">{formatNumber(r.avgDistance, 1)} km</span>
                </TableCell>
                <TableCell className="text-right text-[13px] tabular-nums text-[var(--ink-soft)]">
                  {formatCurrency(r.euroPerKm, hideAmounts)}
                </TableCell>
                <TableCell className="pr-5 text-right text-[13px] tabular-nums text-[var(--ink-soft)]">
                  <span className="flex items-center justify-end gap-2.5">
                    {r.tips > 0 ? formatCurrency(r.tips, hideAmounts) : '—'}
                    <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" className="link-row-arrow" />
                  </span>
                </TableCell>
              </TableRow>
            ))}
            {restaurants.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-zinc-400"
                >
                  Aucun restaurant trouvé pour cette sélection.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
      <LoadMore
        visible={visibleCount}
        total={restaurants.length}
        step={PAGE_SIZE}
        noun="restaurants"
        onMore={() => setVisibleCount((count) => count + PAGE_SIZE)}
      />
    </Card>
    </div>
  );
}
