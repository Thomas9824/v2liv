import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ChevronRight, Search } from 'lucide-react';
import type { DeliveryMapPoint, DeliveryRun, Livraison } from '../types/database';
import { buildDeliveryMapPoints, formatCurrency } from '../lib/analytics';
import { buildTipAddresses, rankTipAddresses, type TipOrder } from '../lib/tips';
import { Rank } from './ui/list-row';
import { splitAddress } from '../lib/display';
import { navigate, useRouteParam } from '../lib/navigation';
import { joinAddresses } from '../lib/route';
import { loadGeocoder, type AddressPrecision, type Geocoder } from '../lib/geocoder';
// Served under a name that changes with its content: browsers keep it for good.
import addressBaseUrl from '../assets/adresses-angers.txt?url';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { HeroCard } from './ui/overview';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface MapViewProps {
  livraisons: Livraison[];
  runs: DeliveryRun[];
  hideAmounts: boolean;
}

interface AddressRow {
  address: string;
  /** Missing when the address could not be placed. */
  point?: DeliveryMapPoint;
  count: number;
  amount: number;
  detail: string;
}

const PAGE_SIZE = 20;

const openCourses = (point: DeliveryMapPoint) =>
  navigate('courses', { lieu: joinAddresses(point.spellings) });

const PRECISION_NOTES: Record<AddressPrecision, string | null> = {
  numero: null,
  estime: 'Position estimée entre deux numéros',
  rue: 'Placé au milieu de la rue',
};

export function MapView({
  livraisons,
  runs,
  hideAmounts,
}: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [query, setQuery] = useRouteParam('q');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showTips, setShowTips] = useState(false);
  const [tipOrder, setTipOrder] = useState<TipOrder>('count');
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);

  const [geocoder, setGeocoder] = useState<Geocoder | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    if (status !== 'loading') return;
    let active = true;
    loadGeocoder(addressBaseUrl).then(
      (locate) => {
        if (!active) return;
        setGeocoder(() => locate);
        setStatus('ready');
      },
      () => active && setStatus('error')
    );
    return () => {
      active = false;
    };
  }, [status]);

  const { points, unknown } = useMemo(
    () =>
      geocoder ? buildDeliveryMapPoints(livraisons, geocoder) : { points: [], unknown: [] },
    [livraisons, geocoder]
  );

  const tips = useMemo(
    () => new Map((geocoder ? buildTipAddresses(runs, geocoder) : []).map((tip) => [tip.address, tip])),
    [runs, geocoder]
  );

  const rows = useMemo((): AddressRow[] => {
    const q = query.trim().toLowerCase();
    const matches = (address: string, point?: DeliveryMapPoint) =>
      !q ||
      [address, ...(point?.spellings ?? []), ...(point?.restaurants ?? [])].some((text) =>
        text.toLowerCase().includes(q)
      );
    if (!showTips) {
      return points
        .filter((point) => matches(point.address, point))
        .map((point) => ({
          address: point.address,
          point,
          count: point.count,
          amount: point.totalGain,
          detail: point.restaurants.slice(0, 2).join(', '),
        }));
    }
    const byAddress = new Map(points.map((point) => [point.address, point]));
    return rankTipAddresses([...tips.values()], tipOrder).flatMap((tip) => {
      const point = byAddress.get(tip.address);
      if (!matches(tip.address, point)) return [];
      const deliveries = point ? `${point.count} livraison${point.count > 1 ? 's' : ''}` : '';
      const shared =
        tip.shared > 0 ? `${tip.shared} pourboire${tip.shared > 1 ? 's partagés' : ' partagé'}` : '';
      return [
        { ...tip, point, detail: [deliveries, shared].filter(Boolean).join(' · ') },
      ];
    });
  }, [points, tips, showTips, tipOrder, query]);

  const byAmount = showTips && tipOrder === 'amount';
  const noun = showTips ? 'pourboire' : 'course';
  const hasSharedTips = [...tips.values()].some(({ shared }) => shared > 0);
  const approximate = points.filter((p) => p.precision !== 'numero').length;

  const totalDeliveriesMapped = useMemo(
    () => points.reduce((acc, p) => acc + p.count, 0),
    [points]
  );

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: [47.473, -0.552],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors, Base Adresse Nationale',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layerGroup;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();

    for (const { point: pt } of rows) {
      if (!pt) continue;
      const isSelected = selectedAddress === pt.address;
      const radius = Math.min(11, 4 + pt.count * 1.1);

      const marker = L.circleMarker([pt.lat, pt.lng], {
        radius: isSelected ? radius + 3 : radius,
        color: isSelected ? 'var(--ink)' : 'var(--surface-raised)',
        weight: isSelected ? 2.5 : 1.2,
        fillColor: 'var(--accent-text)',
        fillOpacity: isSelected ? 0.98 : 0.72,
      });
      const note = PRECISION_NOTES[pt.precision];
      if (note) {
        marker.setStyle({
          color: isSelected ? 'var(--ink)' : 'var(--accent-text)',
          weight: 2,
          dashArray: '3 3',
          fillOpacity: 0.2,
        });
      }

      const restosPreview = pt.restaurants.slice(0, 3).join(', ');
      const extraCount =
        pt.restaurants.length > 3 ? ` +${pt.restaurants.length - 3}` : '';

      const popup = document.createElement('div');
      popup.style.fontFamily = 'var(--font-sans)';
      popup.style.fontSize = '12px';
      popup.style.lineHeight = '1.45';
      popup.style.minWidth = '190px';

      const heading = document.createElement('div');
      heading.textContent = pt.address;
      heading.className = 'map-popup-title';
      heading.style.fontWeight = '600';
      heading.style.marginBottom = '4px';
      popup.append(heading);

      const deliverySummary = document.createElement('div');
      deliverySummary.className = 'map-popup-summary';
      const count = document.createElement('strong');
      count.textContent = String(pt.count);
      const gain = document.createElement('strong');
      gain.textContent = hideAmounts ? '•••• €' : `${pt.totalGain.toFixed(2)} €`;
      deliverySummary.append('Livraisons : ', count, ' · Gain : ', gain);
      popup.append(deliverySummary);

      const tip = tips.get(pt.address);
      if (tip) {
        const tipSummary = document.createElement('div');
        tipSummary.className = 'map-popup-summary';
        const tipCount = document.createElement('strong');
        tipCount.textContent = String(tip.count);
        const tipAmount = document.createElement('strong');
        tipAmount.textContent = formatCurrency(tip.amount, hideAmounts);
        tipSummary.append('Pourboires : ', tipCount, ' · Total : ', tipAmount);
        popup.append(tipSummary);
      }

      const restaurants = document.createElement('div');
      restaurants.textContent = `Restos : ${restosPreview}${extraCount}`;
      restaurants.className = 'map-popup-detail';
      restaurants.style.marginTop = '3px';
      popup.append(restaurants);

      const lastDate = document.createElement('div');
      lastDate.textContent = `Dernière : ${pt.lastDate}`;
      lastDate.className = 'map-popup-detail';
      lastDate.style.marginTop = '2px';
      popup.append(lastDate);

      if (note) {
        const precision = document.createElement('div');
        precision.textContent = note;
        precision.className = 'map-popup-detail';
        precision.style.marginTop = '2px';
        popup.append(precision);
      }

      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = 'Voir les courses';
      open.className = 'map-popup-action';
      open.addEventListener('click', () => openCourses(pt));
      popup.append(open);

      marker.bindPopup(popup);

      marker.on('click', () => setSelectedAddress(pt.address));
      marker.addTo(layer);
    }
  }, [rows, tips, selectedAddress, hideAmounts]);

  const focusPoint = (pt: DeliveryMapPoint) => {
    // On phones the list sits below the map: bring the map back into view.
    mapContainerRef.current?.scrollIntoView({ block: 'nearest' });
    setSelectedAddress(pt.address);
    const map = mapRef.current;
    if (map) {
      map.flyTo([pt.lat, pt.lng], 16, { duration: 0.6 });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-[var(--bento-gap)] xl:grid-cols-12">
      {/* Interactive OpenStreetMap */}
      <Card className="xl:col-span-8">
        <div
          ref={mapContainerRef}
          className="z-0 map-canvas h-[46dvh] min-h-[280px] w-full [&_.leaflet-tile-pane]:grayscale [&_.leaflet-tile-pane]:contrast-[1.05] [&_.leaflet-tile-pane]:saturate-0 sm:h-[540px] xl:h-[calc(100dvh-5.75rem)] xl:min-h-[496px]"
        />
      </Card>

      <div className="flex min-w-0 flex-col gap-[var(--bento-gap)] xl:col-span-4 xl:h-[max(calc(100dvh-5.75rem),496px)]">
      <HeroCard
        className="hero-card--short"
        label="Adresses livrées"
        value={points.length.toLocaleString('fr-FR')}
        pills={[
          `${totalDeliveriesMapped.toLocaleString('fr-FR')} livraisons`,
          ...(approximate > 0 ? [`${approximate} approximative${approximate > 1 ? 's' : ''}`] : []),
        ]}
      />
      {status === 'loading' && (
        <span role="status" className="text-xs text-[var(--muted)]">
          Placement des adresses…
        </span>
      )}
      {status === 'error' && (
        <div role="alert" className="flex items-center gap-2 text-xs text-[var(--status-error)]">
          Adresses non chargées
          <Button type="button" variant="outline" size="sm" onClick={() => setStatus('loading')}>
            Réessayer
          </Button>
        </div>
      )}
      {/* Delivery Addresses Directory */}
      <Card className="flex min-h-0 flex-col sm:max-xl:max-h-[60vh] xl:flex-1">
        <CardHeader className="pb-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <CardTitle>{showTips ? 'Avec pourboire' : 'Les plus livrées'}</CardTitle>
            <Tabs
              value={showTips ? 'tips' : 'deliveries'}
              onValueChange={(value) => {
                setShowTips(value === 'tips');
                setVisibleCount(PAGE_SIZE);
              }}
              className="w-full sm:w-auto"
            >
              <TabsList aria-label="Classer les adresses">
                <TabsTrigger value="deliveries">Livraisons</TabsTrigger>
                <TabsTrigger value="tips">Pourboires</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          {showTips && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-2xs text-[var(--muted)]">Classer par</p>
              <Tabs value={tipOrder} onValueChange={(value) => setTipOrder(value as TipOrder)}>
                <TabsList aria-label="Classer les pourboires par">
                  <TabsTrigger value="count">Nombre</TabsTrigger>
                  <TabsTrigger value="amount">Montant</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          )}
          {showTips && hasSharedTips && (
            <p className="text-2xs text-[var(--muted)]">
              En trajet groupé, on ne sait pas quelle adresse a donné : le pourboire est partagé.
            </p>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rue, code postal, restaurant…"
              aria-label="Rechercher une adresse"
              type="search"
              enterKeyHint="search"
              className="pl-8"
            />
          </div>
        </CardHeader>

        <CardContent className="flex-1 overflow-y-auto border-t border-[var(--line)] p-0 sm:p-0">
          {!showTips && unknown.length > 0 && !query.trim() && (
            <details className="border-b border-[var(--line)]">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between px-4 text-xs font-medium text-[var(--status-warning)]">
                Adresses à vérifier
                <span className="tabular-nums">{unknown.length}</span>
              </summary>
              <div className="px-4 pb-3">
                <p className="text-2xs text-[var(--muted)]">
                  Rue introuvable ou ambiguë. Corrigez l’adresse dans Courses pour la placer.
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-[var(--ink)]">
                  {unknown.map(({ address, count }) => (
                    <li key={address} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{address}</span>
                      <span className="shrink-0 text-[var(--muted)] tabular-nums">{count}×</span>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}
          <div className="divide-y divide-[var(--line)]">
            {rows.slice(0, visibleCount).map(({ address, point, count, amount, detail }, index) => {
              const active = selectedAddress === address;
              return (
                <div key={address}>
                <button
                  onClick={() => point && focusPoint(point)}
                  disabled={!point}
                  data-active={active ? 'true' : undefined}
                  className="map-address-row w-full cursor-pointer px-4 py-3 text-left disabled:cursor-default sm:py-2.5"
                >
                  <span className="flex items-center gap-3">
                    {showTips && (
                      <Rank value={index + 1} />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="row-title row-title--wrap">{splitAddress(address).street}</span>
                      <span className="row-meta">
                        {[splitAddress(address).town, detail].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="row-value">
                        {byAmount ? formatCurrency(amount, hideAmounts) : `${count} ${noun}${count > 1 ? 's' : ''}`}
                      </span>
                      <span className="row-meta">
                        {byAmount ? `${count} ${noun}${count > 1 ? 's' : ''}` : formatCurrency(amount, hideAmounts)}
                      </span>
                    </span>
                  </span>
                </button>
                  {active && point && (
                    <button
                      type="button"
                      onClick={() => openCourses(point)}
                      className="group flex min-h-11 w-full cursor-pointer items-center gap-1.5 bg-[var(--surface-muted)] px-4 pb-2 text-left text-[13px] font-medium text-[var(--ink)]"
                    >
                      {point.count > 1 ? `Voir ses ${point.count} courses` : 'Voir sa course'}
                      <ChevronRight size={15} aria-hidden="true" className="link-row-arrow" />
                    </button>
                  )}
                </div>
              );
            })}
            {rows.length > visibleCount && (
              <div className="p-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                >
                  Afficher plus d’adresses
                </Button>
              </div>
            )}
            {status === 'ready' && rows.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">
                {showTips && !query.trim()
                  ? 'Aucun pourboire pour l’instant.'
                  : 'Aucune adresse ne correspond à cette recherche.'}
              </p>
            )}
          </div>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
