import {
  BarChart3,
  CalendarClock,
  LayoutDashboard,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Store,
} from 'lucide-react';
import type { NavTab } from '../types/database';
import { cn } from '../lib/utils';
import { Separator } from './ui/separator';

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
  const mainMenu: {
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: 'dashboard', label: 'Vue générale', icon: LayoutDashboard },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'planning', label: 'Planning', icon: CalendarClock, badge: planningCount },
    { id: 'restaurants', label: 'Restaurants', icon: Store },
    { id: 'map', label: 'Carte', icon: MapPin },
  ];

  return (
    <aside
      className={cn(
        'sticky top-0 h-screen flex flex-col border-r border-zinc-950/[0.06] bg-white/40 backdrop-blur-xl transition-all duration-200 shrink-0 select-none',
        collapsed ? 'w-[68px]' : 'w-[240px]'
      )}
    >
      <div
        className={cn(
          'flex h-14 items-center shrink-0',
          collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
        )}
      >
        {!collapsed && (
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-zinc-950 text-zinc-50 text-[10px] font-semibold tracking-[-0.04em] shadow-[0_1px_2px_rgba(17,17,19,0.24)]">
              V2
            </div>
            <span className="text-[13px] font-semibold tracking-[-0.03em] text-zinc-950 truncate">
              V2Liv
            </span>
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-950/[0.05] hover:text-zinc-900 transition-colors cursor-pointer"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="px-3 pt-2 pb-1 shrink-0">
        <button
          onClick={onOpenSearch}
          title="Rechercher (⌘K)"
          className={cn(
            'flex w-full items-center rounded-lg border border-zinc-950/[0.08] bg-white/70 py-1.5 text-xs text-zinc-500 hover:bg-white hover:text-zinc-900 transition-colors cursor-pointer shadow-[0_1px_1px_rgba(17,17,19,0.03)]',
            collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
          )}
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            {!collapsed && <span>Rechercher</span>}
          </span>
          {!collapsed && (
            <kbd className="rounded-md border border-zinc-950/[0.08] bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
              ⌘K
            </kbd>
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        <div>
          {!collapsed && (
            <p className="px-2.5 pb-2 text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-400">
              Navigation
            </p>
          )}
          <nav className="space-y-0.5">
            {mainMenu.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    'flex w-full items-center rounded-lg py-1.5 text-[13px] font-medium tracking-tight transition-all duration-150 cursor-pointer',
                    isActive
                      ? 'bg-zinc-950 text-zinc-50 shadow-[0_1px_2px_rgba(17,17,19,0.2)]'
                      : 'text-zinc-600 hover:bg-zinc-950/[0.04] hover:text-zinc-950',
                    collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive ? 'text-zinc-50' : 'text-zinc-400'
                      )}
                    />
                    {!collapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </span>
                  {!collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={cn(
                        'text-[11px] font-normal tabular-nums shrink-0 ml-2',
                        isActive ? 'text-zinc-400' : 'text-zinc-400'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <Separator className="bg-zinc-950/[0.06]" />

        <div>
          {!collapsed && (
            <p className="px-2.5 pb-2 text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-400">
              Système
            </p>
          )}
          <button
            onClick={() => onSelectTab('settings')}
            title={collapsed ? 'Paramètres' : undefined}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg py-1.5 text-[13px] font-medium tracking-tight transition-all duration-150 cursor-pointer',
              activeTab === 'settings'
                ? 'bg-zinc-950 text-zinc-50 shadow-[0_1px_2px_rgba(17,17,19,0.2)]'
                : 'text-zinc-600 hover:bg-zinc-950/[0.04] hover:text-zinc-950',
              collapsed ? 'justify-center px-0' : 'px-2.5'
            )}
          >
            <Settings
              className={cn(
                'h-4 w-4 shrink-0',
                activeTab === 'settings' ? 'text-zinc-50' : 'text-zinc-400'
              )}
            />
            {!collapsed && <span className="truncate">Paramètres</span>}
          </button>
        </div>
      </div>

      <div className="p-3 shrink-0">
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-xl surface-inset py-2',
            collapsed ? 'justify-center px-0' : 'px-2.5'
          )}
          title={
            collapsed
              ? `Supabase actif · ${runsCount} trajets · ${ordersCount} cmd`
              : undefined
          }
        >
          <span className="status-dot h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-950" />
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium tracking-tight text-zinc-900">
                Supabase actif
              </p>
              <p className="truncate text-[10px] text-zinc-500 tabular-nums">
                {runsCount.toLocaleString('fr-FR')} trajets ·{' '}
                {ordersCount.toLocaleString('fr-FR')} cmd
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
