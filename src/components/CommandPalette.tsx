import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { DeliveryRun, NavTab } from '../types/database';
import { formatCurrency } from '../lib/analytics';
import { Dialog, DialogContent } from './ui/dialog';
import { Badge } from './ui/badge';
import { GeometricMark, type GeometricMarkIcon } from './ui/geometric-mark';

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

  const navItems: { id: NavTab; label: string; icon: GeometricMarkIcon }[] = [
    { id: 'dashboard', label: 'Vue générale', icon: 'dashboard' },
    { id: 'analytics', label: 'Analytics', icon: 'analytics' },
    { id: 'planning', label: 'Planning', icon: 'planning' },
    { id: 'courses', label: 'Courses', icon: 'courses' },
    { id: 'restaurants', label: 'Restaurants', icon: 'restaurants' },
    { id: 'map', label: 'Carte', icon: 'map' },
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
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onSelectTab(item.id);
                    onClose();
                  }}
                  className="group flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--accent-hot-soft)] hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-hot)] group-focus-visible:text-zinc-950 cursor-pointer"
                >
                  <GeometricMark
                    icon={item.icon}
                    className="text-zinc-400 transition-colors group-hover:text-[var(--accent-hot)] group-focus-visible:text-[var(--accent-hot)]"
                  />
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
                  className="flex items-center justify-between rounded-lg px-3 py-2 text-xs"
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
