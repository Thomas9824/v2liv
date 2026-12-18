import { useMemo, useState } from 'react';
import { formatNumber } from '../../lib/analytics';
import {
  MIN_LEVER_SERVICES,
  MIN_YIELD_RUNS,
  buildDistanceYields,
  buildLevers,
  buildRestaurantYields,
  buildTypeYields,
  getUsualRange,
  splitHour,
  type Lever,
  type PayPart,
  type RateName,
  type RestaurantYield,
  type RunYield,
  type ServiceStats,
} from '../../lib/services';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { LinkRow, RowsHeading } from '../ui/list-row';
import { Overview } from '../ui/overview';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import { formatMetric } from './shared';

const PART_COLORS: Record<PayPart['id'], string> = {
  base: 'color-mix(in srgb, var(--muted) 45%, var(--surface))',
  orders: 'var(--chart-run-simple)',
  distance: 'var(--chart-run-double)',
  bonuses: 'color-mix(in srgb, var(--chart-run-double) 50%, var(--surface))',
  tips: 'var(--chart-run-triple)',
};

function formatThreshold({ unit, threshold }: Lever): string {
  if (unit === 'percent') return `${formatNumber(threshold, 0)} %`;
  if (unit === 'km') return `${formatNumber(threshold, 1)} km`;
  if (unit === 'hours') return `${formatNumber(threshold, 1)} h`;
  return `${formatNumber(threshold, 1)} cmd/h`;
}

export function LeversSection({ services, hideAmounts }: { services: ServiceStats[]; hideAmounts: boolean }) {
  const [rate, setRate] = useState<RateName>('weekday');
  const { count, levers, parts, types, distances, range } = useMemo(() => {
    // Both rates together would only show that the weekend pays more.
    const same = services.filter((service) => service.rate === rate);
    return {
      count: same.length,
      levers: buildLevers(same),
      parts: splitHour(same),
      types: buildTypeYields(same),
      distances: buildDistanceYields(same),
      range: getUsualRange(same),
    };
  }, [services, rate]);

  const restaurants = useMemo(() => buildRestaurantYields(services), [services]);

  const perHour = (value: number) => formatMetric(value, 'payPerHour', hideAmounts);
  const signed = (value: number) => (hideAmounts ? perHour(value) : `${value > 0 ? '+' : ''}${perHour(value)}`);
  const [first] = levers;
  const lead = first?.clear ? first : undefined;
  const hour = parts.reduce((sum, part) => sum + part.perHour, 0);

  return (
    <div className="stack">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-[13px] text-[var(--muted)]">{count} services payés au même tarif</p>
        <Tabs value={rate} onValueChange={(value) => setRate(value as RateName)} className="w-full sm:w-auto">
          <TabsList aria-label="Tarif">
            <TabsTrigger value="weekday">Semaine</TabsTrigger>
            <TabsTrigger value="weekend">Week-end</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {count < MIN_LEVER_SERVICES ? (
        <Card>
          <CardContent className="p-5 text-[13px] text-[var(--muted)]">
            Il faut au moins {MIN_LEVER_SERVICES} services avec leurs heures de livraison pour comparer.
          </CardContent>
        </Card>
      ) : (
        <>
          {range && (
            <Overview
              hero={
                lead
                  ? {
                      label: `Ce qui change le plus : ${lead.label.toLowerCase()}`,
                      value: signed(lead.gain),
                      pills: [`au-dessus de ${formatThreshold(lead)}`],
                    }
                  : { label: 'Service habituel', value: perHour(range.middle), pills: ['aucun écart net'] }
              }
              tiles={[
                { label: 'Service creux', value: perHour(range.low), note: '1 sur 10 paie moins' },
                { label: 'Très bon service', value: perHour(range.high), note: '1 sur 10 paie plus' },
              ]}
            />
          )}
          <div className="grid grid-cols-1 items-start gap-[var(--bento-gap)] xl:grid-cols-2">
            <div className="stack min-w-0">
              <Card className="min-w-0">
                <CardHeader className="pb-1">
                  <CardTitle>Ce qui va avec un bon service</CardTitle>
                  <p className="mt-1 text-[13px] text-[var(--muted)]">
                    Vos services coupés en deux moitiés, hors pourboires
                  </p>
                </CardHeader>
                <CardContent>
                  <ul className="rows-flush divide-y divide-[var(--line)]">
                    {levers.map((lever) => (
                      <li key={lever.id}>
                        <LinkRow
                          title={lever.label}
                          meta={
                            lever.clear ? `au-dessus de ${formatThreshold(lever)}` : 'écart trop faible pour conclure'
                          }
                          value={signed(lever.gain)}
                          valueMeta={
                            hideAmounts
                              ? undefined
                              : `${formatNumber(lever.below, 2)} → ${formatNumber(lever.above, 2)}`
                          }
                          soft={!lever.clear}
                        />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
              <Card className="min-w-0">
                <CardHeader className="pb-3">
                  <CardTitle>Une heure de travail</CardTitle>
                  <p className="mt-1 text-[13px] text-[var(--muted)]">{perHour(hour)} en moyenne, pourboires compris</p>
                </CardHeader>
                <CardContent>
                  <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
                    {parts
                      .filter(({ perHour }) => perHour > 0)
                      .map((part) => (
                        <span
                          key={part.id}
                          style={{ flexGrow: part.perHour, flexBasis: 0, backgroundColor: PART_COLORS[part.id] }}
                        />
                      ))}
                  </div>
                  <ul className="mt-3 divide-y divide-[var(--line)]">
                    {parts.map((part) => (
                      <li key={part.id} className="flex items-center gap-3 py-2.5 text-[15px]">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: PART_COLORS[part.id] }}
                        />
                        <span className="min-w-0 flex-1 text-[var(--ink)]">{part.label}</span>
                        <span className="text-[13px] tabular-nums text-[var(--muted)]">
                          {formatNumber((part.perHour / hour) * 100, 0)} %
                        </span>
                        <span className="w-20 text-right font-semibold tabular-nums text-[var(--ink)]">
                          {perHour(part.perHour)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
            <Card className="min-w-0">
              <CardHeader className="pb-1">
                <CardTitle>Quels trajets rapportent le plus ?</CardTitle>
                <p className="mt-1 text-[13px] text-[var(--muted)]">
                  Par heure passée, attente comprise, sans la base horaire ni les pourboires
                </p>
              </CardHeader>
              <CardContent>
                <Yields title="Par type" yields={types} hideAmounts={hideAmounts} />
                <Yields title="Simples, par distance" yields={distances} hideAmounts={hideAmounts} />
                <p className="mt-3 text-[13px] text-[var(--muted)]">
                  À partir de {MIN_YIELD_RUNS} trajets. Le temps va de la livraison précédente à celle-ci.
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
      <Restaurants restaurants={restaurants} />
    </div>
  );
}

function Yields({ title, yields, hideAmounts }: { title: string; yields: RunYield[]; hideAmounts: boolean }) {
  if (yields.length === 0) return null;
  return (
    <>
      <div className="-mx-4 sm:-mx-5">
        <RowsHeading>{title}</RowsHeading>
      </div>
      <ul className="rows-flush divide-y divide-[var(--line)]">
        {yields.map((item) => (
          <li key={item.key}>
            <LinkRow
              title={item.label}
              meta={`${item.runs} trajets`}
              value={formatMetric(item.payPerHour, 'payPerHour', hideAmounts)}
              valueMeta={`${formatNumber(item.minutes, 0)} min`}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function Restaurants({ restaurants }: { restaurants: RestaurantYield[] }) {
  if (restaurants.length === 0) return null;
  const clear = restaurants.filter((restaurant) => restaurant.clear);
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-1">
        <CardTitle>Restaurants qui sortent du lot</CardTitle>
        <p className="mt-1 text-[13px] text-[var(--muted)]">
          Gain par rapport au temps passé, semaine et week-end réunis à tarif égal
        </p>
      </CardHeader>
      <CardContent>
        <ul className="rows-flush divide-y divide-[var(--line)]">
          {clear.map(({ name, runs, minutes, advantage }) => (
            <li key={name}>
              <LinkRow
                title={name}
                meta={`${runs} trajets`}
                value={`${advantage > 0 ? '+' : ''}${formatNumber(advantage, 0)} %`}
                valueMeta={`${formatNumber(minutes, 0)} min`}
              />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-[var(--muted)]">
          {clear.length === 0 && 'Aucun écart net pour l’instant. '}
          {restaurants.length} restaurants comparés, à partir de {MIN_YIELD_RUNS} trajets. Les écarts que le
          hasard peut expliquer ne sont pas affichés.
        </p>
      </CardContent>
    </Card>
  );
}
