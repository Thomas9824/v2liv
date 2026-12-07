import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Search,
} from 'lucide-react';
import type { NavTab } from '../types/database';
import { cn } from '../lib/utils';
import { Button } from './ui/button';
import { GeometricMark, type GeometricMarkIcon } from './ui/geometric-mark';

const NAV_ITEMS: { id: NavTab; label: string; icon: GeometricMarkIcon }[] = [
  { id: 'dashboard', label: 'Vue générale', icon: 'dashboard' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics' },
  { id: 'planning', label: 'Planning', icon: 'planning' },
  { id: 'courses', label: 'Courses', icon: 'courses' },
  { id: 'restaurants', label: 'Restaurants', icon: 'restaurants' },
  { id: 'map', label: 'Carte', icon: 'map' },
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
  onToggleCollapse: () => void;
  onOpenSearch: () => void;
  runsCount: number;
  ordersCount: number;
  planningCount: number;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  onOpenSearch,
  runsCount,
  ordersCount,
  planningCount,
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

  return (
    <>
      <aside
        className={cn(
          'sidebar-shell sticky top-0 hidden h-screen shrink-0 flex-col transition-[width] duration-200 md:flex',
          collapsed ? 'w-[76px]' : 'w-[240px]'
        )}
      >
        <div
          className={cn(
            'flex h-[72px] items-center border-b border-[var(--line)] px-5',
            collapsed && 'justify-center px-2'
          )}
        >
          <button
            type="button"
            className="min-w-0 text-left"
            onClick={() => onSelectTab('dashboard')}
            aria-label="V2Liv, vue générale"
          >
            <span className="brand-wordmark">V2LIV</span>
            {!collapsed && (
              <span className="mt-1 block font-mono text-[9px] tracking-[0.16em] text-[var(--muted)]">
                DELIVERY INTELLIGENCE
              </span>
            )}
          </button>
        </div>

        {!collapsed && (
          <button
            type="button"
            onClick={onOpenSearch}
            className="mx-4 mt-6 flex h-9 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] px-3 text-left text-xs text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
            aria-label="Rechercher dans V2Liv"
          >
            <Search size={14} strokeWidth={1.7} aria-hidden="true" />
            <span className="flex-1">Rechercher</span>
            <kbd className="border border-[var(--line)] px-1.5 py-0.5 font-mono text-[9px]">
              ⌘K
            </kbd>
          </button>
        )}

        <div className={cn('px-4 pt-8', collapsed && 'px-2 pt-6')}>
          {!collapsed && <p className="eyebrow mb-3 px-2">Espace de travail</p>}
          <nav className="space-y-1" aria-label="Navigation principale">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={(event) => {
                    onSelectTab(item.id);
                    setMobileMoreOpen(false);
                    event.currentTarget
                      .closest('nav')
                      ?.querySelector('details.mobile-more')
                      ?.removeAttribute('open');
                  }}
                  aria-current={active ? 'page' : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    'desktop-nav-item nav-item flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-xs font-medium transition-colors',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <GeometricMark
                    icon={item.icon}
                    size="md"
                    className="nav-icon shrink-0 text-[var(--muted)]"
                  />
                  {!collapsed && (
                    <>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.id === 'planning' && planningCount > 0 && (
                        <span className="font-mono text-[10px] tabular-nums opacity-70">
                          {planningCount}
                        </span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={cn('mt-auto px-4 pb-4', collapsed && 'px-2')}>
          {!collapsed && (
            <div className="mb-4 border-t border-[var(--line)] pt-4">
              <p className="eyebrow mb-3 px-2">Vue d&apos;ensemble</p>
              <div className="grid grid-cols-2 gap-2 px-2">
                <div>
                  <p className="font-mono text-base font-medium tabular-nums text-[var(--ink)]">
                    {runsCount}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[var(--muted)]">services</p>
                </div>
                <div>
                  <p className="font-mono text-base font-medium tabular-nums text-[var(--ink)]">
                    {ordersCount}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[var(--muted)]">courses</p>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            aria-label={collapsed ? 'Paramètres' : undefined}
            title={collapsed ? 'Paramètres' : undefined}
            className={cn(
              'desktop-nav-item nav-item flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-xs font-medium transition-colors',
              collapsed && 'justify-center px-0'
            )}
          >
            <GeometricMark
              icon="settings"
              size="md"
              className="nav-icon shrink-0 text-[var(--muted)]"
            />
            {!collapsed && <span>Paramètres</span>}
          </button>

          <div
            className={cn(
              'mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3',
              collapsed && 'justify-center'
            )}
          >
            {!collapsed && (
              <span className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
                <span className="status-dot h-1.5 w-1.5 rounded-full" />
                Données synchronisées
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              className="h-8 w-8 text-[var(--muted)] hover:text-[var(--ink)]"
              aria-label={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
              title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
            >
              {collapsed ? (
                <ChevronRight size={15} strokeWidth={1.7} />
              ) : (
                <ChevronLeft size={15} strokeWidth={1.7} />
              )}
            </Button>
          </div>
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
              <span className="max-w-full truncate text-[11px] leading-tight">{item.label}</span>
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
            <span className="text-[11px] leading-tight">Plus</span>
          </summary>
          <div
            id="mobile-more-menu"
            className="menu-surface mobile-more-panel absolute bottom-full right-0 mb-2 w-52 p-1.5"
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
                  className="mobile-more-link flex min-h-11 w-full items-center gap-3 px-2.5 text-left text-xs"
                >
                  <GeometricMark
                    icon={item.icon}
                    size="sm"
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
