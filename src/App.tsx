import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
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
  ShiftInput,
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
import { consumeForwardMove, navigate } from './lib/navigation';
import { serializePeriod, splitHash } from './lib/route';
import { dayPeriod, type Period } from './lib/search';
import { AppHeader } from './components/AppHeader';
import {
  loadChartPreferences,
  saveChartPreferences,
} from './lib/chartPreferences';
import { useFinances } from './components/useFinances';
import { LoadBoundary } from './components/LoadBoundary';
import { TABS, compareTabs } from './components/navigation';
import { GroupTabs, MobileDock, Sidebar } from './components/Sidebar';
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

// Each view is downloaded on its own, so that the first page does not wait for the others.
const dashboard = lazyView(() => import('./components/DashboardView').then((m) => m.DashboardView));
const analytics = lazyView(() => import('./components/AnalyticsView').then((m) => m.AnalyticsView));
const net = lazyView(() => import('./components/NetView').then((m) => m.NetView));
const planningView = lazyView(() => import('./components/PlanningView').then((m) => m.PlanningView));
const courses = lazyView(() => import('./components/CoursesView').then((m) => m.CoursesView));
const restaurants = lazyView(() => import('./components/RestaurantsView').then((m) => m.RestaurantsView));
const map = lazyView(() => import('./components/MapView').then((m) => m.MapView));
const settings = lazyView(() => import('./components/SettingsView').then((m) => m.SettingsView));
const palettePanel = lazyView(() => import('./components/CommandPalette').then((m) => m.CommandPalette));
const addPanel = lazyView(() => import('./components/AddSheet').then((m) => m.AddSheet));
const importPanel = lazyView(() => import('./components/ScreenshotImportDialog').then((m) => m.ScreenshotImportDialog));

const VIEWS: Record<NavTab, { preload: () => void }> = {
  dashboard,
  analytics,
  net,
  planning: planningView,
  courses,
  restaurants,
  map,
  settings,
};
/** The map is heavier and rarely opened: it waits for its first visit. */
const PRELOADED = [dashboard, palettePanel, analytics, net, courses, planningView, restaurants, addPanel, importPanel, settings];

function readTabFromHash(): NavTab {
  const [tab = ''] = splitHash(window.location.hash).path;
  return Object.hasOwn(TABS, tab) ? (tab as NavTab) : 'dashboard';
}

interface Visit {
  tab: NavTab;
  /** Changes with each address: a page opened again starts from its new filters. */
  key: number;
  /** Side the page comes from: -1, 0 or 1. */
  direction: number;
  scrollTop: number;
}

// The app puts each page back where it was: the browser would do it before the page is drawn.
window.history.scrollRestoration = 'manual';
const scrollPositions = new Map<string, number>();

// The first view arrives while the session and the data are being read.
VIEWS[readTabFromHash()].preload();

function navigateTo(tab: NavTab) {
  navigate(tab);
}

function openFocused(tab: NavTab, query: string, period: Period | null = null) {
  navigate(tab, { q: query, periode: period && serializePeriod(period) });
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
  const [visit, setVisit] = useState<Visit>(() => ({
    tab: readTabFromHash(),
    key: 0,
    direction: 0,
    scrollTop: 0,
  }));
  const activeTab = visit.tab;
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(SIDEBAR_STORAGE_KEY);
  const [searchOpen, setSearchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const searchOpened = useOpenedOnce(searchOpen);
  const [addOpen, setAddOpen] = useState(false);
  const importOpened = useOpenedOnce(importOpen);
  const addOpened = useOpenedOnce(addOpen);
  const [hideAmounts, setHideAmounts] = usePersistentFlag(HIDE_AMOUNTS_STORAGE_KEY);
  const [chartPreferences, setChartPreferences] = useState(loadChartPreferences);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      return stored === 'light' || stored === 'system' ? stored : 'dark';
    } catch (error) {
      console.error('Impossible de lire la préférence de thème.', error);
      return 'dark';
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
  const finances = useFinances(authenticatedUserId, activeTab === 'net' || activeTab === 'settings');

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
    const onHashChange = (event: HashChangeEvent) => {
      const main = mainRef.current;
      scrollPositions.set(new URL(event.oldURL).hash, Math.max(main?.scrollTop ?? 0, window.scrollY));
      const forward = consumeForwardMove();
      const tab = readTabFromHash();
      setVisit((current) => ({
        tab,
        key: current.key + 1,
        direction: compareTabs(current.tab, tab),
        scrollTop: forward ? 0 : (scrollPositions.get(window.location.hash) ?? 0),
      }));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useLayoutEffect(() => {
    document.title = `${TABS[visit.tab].label} — V2Liv`;
    // The page scrolls on a phone, the content elsewhere.
    mainRef.current?.scrollTo({ top: visit.scrollTop, behavior: 'instant' });
    window.scrollTo({ top: visit.scrollTop, behavior: 'instant' });
  }, [visit]);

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
    setAddOpen(false);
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
    async (entry: ShiftInput) => {
      const created = await insertPlanning(entry);
      setPlanning((current) => [created, ...current]);
      setNotice({ text: 'Shift ajouté au planning' });
    },
    []
  );

  const handleUpdatePlanning = useCallback(
    async (id: number, changes: ShiftInput) => {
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
        onRefresh={() => void loadData()}
        refreshing={loading}
        lastSync={lastSync}
      />

      <div className="app-panel flex min-w-0 flex-1 flex-col">
        <AppHeader
          title={TABS[activeTab].label}
          email={session.user.email ?? ''}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={() => navigateTo('settings')}
          hideAmounts={hideAmounts}
          onToggleHide={() => setHideAmounts((h) => !h)}
        />

        <main
          ref={mainRef}
          className="app-main min-h-0 flex-1 overflow-x-clip md:overflow-x-hidden md:overflow-y-auto"
        >
          <GroupTabs activeTab={activeTab} onSelectTab={navigateTo} />
          <div
            key={activeTab}
            data-direction={visit.direction}
            className={
              activeTab === 'map'
                ? 'view-enter fixed inset-0 md:static md:h-full'
                : 'view-enter mx-auto w-full max-w-[1560px] px-3 pt-3 sm:px-5 md:pt-1'
            }
          >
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
                    onNavigate={navigateTo}
                    onOpenCourses={(query, period) => openFocused('courses', query, period)}
                    onOpenImport={() => setImportOpen(true)}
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

                {activeTab === 'net' && (
                  <net.View
                    runs={runs}
                    planning={planning}
                    hideAmounts={hideAmounts}
                    finances={finances}
                    onNotice={(text) => setNotice({ text })}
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
                    onOpenDay={(date) => openFocused('courses', '', dayPeriod(date))}
                    onOpenImport={() => setImportOpen(true)}
                  />
                )}

                {activeTab === 'courses' && (
                  <courses.View
                    key={visit.key}
                    livraisons={livraisons}
                    hideAmounts={hideAmounts}
                    onUpdateCourse={handleUpdateCourse}
                    onDeleteCourse={handleDeleteCourse}
                    onExport={() => exportLivraisonsCSV(livraisons)}
                  />
                )}

                {activeTab === 'restaurants' && (
                  <restaurants.View
                    key={visit.key}
                    livraisons={livraisons}
                    hideAmounts={hideAmounts}
                    onOpenCourses={(query, period) => openFocused('courses', query, period)}
                  />
                )}

                {activeTab === 'map' && (
                  <map.View
                    key={visit.key}
                    livraisons={livraisons}
                    runs={runs}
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
                    lastSync={lastSync}
                    refreshing={loading}
                    onRefresh={() => void loadData()}
                    onExport={() => exportLivraisonsCSV(livraisons)}
                    canExport={livraisons.length > 0}
                    onSignOut={() => void handleSignOut()}
                    finances={finances}
                    onNotice={(text) => setNotice({ text })}
                  />
                )}
              </Suspense>
            </LoadBoundary>
          )}
        </div>
        </main>
      </div>

      <MobileDock
        activeTab={activeTab}
        onSelectTab={navigateTo}
        onOpenAdd={() => setAddOpen(true)}
      />

      {searchOpened && (
        <Suspense fallback={null}>
          <palettePanel.View
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onSelectTab={navigateTo}
            onFocusView={openFocused}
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
      {addOpened && (
        <Suspense fallback={null}>
          <addPanel.View
            open={addOpen}
            onOpenChange={setAddOpen}
            planning={planning}
            onAddPlanning={handleAddPlanning}
            onOpenImport={() => setImportOpen(true)}
          />
        </Suspense>
      )}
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
