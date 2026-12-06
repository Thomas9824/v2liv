import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { NavTab } from '../types/database';
import { cn } from '../lib/utils';
import { Button } from './ui/button';

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string }[] = [
  { id: 'dashboard', label: 'Vue générale', shortLabel: 'Accueil' },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Données' },
  { id: 'planning', label: 'Planning', shortLabel: 'Planning' },
  { id: 'restaurants', label: 'Restaurants', shortLabel: 'Adresses' },
  { id: 'map', label: 'Carte', shortLabel: 'Carte' },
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
            className="mx-4 mt-6 flex h-9 items-center gap-2 border border-[var(--line)] bg-[var(--surface-raised)] px-3 text-left text-xs text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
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
            {NAV_ITEMS.map((item, index) => {
              const active = activeTab === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    'nav-item flex h-10 w-full items-center gap-3 px-2.5 text-left text-xs font-medium transition-colors',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <span className="nav-index w-4 shrink-0 text-center">
                    {String(index + 1).padStart(2, '0')}
                  </span>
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
              'nav-item flex h-10 w-full items-center gap-3 px-2.5 text-left text-xs font-medium transition-colors',
              collapsed && 'justify-center px-0'
            )}
          >
            <span className="nav-index w-4 shrink-0 text-center">06</span>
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

      <nav className="mobile-dock fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden" aria-label="Navigation mobile">
        {NAV_ITEMS.map((item, index) => {
          const active = activeTab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'nav-item flex min-h-12 flex-col items-center justify-center gap-0.5 px-0.5 text-center transition-colors',
                active && 'font-semibold'
              )}
            >
              <span className="nav-index text-[9px]">{String(index + 1).padStart(2, '0')}</span>
              <span className="max-w-full truncate text-[9px] leading-tight">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={cn(
            'nav-item flex min-h-12 flex-col items-center justify-center gap-0.5 px-0.5 text-center transition-colors',
            activeTab === 'settings' && 'font-semibold'
          )}
        >
          <span className="nav-index text-[9px]">06</span>
          <span className="max-w-full truncate text-[9px] leading-tight">Réglages</span>
        </button>
      </nav>
    </>
  );
}
