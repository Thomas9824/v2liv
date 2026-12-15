import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import type { DeliveryRun, NavTab } from '../types/database';
import { formatCurrency } from '../lib/analytics';
import { cn } from '../lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Badge } from './ui/badge';
import { GeometricMark, type GeometricMarkIcon } from './ui/geometric-mark';

export interface PaletteAction {
  id: string;
  label: string;
  icon: GeometricMarkIcon;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: NavTab) => void;
  runs: DeliveryRun[];
  actions: PaletteAction[];
  hideAmounts: boolean;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: GeometricMarkIcon }[] = [
  { id: 'dashboard', label: 'Vue générale', icon: 'dashboard' },
  { id: 'planning', label: 'Planning', icon: 'planning' },
  { id: 'courses', label: 'Courses', icon: 'courses' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics' },
  { id: 'restaurants', label: 'Restaurants', icon: 'restaurants' },
  { id: 'map', label: 'Carte', icon: 'map' },
  { id: 'settings', label: 'Paramètres', icon: 'settings' },
];

export function CommandPalette({
  open,
  onClose,
  onSelectTab,
  runs,
  actions,
  hideAmounts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => setActiveIndex(0), [query, open]);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const q = query.trim().toLowerCase();

  const groups = [
    {
      label: 'Aller à',
      items: NAV_ITEMS.map((item) => ({
        ...item,
        onSelect: () => onSelectTab(item.id),
      })),
    },
    { label: 'Actions', items: actions },
  ]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.label.toLowerCase().includes(q)),
    }))
    .filter((group) => group.items.length > 0);
  const commands = groups.flatMap((group) => group.items);

  const matchingRuns = useMemo(() => {
    if (!q) return [];
    return runs
      .filter(
        (r) =>
          r.restaurants.some((name) => name.toLowerCase().includes(q)) ||
          r.codes.some((code) => code.toLowerCase().includes(q)) ||
          r.date.includes(q)
      )
      .slice(0, 6);
  }, [runs, q]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (commands.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % commands.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + commands.length) % commands.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onClose();
      commands[activeIndex]?.onSelect();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[calc(100vw-1.5rem)] overflow-hidden p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Recherche et commandes</DialogTitle>
        <DialogDescription className="sr-only">
          Utilisez les flèches pour choisir une commande et Entrée pour la lancer.
        </DialogDescription>
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={
              commands[activeIndex] ? `palette-${commands[activeIndex].id}` : undefined
            }
            aria-label="Rechercher une vue, une action ou un trajet"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Vue, action, restaurant, code, date…"
            className="w-full bg-transparent text-base tracking-tight text-[var(--ink)] outline-none placeholder:text-[var(--muted)] sm:text-sm"
          />
          <kbd className="rounded-md border border-[var(--line)] px-1.5 py-0.5 text-[11px] text-[var(--muted)]">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
          <div id="palette-list" role="listbox" aria-label="Commandes">
            {groups.map((group) => (
              <div key={group.label} role="group" aria-label={group.label} className="pb-2">
                <p className="px-3 py-1.5 text-[11px] text-[var(--muted)]">{group.label}</p>
                {group.items.map((item) => {
                  const index = commands.findIndex((command) => command.id === item.id);
                  const active = index === activeIndex;
                  return (
                    <div
                      key={item.id}
                      id={`palette-${item.id}`}
                      role="option"
                      aria-selected={active}
                      onPointerMove={() => setActiveIndex(index)}
                      onClick={() => {
                        onClose();
                        item.onSelect();
                      }}
                      className={cn(
                        'flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-[var(--ink-soft)]',
                        active && 'bg-[var(--accent-hot-soft)] text-[var(--ink)]'
                      )}
                    >
                      <GeometricMark
                        icon={item.icon}
                        size="md"
                        className={active ? 'text-[var(--accent-hot)]' : 'text-[var(--muted)]'}
                      />
                      {item.label}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {matchingRuns.length > 0 && (
            <div>
              <p className="px-3 py-1.5 text-[11px] text-[var(--muted)]">Trajets</p>
              {matchingRuns.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-medium text-zinc-900">
                      {r.restaurants.join(' + ')}
                    </p>
                    <p className="truncate text-[11px] text-[var(--muted)]">
                      {r.date} · {r.codes.join(', ')}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="secondary">{r.type}</Badge>
                    <span className="font-semibold tabular-nums text-zinc-950">
                      {formatCurrency(r.gainReal, hideAmounts)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {commands.length === 0 && matchingRuns.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-[var(--muted)]">
              Aucun résultat pour « {query} ».
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
