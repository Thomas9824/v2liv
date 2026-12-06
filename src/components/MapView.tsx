import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search } from 'lucide-react';
import type { DeliveryMapPoint, GeocodeCache, Livraison } from '../types/database';
import { buildDeliveryMapPoints, formatCurrency } from '../lib/analytics';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { PixelGlyph } from './ui/pixel-glyph';

interface MapViewProps {
  livraisons: Livraison[];
  geocodeCache: GeocodeCache[];
  hideAmounts: boolean;
}

export function MapView({
  livraisons,
  geocodeCache,
  hideAmounts,
}: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [query, setQuery] = useState('');
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);

  const points = useMemo(
    () => buildDeliveryMapPoints(livraisons, geocodeCache),
    [livraisons, geocodeCache]
  );

  const localPoints = useMemo(
    () => points.filter((p) => p.isAngersArea),
    [points]
  );

  const filteredPoints = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return points;
    return points.filter(
      (p) =>
        p.address.toLowerCase().includes(q) ||
        p.restaurants.some((r) => r.toLowerCase().includes(q))
    );
  }, [points, query]);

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
      attribution: '&copy; OpenStreetMap contributors',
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
        color: isSelected ? '#09090b' : '#ffffff',
        weight: isSelected ? 2.5 : 1.2,
        fillColor: '#18181b',
        fillOpacity: isSelected ? 0.95 : 0.75,
      });

      const restosPreview = pt.restaurants.slice(0, 3).join(', ');
      const extraCount =
        pt.restaurants.length > 3 ? ` +${pt.restaurants.length - 3}` : '';

      marker.bindPopup(
        `<div style="font-family: Geist, Inter, sans-serif; font-size: 12px; line-height: 1.45; min-width: 190px;">
          <div style="font-weight: 600; color: #09090b; margin-bottom: 4px;">${pt.address}</div>
          <div style="color: #52525b;">Livraisons : <strong>${pt.count}</strong> · Gain : <strong>${hideAmounts ? '•••• €' : pt.totalGain.toFixed(2) + ' €'}</strong></div>
          <div style="color: #71717a; font-size: 11px; margin-top: 3px;">Restos : ${restosPreview}${extraCount}</div>
          <div style="color: #a1a1aa; font-size: 10px; margin-top: 2px;">Dernière : ${pt.lastDate}</div>
        </div>`
      );

      marker.on('click', () => setSelectedAddress(pt.address));
      marker.addTo(layer);
    }
  }, [points, filteredPoints, query, selectedAddress, hideAmounts]);

  const focusPoint = (pt: DeliveryMapPoint) => {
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
            <div className="dither-dark flex h-8 w-8 items-center justify-center rounded-[7px] text-zinc-50 shadow-[0_1px_2px_rgba(17,17,17,0.2)]">
              <PixelGlyph name="map" size={15} />
            </div>
            <div>
              <CardTitle>Carte des points de livraison</CardTitle>
              <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                {points.length.toLocaleString('fr-FR')} adresses livrées (
                {totalDeliveriesMapped.toLocaleString('fr-FR')} livraisons) · hors
                restaurants
              </p>
            </div>
          </div>
          <Badge variant="subtle" className="tabular-nums">
            {localPoints.length} sur Angers
          </Badge>
        </CardHeader>

        <CardContent className="p-0">
          <div
            ref={mapContainerRef}
            className="z-0 h-[360px] w-full border-t border-zinc-950/[0.05] sm:h-[540px] [&_.leaflet-tile-pane]:grayscale [&_.leaflet-tile-pane]:contrast-[1.05] [&_.leaflet-tile-pane]:saturate-0"
          />
        </CardContent>
      </Card>

      {/* Delivery Addresses Directory */}
      <Card className="flex max-h-[48vh] flex-col xl:col-span-4 xl:max-h-[620px]">
        <CardHeader className="pb-3 space-y-3">
          <div>
            <CardTitle>Adresses livrées ({filteredPoints.length})</CardTitle>
            <p className="mt-1 text-xs text-zinc-500">
              Clique pour centrer la carte sur le point
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rue, code postal, restaurant..."
              className="pl-8"
            />
          </div>
        </CardHeader>

        <CardContent className="flex-1 overflow-y-auto p-0 border-t border-zinc-950/[0.05]">
          <div className="divide-y divide-zinc-950/[0.05]">
            {filteredPoints.slice(0, 120).map((pt) => {
              const active = selectedAddress === pt.address;
              return (
                <button
                  key={pt.address}
                  onClick={() => focusPoint(pt)}
                  className={`w-full px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    active ? 'bg-zinc-950/[0.05]' : 'hover:bg-zinc-950/[0.025]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-zinc-900 line-clamp-1">
                      {pt.address}
                    </p>
                    <Badge variant={pt.count > 1 ? 'default' : 'secondary'}>
                      {pt.count}×
                    </Badge>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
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
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
