import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search } from 'lucide-react';
import type { DeliveryMapPoint, Livraison } from '../types/database';
import { buildDeliveryMapPoints, formatCurrency } from '../lib/analytics';
import { loadGeocoder, type AddressPrecision, type Geocoder } from '../lib/geocoder';
// Served under a name that changes with its content: browsers keep it for good.
import addressBaseUrl from '../assets/adresses-angers.txt?url';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';

interface MapViewProps {
  initialQuery: string;
  livraisons: Livraison[];
  hideAmounts: boolean;
}

const PAGE_SIZE = 20;

const PRECISION_NOTES: Record<AddressPrecision, string | null> = {
  numero: null,
  estime: 'Position estimée entre deux numéros',
  rue: 'Placé au milieu de la rue',
};

export function MapView({
  initialQuery,
  livraisons,
  hideAmounts,
}: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [query, setQuery] = useState(initialQuery);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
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

  const filteredPoints = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return points;
    return points.filter(
      (p) =>
        p.address.toLowerCase().includes(q) ||
        p.spellings.some((spelling) => spelling.toLowerCase().includes(q)) ||
        p.restaurants.some((r) => r.toLowerCase().includes(q))
    );
  }, [points, query]);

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

    const listToRender = query.trim() ? filteredPoints : points;
    for (const pt of listToRender) {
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

      marker.bindPopup(popup);

      marker.on('click', () => setSelectedAddress(pt.address));
      marker.addTo(layer);
    }
  }, [points, filteredPoints, query, selectedAddress, hideAmounts]);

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
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Interactive OpenStreetMap */}
      <Card className="xl:col-span-8 overflow-hidden">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2.5">
            <div>
              <CardTitle>Livraisons</CardTitle>
              <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                {points.length.toLocaleString('fr-FR')} adresses ·{' '}
                {totalDeliveriesMapped.toLocaleString('fr-FR')} livraisons
              </p>
            </div>
          </div>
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
          {approximate > 0 && (
            <span className="flex items-center gap-1.5 text-xs text-[var(--muted)] tabular-nums">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full border-[1.5px] border-dashed border-[var(--accent-text)]"
              />
              {approximate} approximative{approximate > 1 ? 's' : ''}
            </span>
          )}
        </CardHeader>

        <CardContent className="p-0 sm:p-0">
          <div
            ref={mapContainerRef}
            className="z-0 h-[46dvh] min-h-[280px] w-full border-t border-[var(--line)] [&_.leaflet-tile-pane]:grayscale [&_.leaflet-tile-pane]:contrast-[1.05] [&_.leaflet-tile-pane]:saturate-0 sm:h-[540px]"
          />
        </CardContent>
      </Card>

      {/* Delivery Addresses Directory */}
      <Card className="flex flex-col sm:max-h-[60vh] xl:col-span-4 xl:max-h-[620px]">
        <CardHeader className="pb-3 space-y-3">
          <div>
            <CardTitle>Adresses ({filteredPoints.length})</CardTitle>
          </div>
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
          {unknown.length > 0 && !query.trim() && (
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
            {filteredPoints.slice(0, visibleCount).map((pt) => {
              const active = selectedAddress === pt.address;
              return (
                <button
                  key={pt.address}
                  onClick={() => focusPoint(pt)}
                  data-active={active ? 'true' : undefined}
                  className="map-address-row w-full cursor-pointer px-4 py-3 text-left sm:py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-zinc-900 line-clamp-1">
                      {pt.address}
                    </p>
                    <Badge variant={pt.count > 1 ? 'default' : 'secondary'}>
                      {pt.count}×
                    </Badge>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-2xs text-zinc-500 tabular-nums">
                    <span className="truncate max-w-[180px]">
                      {pt.restaurants.slice(0, 2).join(', ')}
                    </span>
                    <span className="font-medium text-zinc-800">
                      {formatCurrency(pt.totalGain, hideAmounts)}
                    </span>
                  </div>
                </button>
              );
            })}
            {filteredPoints.length > visibleCount && (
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
            {status === 'ready' && filteredPoints.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">
                Aucune adresse ne correspond à cette recherche.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
