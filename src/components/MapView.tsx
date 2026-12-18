import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ChevronRight, Search, X } from 'lucide-react';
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
import { Pill } from './ui/tile';
import { Button } from './ui/button';
import { MapSheet, type SheetCover, type SheetSnap } from './MapSheet';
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
  const [snap, setSnap] = useState<SheetSnap>('peek');
  const cover = useRef<SheetCover>({ bottom: 0, left: 0 });
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [topInset, setTopInset] = useState(0);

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
      zoomControl: false,
      attributionControl: false,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);

    // The page sends no referrer, but OpenStreetMap refuses tiles without one (403 "Access blocked"):
    // the tiles alone send the site's origin, never the page path.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin',
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layerGroup;

    // A tap on the map, away from the points, closes the address and lowers the panel.
    map.on('click', () => {
      setSelectedAddress(null);
      setSnap('peek');
    });

    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(container);

    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // The map runs under the top bar: its buttons and the panel start below it.
  useLayoutEffect(() => {
    const measure = () => {
      const page = pageRef.current;
      if (!page) return;
      const top = page.getBoundingClientRect().top;
      const bars = [...document.querySelectorAll('.app-topbar, [data-group-tabs]')];
      const bottom = Math.max(top, ...bars.map((bar) => bar.getBoundingClientRect().bottom));
      setTopInset(Math.round(bottom - top));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  /** Brings a point to the middle of what the panel leaves of the map. */
  const centerOn = useCallback((pt: DeliveryMapPoint) => {
    const map = mapRef.current;
    if (!map) return;
    const zoom = Math.max(map.getZoom(), 16);
    const { bottom, left } = cover.current;
    const shift = L.point(-left / 2, (bottom - topInset) / 2);
    const target = map.unproject(map.project([pt.lat, pt.lng], zoom).add(shift), zoom);
    map.flyTo(target, zoom, { duration: 0.6 });
  }, [topInset]);

  const select = useCallback((pt: DeliveryMapPoint) => {
    setSelectedAddress(pt.address);
    setSnap('peek');
    // The panel takes its new height first.
    requestAnimationFrame(() => requestAnimationFrame(() => centerOn(pt)));
  }, [centerOn]);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    for (const { point: pt } of rows) {
      if (!pt) continue;
      const isSelected = selectedAddress === pt.address;
      const radius = Math.min(11, 4 + pt.count * 1.1);
      const approximate = pt.precision !== 'numero';

      const marker = L.circleMarker([pt.lat, pt.lng], {
        radius: isSelected ? radius + 4 : radius,
        color: isSelected ? 'var(--ink)' : approximate ? 'var(--accent-text)' : 'var(--surface-raised)',
        weight: isSelected ? 2.5 : approximate ? 2 : 1.2,
        dashArray: approximate && !isSelected ? '3 3' : undefined,
        fillColor: 'var(--accent-text)',
        fillOpacity: isSelected ? 0.98 : approximate ? 0.2 : 0.72,
        bubblingMouseEvents: false,
      });
      marker.on('click', () => select(pt));
      marker.addTo(layer);
      if (isSelected) marker.bringToFront();
    }
  }, [rows, selectedAddress, select]);

  const selected = selectedAddress
    ? points.find((point) => point.address === selectedAddress)
    : undefined;

  const summary = (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Adresses livrées</p>
          <p className="answer-value answer-value--small">{points.length.toLocaleString('fr-FR')}</p>
        </div>
        <p className="week-pills justify-end">
          <Pill>{`${totalDeliveriesMapped.toLocaleString('fr-FR')} livraisons`}</Pill>
          {approximate > 0 && (
            <Pill>{`${approximate} approximative${approximate > 1 ? 's' : ''}`}</Pill>
          )}
        </p>
      </div>
      {status === 'loading' && (
        <p role="status" className="text-xs text-[var(--muted)]">
          Placement des adresses…
        </p>
      )}
      {status === 'error' && (
        <div role="alert" className="flex items-center gap-2 text-xs text-[var(--status-error)]">
          Adresses non chargées
          <Button type="button" variant="outline" size="sm" onClick={() => setStatus('loading')}>
            Réessayer
          </Button>
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          onFocus={() => setSnap('full')}
          placeholder="Rue, code postal, restaurant…"
          aria-label="Rechercher une adresse"
          type="search"
          enterKeyHint="search"
          className="pl-8"
        />
      </div>
    </div>
  );

  const place = selected && (() => {
    const { street, town } = splitAddress(selected.address);
    const tip = tips.get(selected.address);
    const note = PRECISION_NOTES[selected.precision];
    const restaurants = selected.restaurants.slice(0, 3).join(', ');
    const more = selected.restaurants.length > 3 ? ` +${selected.restaurants.length - 3}` : '';
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            {town && <p className="eyebrow">{town}</p>}
            <h2 className="card-title break-words">{street}</h2>
          </div>
          <button
            type="button"
            className="round-button"
            onClick={() => setSelectedAddress(null)}
            aria-label="Fermer l’adresse"
          >
            <X size={17} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <p className="week-pills">
          <Pill>{`${selected.count} livraison${selected.count > 1 ? 's' : ''}`}</Pill>
          <Pill>{formatCurrency(selected.totalGain, hideAmounts)}</Pill>
          {tip && (
            <Pill>
              {`${tip.count} pourboire${tip.count > 1 ? 's' : ''} · ${formatCurrency(tip.amount, hideAmounts)}`}
            </Pill>
          )}
        </p>
        <div>
          {restaurants && <p className="row-meta">{`${restaurants}${more}`}</p>}
          <p className="row-meta">{`Dernière livraison le ${selected.lastDate}`}</p>
          {note && <p className="row-meta">{note}</p>}
        </div>
        <Button type="button" className="w-full" onClick={() => openCourses(selected)}>
          {selected.count > 1 ? `Voir ses ${selected.count} courses` : 'Voir sa course'}
          <ChevronRight size={15} aria-hidden="true" />
        </Button>
      </div>
    );
  })();

  return (
    <div
      ref={pageRef}
      className="map-page"
      style={{ '--map-top': `${topInset}px` } as CSSProperties}
    >
      <div
        ref={mapContainerRef}
        className="map-canvas absolute inset-0 z-0 [&_.leaflet-tile-pane]:grayscale [&_.leaflet-tile-pane]:contrast-[1.05] [&_.leaflet-tile-pane]:saturate-0"
      />

      <MapSheet
        label="Adresses livrées"
        header={place ?? summary}
        snap={snap}
        onSnapChange={setSnap}
        onCoverChange={(next) => {
          cover.current = next;
        }}
      >
        <div className="space-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="card-title">{showTips ? 'Avec pourboire' : 'Les plus livrées'}</h2>
            <Tabs
              value={showTips ? 'tips' : 'deliveries'}
              onValueChange={(value) => {
                setShowTips(value === 'tips');
                setVisibleCount(PAGE_SIZE);
              }}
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
        </div>

        {!showTips && unknown.length > 0 && !query.trim() && (
          <details className="border-t border-[var(--line)]">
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

        <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
          {rows.slice(0, visibleCount).map(({ address, point, count, amount, detail }, index) => {
            const { street, town } = splitAddress(address);
            return (
              <button
                key={address}
                type="button"
                onClick={() => point && select(point)}
                disabled={!point}
                data-active={selectedAddress === address ? 'true' : undefined}
                className="map-address-row w-full cursor-pointer px-4 py-3 text-left disabled:cursor-default sm:py-2.5"
              >
                <span className="flex items-center gap-3">
                  {showTips && <Rank value={index + 1} />}
                  <span className="min-w-0 flex-1">
                    <span className="row-title row-title--wrap">{street}</span>
                    <span className="row-meta">{[town, detail].filter(Boolean).join(' · ')}</span>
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
      </MapSheet>
    </div>
  );
}
