import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  GeocodeCache,
  Livraison,
  NavTab,
  PeriodGranularity,
  PlanningEntry,
} from './types/database';
import {
  fetchAllGeocodeCache,
  fetchAllLivraisons,
  fetchAllPlanning,
} from './lib/supabase';
import {
  buildJoinedRuns,
  exportLivraisonsCSV,
} from './lib/analytics';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { AnalyticsView } from './components/AnalyticsView';
import { PlanningView } from './components/PlanningView';
import { RestaurantsView } from './components/RestaurantsView';
import { MapView } from './components/MapView';
import { CommandPalette } from './components/CommandPalette';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Vue générale',
  analytics: 'Analytics',
  planning: 'Planning',
  restaurants: 'Restaurants',
  map: 'Carte',
  settings: 'Paramètres',
};

const TAB_DESCRIPTIONS: Record<NavTab, string> = {
  dashboard: 'Revenus, shifts et rentabilité',
  analytics: 'Records, types de trajets et performance dans le temps.',
  planning: 'Shifts réalisés et à venir',
  restaurants: 'Volume, courses et densité par établissement.',
  map: 'Points de livraison géocodés, hors restaurants.',
  settings: 'Confidentialité et constantes de calcul.',
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);

  const [livraisons, setLivraisons] = useState<Livraison[]>([]);
  const [planning, setPlanning] = useState<PlanningEntry[]>([]);
  const [geocodeCache, setGeocodeCache] = useState<GeocodeCache[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [livData, planData, geoData] = await Promise.all([
        fetchAllLivraisons(),
        fetchAllPlanning(),
        fetchAllGeocodeCache(),
      ]);
      setLivraisons(livData);
      setPlanning(planData);
      setGeocodeCache(geoData);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Impossible de charger les données Supabase.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runs = useMemo(
    () => buildJoinedRuns(livraisons, planning, geocodeCache),
    [livraisons, planning, geocodeCache]
  );

  const ordersCount = useMemo(
    () => runs.reduce((acc, r) => acc + r.orderCount, 0),
    [runs]
  );

  return (
    <div className="app-shell relative flex min-h-screen text-zinc-950">
      <div className="app-grain" aria-hidden />
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onOpenSearch={() => setSearchOpen(true)}
        runsCount={runs.length}
        ordersCount={ordersCount}
        planningCount={planning.length}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-zinc-950/[0.06] bg-white/55 backdrop-blur-xl px-8">
          <div className="flex items-center gap-2 text-[11px] tracking-tight">
            <span className="text-zinc-400">V2Liv</span>
            <ChevronRight className="h-3 w-3 text-zinc-300" />
            <span className="font-medium text-zinc-950">
              {TAB_TITLES[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={loadData}
              disabled={loading}
              title="Actualiser"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
            </Button>

            <Button
              onClick={() => exportLivraisonsCSV(livraisons)}
              disabled={livraisons.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exporter CSV</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 px-8 py-7 max-w-[1440px] w-full mx-auto">
          <div className="mb-7">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-zinc-950">
              {TAB_TITLES[activeTab]}
            </h1>
            <p className="mt-1.5 text-[13px] text-zinc-500 tracking-tight">
              {TAB_DESCRIPTIONS[activeTab]}
            </p>
          </div>

          {error ? (
            <Card>
              <CardContent className="p-6 text-sm text-zinc-800">
                <p className="font-semibold tracking-tight">Erreur de connexion Supabase</p>
                <p className="mt-1 text-xs text-zinc-500">{error}</p>
              </CardContent>
            </Card>
          ) : loading && livraisons.length === 0 ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 animate-pulse">
              <div className="xl:col-span-8 space-y-5">
                <div className="grid grid-cols-3 gap-4">
                  <div className="h-32 rounded-2xl bg-white/80 border border-zinc-950/[0.06]" />
                  <div className="h-32 rounded-2xl bg-white/80 border border-zinc-950/[0.06]" />
                  <div className="h-32 rounded-2xl bg-white/80 border border-zinc-950/[0.06]" />
                </div>
                <div className="h-80 rounded-2xl bg-white/80 border border-zinc-950/[0.06]" />
              </div>
              <div className="xl:col-span-4 space-y-5">
                <div className="h-96 rounded-2xl bg-white/80 border border-zinc-950/[0.06]" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  runs={runs}
                  planning={planning}
                  granularity={granularity}
                  onGranularityChange={setGranularity}
                  hideAmounts={hideAmounts}
                  onToggleHide={() => setHideAmounts((h) => !h)}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView
                  runs={runs}
                  planning={planning}
                  hideAmounts={hideAmounts}
                />
              )}

              {activeTab === 'planning' && (
                <PlanningView
                  planning={planning}
                  runs={runs}
                  hideAmounts={hideAmounts}
                />
              )}

              {activeTab === 'restaurants' && (
                <RestaurantsView
                  livraisons={livraisons}
                  hideAmounts={hideAmounts}
                />
              )}

              {activeTab === 'map' && (
                <MapView
                  livraisons={livraisons}
                  geocodeCache={geocodeCache}
                  hideAmounts={hideAmounts}
                />
              )}

              {activeTab === 'settings' && (
                <Card className="max-w-xl">
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="h-4 w-4 text-zinc-700" />
                      <CardTitle>Paramètres</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between border-t border-zinc-950/[0.05] pt-4 text-xs">
                      <div>
                        <p className="font-medium text-zinc-900">
                          Mode confidentialité
                        </p>
                        <p className="text-zinc-500">
                          Masquer les montants en euros sur l&apos;interface
                        </p>
                      </div>
                      <Button
                        variant={hideAmounts ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setHideAmounts((h) => !h)}
                      >
                        {hideAmounts ? 'Activé' : 'Désactivé'}
                      </Button>
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-950/[0.05] pt-4 text-xs">
                      <div>
                        <p className="font-medium text-zinc-900">
                          Taux horaire fixe appliqué
                        </p>
                        <p className="text-zinc-500">
                          Rémunération horaire de base ajoutée aux courses
                        </p>
                      </div>
                      <span className="font-semibold text-zinc-950 tabular-nums">
                        7,50 €/h
                      </span>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </main>
      </div>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectTab={setActiveTab}
        runs={runs}
      />
    </div>
  );
}

export default App;
