import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Search,
  Sun,
  Upload,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import type {
  GeocodeCache,
  Livraison,
  NavTab,
  PeriodGranularity,
  PlanningEntry,
} from './types/database';
import {
  deleteLivraison,
  fetchAllGeocodeCache,
  fetchAllLivraisons,
  fetchAllPlanning,
  deletePlanning,
  insertPlanning,
  supabase,
  updateLivraison,
  updatePlanning,
} from './lib/supabase';
import {
  buildJoinedRuns,
  exportLivraisonsCSV,
} from './lib/analytics';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { AnalyticsView } from './components/AnalyticsView';
import { PlanningView } from './components/PlanningView';
import { CoursesView } from './components/CoursesView';
import { RestaurantsView } from './components/RestaurantsView';
import { MapView } from './components/MapView';
import { CommandPalette } from './components/CommandPalette';
import { ScreenshotImportDialog } from './components/ScreenshotImportDialog';
import { AuthScreen } from './components/AuthScreen';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { GeometricMark, type GeometricMarkIcon } from './components/ui/geometric-mark';

type ThemePreference = 'light' | 'dark';

const THEME_STORAGE_KEY = 'v2liv-theme';

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Vue générale',
  analytics: 'Analytics',
  planning: 'Planning',
  courses: 'Courses',
  restaurants: 'Restaurants',
  map: 'Carte',
  settings: 'Paramètres',
};

const TAB_DESCRIPTIONS: Record<NavTab, string> = {
  dashboard: 'Revenus, shifts et rentabilité',
  analytics: 'Records, types de trajets et performance dans le temps.',
  planning: 'Shifts réalisés et à venir',
  courses: 'Toutes les courses enregistrées et leurs détails.',
  restaurants: 'Volume, courses et densité par établissement.',
  map: 'Points de livraison géocodés, hors restaurants.',
  settings: 'Confidentialité et constantes de calcul.',
};

const TAB_ICONS: Record<NavTab, GeometricMarkIcon> = {
  dashboard: 'dashboard',
  analytics: 'analytics',
  planning: 'planning',
  courses: 'courses',
  restaurants: 'restaurants',
  map: 'map',
  settings: 'settings',
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch (error) {
      console.error('Impossible de lire la préférence de thème.', error);
      return 'light';
    }
  });
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [livraisons, setLivraisons] = useState<Livraison[]>([]);
  const [planning, setPlanning] = useState<PlanningEntry[]>([]);
  const [geocodeCache, setGeocodeCache] = useState<GeocodeCache[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dataRequestId = useRef(0);
  const mobileActionsRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.error('Impossible d’enregistrer la préférence de thème.', error);
    }
  }, [theme]);

  useEffect(() => {
    if (!mobileActionsOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !mobileActionsRef.current?.contains(event.target)
      ) {
        setMobileActionsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileActionsOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileActionsOpen]);

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthError(null);
    });

    void supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setAuthError(sessionError.message);
        setSession(data.session);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setAuthError(
          caught instanceof Error
            ? caught.message
            : 'Impossible de vérifier la session.'
        );
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadData = useCallback(async () => {
    const requestId = ++dataRequestId.current;
    setLoading(true);
    setError(null);
    try {
      const [livData, planData, geoData] = await Promise.all([
        fetchAllLivraisons(),
        fetchAllPlanning(),
        fetchAllGeocodeCache(),
      ]);
      if (requestId !== dataRequestId.current) return;
      setLivraisons(livData);
      setPlanning(planData);
      setGeocodeCache(geoData);
    } catch (err) {
      if (requestId !== dataRequestId.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Impossible de charger les données Supabase.';
      setError(msg);
    } finally {
      if (requestId === dataRequestId.current) setLoading(false);
    }
  }, []);

  const authenticatedUserId = session?.user.id;
  const hasOwnerAccess =
    session?.user.app_metadata?.v2liv_role === 'owner';

  useEffect(() => {
    if (authLoading) return;
    if (!authenticatedUserId || !hasOwnerAccess) {
      dataRequestId.current += 1;
      setLivraisons([]);
      setPlanning([]);
      setGeocodeCache([]);
      setError(null);
      setImportOpen(false);
      setSearchOpen(false);
      setActiveTab('dashboard');
      setLoading(false);
      return;
    }
    void loadData();
  }, [authLoading, authenticatedUserId, hasOwnerAccess, loadData]);

  const handleSignOut = async () => {
    setError(null);
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        setError(`Déconnexion impossible : ${signOutError.message}`);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? `Déconnexion impossible : ${caught.message}`
          : 'Déconnexion impossible.'
      );
    }
  };

  const handleAddPlanning = useCallback(
    async (entry: Omit<PlanningEntry, 'id'>) => {
      const created = await insertPlanning(entry);
      setPlanning((current) => [created, ...current]);
    },
    []
  );

  const handleUpdatePlanning = useCallback(
    async (id: number, changes: Partial<Omit<PlanningEntry, 'id'>>) => {
      const updated = await updatePlanning(id, changes);
      setPlanning((current) =>
        current.map((entry) => (entry.id === id ? updated : entry))
      );
    },
    []
  );

  const handleDeletePlanning = useCallback(async (id: number) => {
    await deletePlanning(id);
    setPlanning((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const handleUpdateCourse = useCallback(
    async (id: number, changes: Partial<Omit<Livraison, 'id'>>) => {
      const updated = await updateLivraison(id, changes);
      setLivraisons((current) =>
        current.map((entry) => (entry.id === id ? updated : entry))
      );
    },
    []
  );

  const handleDeleteCourse = useCallback(async (id: number) => {
    await deleteLivraison(id);
    setLivraisons((current) => current.filter((entry) => entry.id !== id));
  }, []);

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

  if (authLoading) {
    return (
      <main className="app-shell relative flex min-h-[100svh] items-center justify-center px-4">
        <div className="app-grain" aria-hidden="true" />
        <Card className="relative z-10 w-full max-w-sm">
          <CardContent className="flex items-center gap-3 p-5 text-sm text-zinc-600">
            <span className="brand-wordmark">V2LIV</span>
            Vérification de la session…
          </CardContent>
        </Card>
      </main>
    );
  }

  if (!session) return <AuthScreen initialError={authError} />;

  if (!hasOwnerAccess) {
    return (
      <main className="app-shell relative flex min-h-[100svh] items-center justify-center overflow-hidden px-4 py-8">
        <div className="app-grain" aria-hidden="true" />
        <Card className="relative z-10 w-full max-w-sm">
          <CardHeader className="items-center text-center">
            <div className="accent-panel flex h-10 w-10 items-center justify-center font-mono text-xs font-bold">
              06
            </div>
            <CardTitle className="mt-3">Accès non autorisé</CardTitle>
            <p className="mt-1 text-xs text-zinc-500">
              Ce compte n’a pas le rôle propriétaire V2Liv.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {error && (
              <p role="alert" className="text-xs text-red-700">{error}</p>
            )}
            <Button
              variant="outline"
              onClick={handleSignOut}
              className="w-full"
            >
              Se déconnecter
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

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
        <header className="app-topbar sticky top-0 z-20 flex h-14 items-center justify-between border-b px-3 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="brand-wordmark shrink-0 sm:hidden">V2LIV</span>
            <span className="hidden eyebrow sm:inline">
              Espace de travail
            </span>
          </div>

          <div className="ml-2 flex shrink-0 items-center gap-1 sm:gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setSearchOpen(true)}
              title="Rechercher"
              aria-label="Rechercher"
              className="h-11 w-11 rounded-lg md:hidden"
            >
              <Search size={15} strokeWidth={1.7} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={loadData}
              disabled={loading}
              title="Actualiser"
              aria-label="Actualiser les données"
              className="hidden h-8 w-8 md:inline-flex"
            >
              <RefreshCw size={15} strokeWidth={1.7} className={loading ? 'animate-spin' : ''} />
            </Button>

            <Button
              variant="outline"
              onClick={() => setImportOpen(true)}
              title="Importer les courses depuis des captures d’écran"
              aria-label="Importer les courses depuis des images"
              className="h-11 w-11 rounded-lg px-0 sm:h-8 sm:w-auto sm:rounded-full sm:px-3"
            >
              <Upload size={15} strokeWidth={1.7} />
              <span className="hidden sm:inline">Importer images</span>
            </Button>
            <Button
              onClick={() => exportLivraisonsCSV(livraisons)}
              disabled={livraisons.length === 0}
              title="Exporter les livraisons en CSV"
              aria-label="Exporter les livraisons en CSV"
              className="hidden h-8 px-3 md:inline-flex"
            >
              <Download size={15} strokeWidth={1.7} />
              <span>Exporter CSV</span>
            </Button>
            <details
              ref={mobileActionsRef}
              open={mobileActionsOpen}
              onToggle={(event) => setMobileActionsOpen(event.currentTarget.open)}
              className="mobile-actions relative md:hidden"
            >
              <summary
                className="nav-item flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)]"
                aria-label="Autres actions"
                title="Autres actions"
                aria-expanded={mobileActionsOpen}
                aria-controls="mobile-actions-menu"
              >
                <MoreHorizontal size={17} strokeWidth={1.7} aria-hidden="true" />
              </summary>
              <div
                id="mobile-actions-menu"
                className="menu-surface mobile-actions-panel absolute right-0 top-full z-30 mt-2 w-48 p-1.5"
              >
                <button
                  type="button"
                  disabled={loading}
                  onClick={(event) => {
                    void loadData();
                    setMobileActionsOpen(false);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-xs text-[var(--ink)] transition-colors hover:bg-[var(--accent-hot-soft)] disabled:opacity-50"
                >
                  <RefreshCw size={15} strokeWidth={1.7} aria-hidden="true" />
                  Actualiser
                </button>
                <button
                  type="button"
                  disabled={livraisons.length === 0}
                  onClick={(event) => {
                    exportLivraisonsCSV(livraisons);
                    setMobileActionsOpen(false);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-xs text-[var(--ink)] transition-colors hover:bg-[var(--accent-hot-soft)] disabled:opacity-50"
                >
                  <Download size={15} strokeWidth={1.7} aria-hidden="true" />
                  Exporter CSV
                </button>
              </div>
            </details>
          </div>
        </header>

        <main className="app-main mx-auto w-full max-w-[1440px] flex-1 overflow-x-hidden px-3 pt-5 sm:px-8 sm:py-7">
          <div className="mb-4 sm:mb-7">
            <p className="eyebrow mb-2 hidden sm:block">Tableau de bord / {activeTab}</p>
            <h1 className="flex items-center gap-2.5 text-2xl font-medium tracking-[-0.05em] text-[var(--ink)] sm:text-3xl">
              <GeometricMark
                icon={TAB_ICONS[activeTab]}
                size="md"
                className="text-[var(--accent-hot)]"
              />
              {TAB_TITLES[activeTab]}
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs tracking-tight text-[var(--muted)] sm:text-[13px]">
              {TAB_DESCRIPTIONS[activeTab]}
            </p>
          </div>

          {error ? (
            <Card>
              <CardContent className="p-6 text-sm text-zinc-800">
                <p className="font-semibold tracking-tight">Erreur de connexion Supabase</p>
                <p className="mt-1 text-xs text-zinc-500">{error}</p>
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={handleSignOut}
                >
                  Se déconnecter
                </Button>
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
                  onUpdatePlanning={handleUpdatePlanning}
                  onDeletePlanning={handleDeletePlanning}
                />
              )}

              {activeTab === 'courses' && (
                <CoursesView
                  livraisons={livraisons}
                  hideAmounts={hideAmounts}
                  onUpdateCourse={handleUpdateCourse}
                  onDeleteCourse={handleDeleteCourse}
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
                <div className="max-w-xl space-y-4">
                  <Card>
                    <CardHeader>
                      <div>
                        <p className="eyebrow mb-1">Préférences</p>
                        <CardTitle>Votre espace</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                    <div className="flex flex-col items-start justify-between gap-3 border-t border-[var(--line)] pt-4 text-xs sm:flex-row sm:items-center">
                      <div>
                        <p className="font-medium text-zinc-900">
                          Apparence
                        </p>
                        <p className="text-zinc-500">
                          Choisir le thème utilisé dans toute l&apos;application
                        </p>
                      </div>
                      <Button
                        variant={theme === 'dark' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
                        aria-pressed={theme === 'dark'}
                      >
                        {theme === 'dark' ? (
                          <Moon size={14} strokeWidth={1.7} />
                        ) : (
                          <Sun size={14} strokeWidth={1.7} />
                        )}
                        {theme === 'dark' ? 'Sombre' : 'Clair'}
                      </Button>
                    </div>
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

                  <Card>
                    <CardContent className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <p className="eyebrow mb-1">Compte</p>
                        <p className="text-xs font-medium text-zinc-900">
                          Session propriétaire
                        </p>
                        <p className="mt-1 max-w-full truncate text-xs text-zinc-500">
                          {session.user.email}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        onClick={handleSignOut}
                        className="w-full sm:w-auto"
                      >
                        Se déconnecter
                      </Button>
                    </CardContent>
                  </Card>
                </div>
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
