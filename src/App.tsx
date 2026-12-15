import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { AppHeader } from './components/AppHeader';
import {
  loadChartPreferences,
  saveChartPreferences,
} from './lib/chartPreferences';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { AnalyticsView } from './components/AnalyticsView';
import { PlanningView } from './components/PlanningView';
import { CoursesView } from './components/CoursesView';
import { RestaurantsView } from './components/RestaurantsView';
import { SettingsView } from './components/SettingsView';
import { MapView } from './components/MapView';
import { CommandPalette } from './components/CommandPalette';
import { ScreenshotImportDialog } from './components/ScreenshotImportDialog';
import { AuthScreen } from './components/AuthScreen';
import { Button } from './components/ui/button';
import { Card, CardContent } from './components/ui/card';

type ThemePreference = 'light' | 'dark';

const THEME_STORAGE_KEY = 'v2liv-theme';
const SIDEBAR_STORAGE_KEY = 'v2liv-sidebar-collapsed';
const HIDE_AMOUNTS_STORAGE_KEY = 'v2liv-hide-amounts';
const NOTICE_DURATION_MS = 3500;

function usePersistentFlag(key: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Stockage indisponible : la préférence reste valable pour la session.
    }
  }, [key, value]);

  return [value, setValue] as const;
}

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Vue générale',
  analytics: 'Analytics',
  planning: 'Planning',
  courses: 'Courses',
  restaurants: 'Restaurants',
  map: 'Carte',
  settings: 'Paramètres',
};

function readTabFromHash(): NavTab {
  const tab = window.location.hash.replace(/^#\/?/, '');
  return Object.hasOwn(TAB_TITLES, tab) ? (tab as NavTab) : 'dashboard';
}

function navigateTo(tab: NavTab) {
  window.location.hash = `/${tab}`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(readTabFromHash);
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(SIDEBAR_STORAGE_KEY);
  const [searchOpen, setSearchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [hideAmounts, setHideAmounts] = usePersistentFlag(HIDE_AMOUNTS_STORAGE_KEY);
  const [chartPreferences, setChartPreferences] = useState(loadChartPreferences);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch (error) {
      console.error('Impossible de lire la préférence de thème.', error);
      return 'light';
    }
  });
  const [session, setSession] = useState<Session | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [livraisons, setLivraisons] = useState<Livraison[]>([]);
  const [planning, setPlanning] = useState<PlanningEntry[]>([]);
  const [geocodeCache, setGeocodeCache] = useState<GeocodeCache[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dataRequestId = useRef(0);
  const mainRef = useRef<HTMLElement | null>(null);
  const authenticatedUserId = session?.user.id;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.error('Impossible d’enregistrer la préférence de thème.', error);
    }
  }, [theme]);

  useEffect(() => saveChartPreferences(chartPreferences), [chartPreferences]);

  useEffect(() => {
    const onHashChange = () => setActiveTab(readTabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.title = `${TAB_TITLES[activeTab]} — V2Liv`;
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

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
    if (!authenticatedUserId) {
      setLoading(false);
      return;
    }

    const requestId = ++dataRequestId.current;
    const requestUserId = authenticatedUserId;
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
      setLastSync(new Date());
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
      if (requestId === dataRequestId.current) {
        setLoadedUserId(requestUserId);
        setLoading(false);
      }
    }
  }, [authenticatedUserId]);

  useEffect(() => {
    if (authLoading) return;
    dataRequestId.current += 1;
    setLoadedUserId(null);
    setLivraisons([]);
    setPlanning([]);
    setGeocodeCache([]);
    setError(null);
    setImportOpen(false);
    setSearchOpen(false);

    if (!authenticatedUserId) {
      setLoading(false);
      return;
    }
    void loadData();
  }, [authLoading, authenticatedUserId, loadData]);

  const handleSignOut = async () => {
    setError(null);
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        setError(`Déconnexion impossible : ${signOutError.message}`);
      } else {
        navigateTo('dashboard');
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
      setNotice({ text: 'Shift ajouté au planning' });
    },
    []
  );

  const handleUpdatePlanning = useCallback(
    async (id: number, changes: Partial<Omit<PlanningEntry, 'id'>>) => {
      const updated = await updatePlanning(id, changes);
      setPlanning((current) =>
        current.map((entry) => (entry.id === id ? updated : entry))
      );
      setNotice({ text: 'Shift modifié' });
    },
    []
  );

  const handleDeletePlanning = useCallback(async (id: number) => {
    await deletePlanning(id);
    setPlanning((current) => current.filter((entry) => entry.id !== id));
    setNotice({ text: 'Shift supprimé' });
  }, []);

  const handleUpdateCourse = useCallback(
    async (id: number, changes: Partial<Omit<Livraison, 'id'>>) => {
      const updated = await updateLivraison(id, changes);
      setLivraisons((current) =>
        current.map((entry) => (entry.id === id ? updated : entry))
      );
      setNotice({ text: 'Course modifiée' });
    },
    []
  );

  const handleDeleteCourse = useCallback(async (id: number) => {
    await deleteLivraison(id);
    setLivraisons((current) => current.filter((entry) => entry.id !== id));
    setNotice({ text: 'Course supprimée' });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setSidebarCollapsed]);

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

  if (loadedUserId !== session.user.id) {
    return (
      <main className="app-shell relative flex min-h-[100svh] items-center justify-center px-4">
        <Card className="relative z-10 w-full max-w-sm">
          <CardContent className="flex items-center gap-3 p-5 text-sm text-zinc-600">
            <span className="brand-wordmark">V2LIV</span>
            Chargement de vos données…
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <div className="app-shell relative flex min-h-dvh text-zinc-950 md:h-dvh md:min-h-0 md:overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={navigateTo}
        collapsed={sidebarCollapsed}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenImport={() => setImportOpen(true)}
        runsCount={runs.filter((run) => run.orderCount > 0).length}
        ordersCount={ordersCount}
        planningCount={planning.length}
        lastSync={lastSync}
      />

      <div className="app-panel flex min-w-0 flex-1 flex-col">
        <AppHeader
          title={TAB_TITLES[activeTab]}
          email={session.user.email ?? ''}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenImport={() => setImportOpen(true)}
          onOpenSettings={() => navigateTo('settings')}
          hideAmounts={hideAmounts}
          onToggleHide={() => setHideAmounts((h) => !h)}
          onRefresh={() => void loadData()}
          onExport={() => exportLivraisonsCSV(livraisons)}
          refreshing={loading}
          canExport={livraisons.length > 0}
        />

        <main
          ref={mainRef}
          className="app-main min-h-0 flex-1 overflow-x-hidden md:overflow-y-auto"
        >
          <div key={activeTab} className="view-enter mx-auto w-full max-w-[1440px] px-3 pt-4 sm:px-5 md:pt-1">
          <div className="mb-4 md:hidden">
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[var(--ink)]">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          {error ? (
            <Card>
              <CardContent className="p-6 text-sm text-zinc-800">
                <p className="font-semibold tracking-tight">Erreur de connexion Supabase</p>
                <p className="mt-1 text-xs text-zinc-500">{error}</p>
                <div className="mt-4 flex gap-2">
                  <Button onClick={() => void loadData()} disabled={loading}>
                    Réessayer
                  </Button>
                  <Button variant="outline" onClick={handleSignOut}>
                    Se déconnecter
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : loading && livraisons.length === 0 ? (
            <div
              role="status"
              aria-label="Chargement des données"
              className="grid animate-pulse grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {[0, 1, 2, 3].map((index) => (
                <div
                  key={index}
                  className="h-32 rounded-xl border border-[var(--line)] bg-[var(--surface)]"
                />
              ))}
              <div className="h-80 rounded-xl border border-[var(--line)] bg-[var(--surface)] sm:col-span-2 xl:col-span-3" />
              <div className="h-80 rounded-xl border border-[var(--line)] bg-[var(--surface)] sm:col-span-2 xl:col-span-1" />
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
                  onNavigate={navigateTo}
                  chartPreferences={chartPreferences}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView
                  runs={runs}
                  planning={planning}
                  hideAmounts={hideAmounts}
                  chartPreferences={chartPreferences}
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
                <SettingsView
                  email={session.user.email ?? ''}
                  darkTheme={theme === 'dark'}
                  onDarkThemeChange={(dark) => setTheme(dark ? 'dark' : 'light')}
                  hideAmounts={hideAmounts}
                  onHideAmountsChange={setHideAmounts}
                  chartPreferences={chartPreferences}
                  onChartPreferencesChange={setChartPreferences}
                  onSignOut={() => void handleSignOut()}
                />
              )}
            </>
          )}
        </div>
        </main>
      </div>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectTab={navigateTo}
        runs={runs}
        hideAmounts={hideAmounts}
        actions={[
          {
            id: 'import',
            label: 'Importer des images',
            icon: 'image',
            onSelect: () => setImportOpen(true),
          },
          {
            id: 'export',
            label: 'Exporter les courses en CSV',
            icon: 'courses',
            onSelect: () => exportLivraisonsCSV(livraisons),
          },
          {
            id: 'amounts',
            label: hideAmounts ? 'Afficher les montants' : 'Masquer les montants',
            icon: 'time',
            onSelect: () => setHideAmounts((h) => !h),
          },
          {
            id: 'theme',
            label: theme === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre',
            icon: 'settings',
            onSelect: () => setTheme((current) => (current === 'dark' ? 'light' : 'dark')),
          },
        ]}
      />
      <div role="status" aria-live="polite" className="notice-region">
        {notice && <p className="notice">{notice.text}</p>}
      </div>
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
