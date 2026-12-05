import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  LayoutDashboard,
  MapPin,
  Search,
  Store,
} from 'lucide-react';
import type { DeliveryRun, NavTab } from '../types/database';
import { formatCurrency } from '../lib/analytics';
import { Dialog, DialogContent } from './ui/dialog';
import { Badge } from './ui/badge';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: NavTab) => void;
  runs: DeliveryRun[];
}

export function CommandPalette({
  open,
  onClose,
  onSelectTab,
  runs,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Vue générale', icon: LayoutDashboard },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'planning', label: 'Planning', icon: CalendarClock },
    { id: 'restaurants', label: 'Restaurants', icon: Store },
    { id: 'map', label: 'Carte', icon: MapPin },
  ];

  const matchingRuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return runs
      .filter(
        (r) =>
          r.restaurants.some((name) => name.toLowerCase().includes(q)) ||
          r.codes.some((code) => code.toLowerCase().includes(q)) ||
          r.date.includes(q)
      )
      .slice(0, 6);
  }, [runs, query]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="p-0 overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-zinc-950/[0.06] px-4 py-3.5">
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Aller à une vue ou chercher un restaurant, code, date..."
            className="w-full text-sm tracking-tight text-zinc-900 placeholder:text-zinc-400 outline-none bg-transparent"
          />
          <kbd className="rounded-md border border-zinc-950/8 bg-zinc-50 px-1.5 py-0.5 text-[10px] text-zinc-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {navItems
            .filter((n) => n.label.toLowerCase().includes(query.toLowerCase()))
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onSelectTab(item.id);
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-950/[0.05] hover:text-zinc-950 transition-colors cursor-pointer"
                >
                  <Icon className="h-3.5 w-3.5 text-zinc-400" />
                  {item.label}
                </button>
              );
            })}

          {matchingRuns.length > 0 && (
            <div className="pt-2 mt-2 border-t border-zinc-950/[0.06]">
              <p className="px-3 pb-1 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                Trajets correspondants
              </p>
              {matchingRuns.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-md px-3 py-2 text-xs hover:bg-zinc-50"
                >
                  <div className="min-w-0 pr-3">
                    <p className="font-medium text-zinc-900 truncate">
                      {r.restaurants.join(' + ')}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {r.date} · {r.codes.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="secondary">{r.type}</Badge>
                    <span className="font-semibold text-zinc-950 tabular-nums">
                      {formatCurrency(r.gainReal)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
