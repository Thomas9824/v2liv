import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Search, Upload } from 'lucide-react';
import type { NavTab } from '../types/database';
import { cn } from '../lib/utils';
import { Button } from './ui/button';
import { Logo, LogoMark } from './ui/logo';
import { GeometricMark, type GeometricMarkIcon } from './ui/geometric-mark';

const NAV_GROUPS: {
  label: string;
  items: { id: NavTab; label: string; icon: GeometricMarkIcon }[];
}[] = [
  {
    label: 'Activité',
    items: [
      { id: 'dashboard', label: 'Vue générale', icon: 'dashboard' },
      { id: 'planning', label: 'Planning', icon: 'planning' },
      { id: 'courses', label: 'Courses', icon: 'courses' },
    ],
  },
  {
    label: 'Analyse',
    items: [
      { id: 'analytics', label: 'Analytics', icon: 'analytics' },
      { id: 'restaurants', label: 'Restaurants', icon: 'restaurants' },
      { id: 'map', label: 'Carte', icon: 'map' },
    ],
  },
];

const MOBILE_PRIMARY_ITEMS: {
  id: NavTab;
  label: string;
  icon: GeometricMarkIcon;
}[] = [
  { id: 'dashboard', label: 'Accueil', icon: 'dashboard' },
  { id: 'analytics', label: 'Analyse', icon: 'analytics' },
  { id: 'planning', label: 'Planning', icon: 'planning' },
  { id: 'courses', label: 'Courses', icon: 'courses' },
];

const MOBILE_MORE_ITEMS: {
  id: Extract<NavTab, 'map' | 'restaurants' | 'settings'>;
  label: string;
  icon: GeometricMarkIcon;
}[] = [
  { id: 'map', label: 'Carte', icon: 'map' },
  { id: 'restaurants', label: 'Restaurants', icon: 'restaurants' },
  { id: 'settings', label: 'Paramètres', icon: 'settings' },
];

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  collapsed: boolean;
  onOpenSearch: () => void;
  onOpenImport: () => void;
  runsCount: number;
  ordersCount: number;
  planningCount: number;
  lastSync: Date | null;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onOpenSearch,
  onOpenImport,
  runsCount,
  ordersCount,
  planningCount,
  lastSync,
}: SidebarProps) {
  const mobileMoreRef = useRef<HTMLDetailsElement | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (!mobileMoreOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !mobileMoreRef.current?.contains(event.target)
      ) {
        setMobileMoreOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMoreOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileMoreOpen]);

  const renderNavItem = (item: {
    id: NavTab;
    label: string;
    icon: GeometricMarkIcon;
  }) => (
    <button
      type="button"
      key={item.id}
      onClick={() => onSelectTab(item.id)}
      aria-current={activeTab === item.id ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        'desktop-nav-item nav-item flex h-9 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-[13px] font-medium transition-colors',
        collapsed && 'justify-center px-0'
      )}
    >
      <GeometricMark icon={item.icon} size="md" className="nav-icon shrink-0 text-[var(--muted)]" />
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.id === 'planning' && planningCount > 0 && (
            <span className="text-xs tabular-nums text-[var(--muted)]">
              {planningCount}
            </span>
          )}
        </>
      )}
    </button>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden h-full shrink-0 flex-col gap-5 overflow-y-auto pb-4 pt-2 transition-[width] duration-200 md:flex',
          collapsed ? 'w-[72px] px-3' : 'w-[248px] px-3'
        )}
      >
        <button
          type="button"
          className={cn(
            'flex h-12 shrink-0 cursor-pointer items-center rounded-lg px-2 text-left',
            collapsed && 'justify-center px-0'
          )}
          onClick={() => onSelectTab('dashboard')}
          aria-label="V2Liv, vue générale"
        >
          {collapsed ? <LogoMark /> : <Logo />}
        </button>

        <div className={cn('flex shrink-0 flex-col gap-2', collapsed && 'items-center')}>
          <Button
            onClick={onOpenImport}
            size={collapsed ? 'icon' : 'default'}
            title="Importer les courses depuis des captures d’écran"
            aria-label="Importer les courses depuis des images"
            className={collapsed ? 'h-9 w-9 sm:h-9 sm:w-9' : 'h-9 w-full'}
          >
            <Upload size={15} strokeWidth={1.7} />
            {!collapsed && 'Importer images'}
          </Button>
          <Button
            variant="outline"
            size={collapsed ? 'icon' : 'default'}
            onClick={onOpenSearch}
            aria-label="Rechercher dans V2Liv"
            title="Rechercher (⌘K)"
            className={
              collapsed
                ? 'h-9 w-9 sm:h-9 sm:w-9'
                : 'h-9 w-full justify-start px-3 font-normal text-[var(--muted)]'
            }
          >
            <Search size={15} strokeWidth={1.7} />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Rechercher</span>
                <kbd className="font-sans text-2xs">⌘K</kbd>
              </>
            )}
          </Button>
        </div>

        <nav className="space-y-5" aria-label="Navigation principale">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && <p className="eyebrow mb-2 px-3">{group.label}</p>}
              <div className="space-y-1">{group.items.map(renderNavItem)}</div>
            </div>
          ))}
        </nav>

        <div className="mt-auto space-y-3">
          {!collapsed && (
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-3 pt-4">
              <div>
                <p className="stat-number text-base font-semibold text-[var(--ink)]">
                  {runsCount}
                </p>
                <p className="mt-0.5 text-2xs text-[var(--muted)]">trajets</p>
              </div>
              <div>
                <p className="stat-number text-base font-semibold text-[var(--ink)]">
                  {ordersCount}
                </p>
                <p className="mt-0.5 text-2xs text-[var(--muted)]">courses</p>
              </div>
            </div>
          )}
          {renderNavItem({ id: 'settings', label: 'Paramètres', icon: 'settings' })}
          {!collapsed && (
            <p className="flex items-center gap-2 px-3 text-2xs text-[var(--muted)]">
              {lastSync && <span className="status-dot h-1.5 w-1.5 rounded-full" />}
              {lastSync
                ? `Synchronisé à ${lastSync.toLocaleTimeString('fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Pas encore synchronisé'}
            </p>
          )}
        </div>
      </aside>

      <nav
        className="mobile-dock fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 md:hidden"
        aria-label="Navigation mobile"
      >
        {MOBILE_PRIMARY_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'mobile-dock-item nav-item flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-1 px-1 text-center',
                active && 'font-semibold'
              )}
            >
              <GeometricMark icon={item.icon} size="md" className="text-[var(--muted)]" />
              <span className="max-w-full truncate text-[11px] leading-tight tracking-[-0.03em]">{item.label}</span>
            </button>
          );
        })}
        <details
          ref={mobileMoreRef}
          open={mobileMoreOpen}
          onToggle={(event) => setMobileMoreOpen(event.currentTarget.open)}
          className="mobile-more relative flex min-w-0 justify-center"
        >
          <summary
            aria-current={
              activeTab === 'map' ||
              activeTab === 'restaurants' ||
              activeTab === 'settings'
                ? 'page'
                : undefined
            }
            aria-expanded={mobileMoreOpen}
            aria-controls="mobile-more-menu"
            className="mobile-dock-item nav-item flex min-h-[48px] min-w-[48px] cursor-pointer flex-col items-center justify-center gap-1 px-1 text-center"
          >
            <MoreHorizontal size={18} strokeWidth={1.7} aria-hidden="true" />
            <span className="text-[11px] leading-tight tracking-[-0.03em]">Plus</span>
          </summary>
          <div
            id="mobile-more-menu"
            className="menu-surface mobile-more-panel absolute bottom-full right-0 mb-3 w-56 p-1.5"
          >
            <p className="eyebrow px-2.5 py-2">Autres sections</p>
            {MOBILE_MORE_ITEMS.map((item) => {
              return (
                <button
                  type="button"
                  key={item.id}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={(event) => {
                    onSelectTab(item.id);
                    setMobileMoreOpen(false);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="mobile-more-link flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm"
                >
                  <GeometricMark
                    icon={item.icon}
                    size="md"
                    className="text-[var(--muted)]"
                  />
                  {item.label}
                </button>
              );
            })}
          </div>
        </details>
      </nav>
    </>
  );
}
