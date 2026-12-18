import { useEffect, useLayoutEffect, useRef } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import type { NavTab } from '../types/database';
import { cn } from '../lib/utils';
import { NAV_GROUPS, TABS, findGroup } from './navigation';
import { Button } from './ui/button';
import { GeometricMark } from './ui/geometric-mark';
import { Logo, LogoMark } from './ui/logo';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  collapsed: boolean;
  onOpenSearch: () => void;
  onOpenImport: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  lastSync: Date | null;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onOpenSearch,
  onOpenImport,
  onRefresh,
  refreshing,
  lastSync,
}: SidebarProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);

  // The highlight slides from one page to the next.
  useLayoutEffect(() => {
    const indicator = indicatorRef.current;
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!indicator) return;
    indicator.style.opacity = active ? '1' : '0';
    if (active) {
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.transform = `translateY(${active.offsetTop}px)`;
    }
  }, [activeTab, collapsed]);

  const renderNavItem = (tab: NavTab) => {
    const { label, icon } = TABS[tab];
    return (
      <button
        type="button"
        key={tab}
        onClick={() => onSelectTab(tab)}
        aria-current={activeTab === tab ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        title={collapsed ? label : undefined}
        className={cn(
          'desktop-nav-item nav-item flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors',
          collapsed && 'justify-center px-0'
        )}
      >
        <GeometricMark icon={icon} size="md" className="nav-icon" />
        {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      </button>
    );
  };

  return (
    <aside
      className={cn(
        'app-rail hidden h-full shrink-0 flex-col gap-6 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-3 transition-[width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] md:flex',
        collapsed ? 'w-[72px]' : 'w-[232px]'
      )}
    >
      <button
        type="button"
        className={cn(
          'flex h-11 shrink-0 cursor-pointer items-center rounded-xl px-2 text-left',
          collapsed && 'justify-center px-0'
        )}
        onClick={() => onSelectTab('dashboard')}
        aria-label="V2Liv, accueil"
      >
        {collapsed ? <LogoMark /> : <Logo />}
      </button>

      <div className={cn('flex shrink-0 flex-col gap-2', collapsed && 'items-center')}>
        <Button
          onClick={onOpenImport}
          size={collapsed ? 'icon' : 'default'}
          title="Importer les courses depuis des captures d’écran"
          aria-label="Importer des captures d’écran"
          className={collapsed ? 'h-10 w-10 sm:h-10 sm:w-10' : 'h-10 w-full text-[13px] sm:h-10'}
        >
          <Plus size={17} strokeWidth={2} />
          {!collapsed && 'Importer des captures'}
        </Button>
        <Button
          variant="outline"
          size={collapsed ? 'icon' : 'default'}
          onClick={onOpenSearch}
          aria-label="Rechercher dans V2Liv"
          title="Rechercher (⌘K)"
          className={
            collapsed
              ? 'h-10 w-10 sm:h-10 sm:w-10'
              : 'h-10 w-full justify-start px-3.5 text-[13px] font-normal text-[var(--muted)] sm:h-10'
          }
        >
          <Search size={15} strokeWidth={1.8} />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Rechercher</span>
              <kbd className="font-sans text-2xs">⌘K</kbd>
            </>
          )}
        </Button>
      </div>

      <nav ref={navRef} className="relative shrink-0" aria-label="Navigation principale">
        <span ref={indicatorRef} aria-hidden="true" className="nav-indicator" />
        {NAV_GROUPS.map(({ label, tabs }, index) =>
          tabs.length === 1 ? (
            <div key={label} className={cn(index > 0 && 'mt-1')}>
              {renderNavItem(tabs[0])}
            </div>
          ) : (
            <div key={label} role="group" aria-label={label} className="mt-5">
              {collapsed ? (
                <div className="mx-3 mb-4 border-t border-[var(--line)]" />
              ) : (
                <p className="eyebrow mb-1.5 px-3">{label}</p>
              )}
              <div className="space-y-1">{tabs.map(renderNavItem)}</div>
            </div>
          )
        )}
      </nav>

      <div className="mt-auto shrink-0 space-y-1">
        {renderNavItem('settings')}
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          title="Actualiser les données"
          aria-label="Actualiser les données"
          className={cn(
            'nav-item flex h-9 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-xs tabular-nums transition-colors',
            collapsed && 'justify-center px-0'
          )}
        >
          <span className="flex w-[18px] shrink-0 justify-center">
            <RefreshCw size={14} strokeWidth={1.8} className={cn(refreshing && 'animate-spin')} />
          </span>
          {!collapsed && (
            <span className="truncate">
              {refreshing
                ? 'Actualisation…'
                : lastSync
                  ? `À jour à ${lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Actualiser'}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}

interface MobileNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAdd: () => void;
}

/** Every page is one tap away, and adding sits under the thumb. */
export function MobileDock({ activeTab, onSelectTab, onOpenAdd }: MobileNavProps) {
  const activeGroup = findGroup(activeTab);
  // A group opens on the page seen last.
  const lastTabs = useRef<Partial<Record<number, NavTab>>>({});
  useEffect(() => {
    if (activeGroup >= 0) lastTabs.current[activeGroup] = activeTab;
  }, [activeGroup, activeTab]);

  const half = NAV_GROUPS.length / 2;
  const column = activeGroup < half ? activeGroup : activeGroup + 1;

  const renderGroup = (index: number) => {
    const { label, icon, tabs } = NAV_GROUPS[index];
    const active = index === activeGroup;
    return (
      <button
        type="button"
        key={label}
        onClick={() => {
          if (!active) onSelectTab(lastTabs.current[index] ?? tabs[0]);
          else window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        aria-current={active ? 'page' : undefined}
        className="mobile-dock-item"
      >
        <GeometricMark icon={icon} size="lg" />
        <span className="max-w-full truncate text-[11px] font-medium leading-tight tracking-[-0.02em]">
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      className="mobile-dock fixed inset-x-0 bottom-0 z-30 md:hidden"
      aria-label="Navigation principale"
    >
      <div className="relative grid grid-cols-5 items-center">
        <span
          aria-hidden="true"
          className="mobile-dock-indicator"
          style={{
            opacity: activeGroup < 0 ? 0 : 1,
            transform: `translateX(${Math.max(0, column) * 100}%)`,
          }}
        />
        {NAV_GROUPS.slice(0, half).map((_, index) => renderGroup(index))}
        <button
          type="button"
          onClick={onOpenAdd}
          aria-label="Ajouter"
          aria-haspopup="dialog"
          className="mobile-dock-import"
        >
          <Plus size={24} strokeWidth={2} aria-hidden="true" />
        </button>
        {NAV_GROUPS.slice(half).map((_, index) => renderGroup(index + half))}
      </div>
    </nav>
  );
}

/** Pages of the same group, on phones: the sidebar shows them on larger screens. */
export function GroupTabs({ activeTab, onSelectTab }: Omit<MobileNavProps, 'onOpenAdd'>) {
  const group = NAV_GROUPS[findGroup(activeTab)];
  if (!group || group.tabs.length < 2) return null;
  return (
    <div data-group-tabs className="relative z-10 px-3 pt-3 sm:px-5 md:hidden">
      <Tabs value={activeTab} onValueChange={(tab) => onSelectTab(tab as NavTab)}>
        <TabsList aria-label={group.label}>
          {group.tabs.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {TABS[tab].label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
}
