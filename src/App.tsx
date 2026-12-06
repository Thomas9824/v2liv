import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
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
  insertPlanning,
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
import { ScreenshotImportDialog } from './components/ScreenshotImportDialog';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { PixelGlyph } from './components/ui/pixel-glyph';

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
  const [importOpen, setImportOpen] = useState(false);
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

  const handleAddPlanning = useCallback(
    async (entry: Omit<PlanningEntry, 'id'>) => {
      const created = await insertPlanning(entry);
      setPlanning((current) => [created, ...current]);
    },
    []
  );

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
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-zinc-950/[0.07] bg-white/85 px-3 backdrop-blur-xl sm:px-8">
          <div className="flex min-w-0 items-center gap-2 text-[11px] tracking-tight">
            <span className="dither-dark flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-white sm:hidden">
              <PixelGlyph name="mark" size={14} />
            </span>
            <span className="hidden text-zinc-400 sm:inline">V2Liv</span>
            <ChevronRight className="hidden h-3 w-3 text-zinc-300 sm:inline" />
            <span className="truncate font-medium text-zinc-950">
              {TAB_TITLES[activeTab]}
            </span>
          </div>

          <div className="ml-2 flex shrink-0 items-center gap-1 sm:gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setSearchOpen(true)}
              title="Rechercher"
              aria-label="Rechercher"
              className="h-10 w-10 md:hidden"
            >
              <PixelGlyph name="search" size={15} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={loadData}
              disabled={loading}
              title="Actualiser"
              aria-label="Actualiser les données"
              className="h-10 w-10 md:h-8 md:w-8"
            >
              <PixelGlyph
                name="refresh"
                size={15}
                className={loading ? 'animate-spin' : ''}
              />
            </Button>

            <Button
              variant="outline"
              onClick={() => setImportOpen(true)}
              title="Importer les courses depuis des captures d’écran"
              aria-label="Importer les courses depuis des images"
              className="h-10 w-10 px-0 sm:h-8 sm:w-auto sm:px-3"
            >
              <PixelGlyph name="import" size={15} />
              <span className="hidden sm:inline">Importer images</span>
            </Button>
            <Button
              onClick={() => exportLivraisonsCSV(livraisons)}
              disabled={livraisons.length === 0}
              title="Exporter les livraisons en CSV"
              aria-label="Exporter les livraisons en CSV"
              className="h-10 w-10 px-0 sm:h-8 sm:w-auto sm:px-3"
            >
              <PixelGlyph name="export" size={15} />
              <span className="hidden sm:inline">Exporter CSV</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 overflow-x-hidden px-3 pb-28 pt-4 sm:px-8 sm:py-7 md:pb-7">
          <div className="mb-4 sm:mb-7">
            <h1 className="text-xl font-semibold tracking-[-0.04em] text-zinc-950 sm:text-[22px]">
              {TAB_TITLES[activeTab]}
            </h1>
            <p className="mt-1.5 text-xs tracking-tight text-zinc-500 sm:text-[13px]">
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
            <div className="grid grid-cols-1 gap-4 animate-pulse xl:grid-cols-12 xl:gap-5">
              <div className="xl:col-span-8 space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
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
                  onAddPlanning={handleAddPlanning}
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
                      <PixelGlyph name="settings" size={16} className="text-zinc-700" />
                      <CardTitle>Paramètres</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-col items-start justify-between gap-3 border-t border-zinc-950/[0.05] pt-4 text-xs sm:flex-row sm:items-center">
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

                    <div className="flex flex-col items-start justify-between gap-3 border-t border-zinc-950/[0.05] pt-4 text-xs sm:flex-row sm:items-center">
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
      <ScreenshotImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        livraisons={livraisons}
        onSaved={loadData}
      />
    </div>
  );
}

export default App;
