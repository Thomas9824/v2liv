import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Session } from '@supabase/auth-js';
import type {
  Livraison,
  NavTab,
  PeriodGranularity,
  PlanningEntry,
} from './types/database';
import {
  deleteLivraison,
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
import { PALETTES, applyAppearance, loadPaletteChoice } from './lib/palette';
import { lazyView, whenIdle } from './lib/lazyView';
import type { ViewFocus } from './lib/search';
import { AppHeader } from './components/AppHeader';
import {
  loadChartPreferences,
  saveChartPreferences,
} from './lib/chartPreferences';
import { LoadBoundary } from './components/LoadBoundary';
import { Sidebar } from './components/Sidebar';
import { AuthScreen } from './components/AuthScreen';
import { Button } from './components/ui/button';
import { Card, CardContent } from './components/ui/card';
import { LogoMark } from './components/ui/logo';

export type ThemePreference = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'v2liv-theme';
const SIDEBAR_STORAGE_KEY = 'v2liv-sidebar-collapsed';
const HIDE_AMOUNTS_STORAGE_KEY = 'v2liv-hide-amounts';
const NOTICE_DURATION_MS = 3500;

const SYSTEM_DARK = window.matchMedia('(prefers-color-scheme: dark)');

function isSystemDark() {
  return SYSTEM_DARK.matches;
}

function subscribeToSystemTheme(onChange: () => void) {
  SYSTEM_DARK.addEventListener('change', onChange);
  return () => SYSTEM_DARK.removeEventListener('change', onChange);
}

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

// Each view is downloaded on its own, so that the first page does not wait for the others.
const dashboard = lazyView(() => import('./components/DashboardView').then((m) => m.DashboardView));
const analytics = lazyView(() => import('./components/AnalyticsView').then((m) => m.AnalyticsView));
const planningView = lazyView(() => import('./components/PlanningView').then((m) => m.PlanningView));
const courses = lazyView(() => import('./components/CoursesView').then((m) => m.CoursesView));
const restaurants = lazyView(() => import('./components/RestaurantsView').then((m) => m.RestaurantsView));
const map = lazyView(() => import('./components/MapView').then((m) => m.MapView));
const settings = lazyView(() => import('./components/SettingsView').then((m) => m.SettingsView));
const palettePanel = lazyView(() => import('./components/CommandPalette').then((m) => m.CommandPalette));
const importPanel = lazyView(() => import('./components/ScreenshotImportDialog').then((m) => m.ScreenshotImportDialog));

const VIEWS: Record<NavTab, { preload: () => void }> = {
  dashboard,
  analytics,
  planning: planningView,
  courses,
  restaurants,
  map,
  settings,
};
/** The map is heavier and rarely opened: it waits for its first visit. */
const PRELOADED = [dashboard, palettePanel, analytics, courses, planningView, restaurants, importPanel, settings];

function readTabFromHash(): NavTab {
  const [tab] = window.location.hash.replace(/^#\/?/, '').split('/');
  return Object.hasOwn(TAB_TITLES, tab) ? (tab as NavTab) : 'dashboard';
}

type TabFocus = ViewFocus & { tab: NavTab; key: number };

// The first view arrives while the session and the data are being read.
VIEWS[readTabFromHash()].preload();

function navigateTo(tab: NavTab) {
  window.location.hash = `/${tab}`;
}

function ViewSkeleton() {
  return (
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
  );
}

/** Stays true once the panel has been opened, so that it is neither loaded early nor lost. */
function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(readTabFromHash);
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(SIDEBAR_STORAGE_KEY);
  const [searchOpen, setSearchOpen] = useState(false);
  const [focus, setFocus] = useState<TabFocus | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const searchOpened = useOpenedOnce(searchOpen);
  const importOpened = useOpenedOnce(importOpen);
  const [hideAmounts, setHideAmounts] = usePersistentFlag(HIDE_AMOUNTS_STORAGE_KEY);
  const [chartPreferences, setChartPreferences] = useState(loadChartPreferences);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      return stored === 'dark' || stored === 'light' ? stored : 'system';
    } catch (error) {
      console.error('Impossible de lire la préférence de thème.', error);
      return 'system';
    }
  });
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, isSystemDark);
  const darkTheme = theme === 'dark' || (theme === 'system' && systemDark);
  const [palette, setPalette] = useState(loadPaletteChoice);
  const [session, setSession] = useState<Session | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [livraisons, setLivraisons] = useState<Livraison[]>([]);
  const [planning, setPlanning] = useState<PlanningEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dataRequestId = useRef(0);
  const mainRef = useRef<HTMLElement | null>(null);
  const authenticatedUserId = session?.user.id;

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.error('Impossible d’enregistrer la préférence de thème.', error);
    }
  }, [theme]);

  useEffect(() => applyAppearance(darkTheme, palette), [darkTheme, palette]);

  useEffect(() => saveChartPreferences(chartPreferences), [chartPreferences]);

  useEffect(() => {
    const onHashChange = () => setActiveTab(readTabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // The search of a view does not outlive a visit to another one.
  useEffect(() => {
    setFocus((current) => (current?.tab === activeTab ? current : null));
  }, [activeTab]);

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
      const [livData, planData] = await Promise.all([
        fetchAllLivraisons(),
        fetchAllPlanning(),
      ]);
      if (requestId !== dataRequestId.current) return;
      setLivraisons(livData);
      setPlanning(planData);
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
    setError(null);
    setImportOpen(false);
    setSearchOpen(false);

    if (!authenticatedUserId) {
      setLoading(false);
      return;
    }
    void loadData();
  }, [authLoading, authenticatedUserId, loadData]);

  // The other views come once the first one is on screen: changing page is then instant.
  useEffect(() => {
    if (!loadedUserId) return;
    return whenIdle(() => PRELOADED.forEach(({ preload }) => preload()));
  }, [loadedUserId]);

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
    () => buildJoinedRuns(livraisons, planning),
    [livraisons, planning]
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
            <LogoMark />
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
            <LogoMark />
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
          className="app-main min-h-0 flex-1 overflow-x-clip md:overflow-x-hidden md:overflow-y-auto"
        >
          <div key={activeTab} className="view-enter mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-5 md:pt-1">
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
            <ViewSkeleton />
          ) : (
            <LoadBoundary key={activeTab}>
              <Suspense fallback={<ViewSkeleton />}>
                {activeTab === 'dashboard' && (
                  <dashboard.View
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
                  <analytics.View
                    runs={runs}
                    planning={planning}
                    hideAmounts={hideAmounts}
                    chartPreferences={chartPreferences}
                  />
                )}

                {activeTab === 'planning' && (
                  <planningView.View
                    planning={planning}
                    runs={runs}
                    hideAmounts={hideAmounts}
                    onAddPlanning={handleAddPlanning}
                    onUpdatePlanning={handleUpdatePlanning}
                    onDeletePlanning={handleDeletePlanning}
                  />
                )}

                {activeTab === 'courses' && (
                  <courses.View
                    key={focus?.key}
                    focus={focus}
                    livraisons={livraisons}
                    hideAmounts={hideAmounts}
                    onUpdateCourse={handleUpdateCourse}
                    onDeleteCourse={handleDeleteCourse}
                  />
                )}

                {activeTab === 'restaurants' && (
                  <restaurants.View
                    key={focus?.key}
                    initialQuery={focus?.query ?? ''}
                    livraisons={livraisons}
                    hideAmounts={hideAmounts}
                  />
                )}

                {activeTab === 'map' && (
                  <map.View
                    key={focus?.key}
                    initialQuery={focus?.query ?? ''}
                    livraisons={livraisons}
                    hideAmounts={hideAmounts}
                  />
                )}

                {activeTab === 'settings' && (
                  <settings.View
                    email={session.user.email ?? ''}
                    theme={theme}
                    onThemeChange={setTheme}
                    palette={palette}
                    onPaletteChange={setPalette}
                    hideAmounts={hideAmounts}
                    onHideAmountsChange={setHideAmounts}
                    chartPreferences={chartPreferences}
                    onChartPreferencesChange={setChartPreferences}
                    onSignOut={() => void handleSignOut()}
                  />
                )}
              </Suspense>
            </LoadBoundary>
          )}
        </div>
        </main>
      </div>

      {searchOpened && (
        <Suspense fallback={null}>
          <palettePanel.View
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onSelectTab={navigateTo}
            onFocusView={(tab, query, period = null) => {
              setFocus({ tab, query, period, key: Date.now() });
              navigateTo(tab);
            }}
            runs={runs}
            planning={planning}
            hideAmounts={hideAmounts}
            actions={[
              {
                id: 'import',
                label: 'Importer des images',
                keywords: 'ajouter capture photo scanner',
                icon: 'image',
                onSelect: () => setImportOpen(true),
              },
              {
                id: 'export',
                label: 'Exporter les courses en CSV',
                keywords: 'telecharger excel',
                icon: 'courses',
                onSelect: () => exportLivraisonsCSV(livraisons),
              },
              {
                id: 'amounts',
                label: hideAmounts ? 'Afficher les montants' : 'Masquer les montants',
                keywords: 'cacher confidentialite',
                icon: 'time',
                onSelect: () => setHideAmounts((h) => !h),
              },
              {
                id: 'theme',
                label: darkTheme ? 'Passer en thème clair' : 'Passer en thème sombre',
                keywords: 'mode nuit jour dark light',
                icon: 'settings',
                onSelect: () => setTheme(darkTheme ? 'light' : 'dark'),
              },
              {
                id: 'refresh',
                label: 'Actualiser les données',
                keywords: 'synchroniser recharger',
                icon: 'time',
                onSelect: () => void loadData(),
              },
              ...PALETTES.map((option) => ({
                id: `palette-${option.id}`,
                label: `Palette ${option.label}`,
                keywords: 'couleur theme',
                icon: 'settings' as const,
                searchOnly: true,
                onSelect: () => setPalette((current) => ({ ...current, id: option.id })),
              })),
            ]}
          />
        </Suspense>
      )}
      <div role="status" aria-live="polite" className="notice-region">
        {notice && <p className="notice">{notice.text}</p>}
      </div>
      {importOpened && (
        <Suspense fallback={null}>
          <importPanel.View
            open={importOpen}
            onOpenChange={setImportOpen}
            livraisons={livraisons}
            onSaved={loadData}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
