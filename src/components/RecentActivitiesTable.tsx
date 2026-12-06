import { useMemo, useState } from 'react';
import { Filter, Search } from 'lucide-react';
import type { Livraison } from '../types/database';
import { formatCurrency, formatNumber } from '../lib/analytics';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { GeometricMark } from './ui/geometric-mark';

interface RecentActivitiesTableProps {
  livraisons: Livraison[];
  hideAmounts: boolean;
}

export function RecentActivitiesTable({
  livraisons,
  hideAmounts,
}: RecentActivitiesTableProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return livraisons
      .filter((l) => {
        if (typeFilter !== 'ALL' && (l.Type ?? 'Autre') !== typeFilter) {
          return false;
        }
        if (!q) return true;
        return (
          (l.Restaurant ?? '').toLowerCase().includes(q) ||
          (l['Code Course'] ?? '').toLowerCase().includes(q) ||
          (l.Date ?? '').includes(q)
        );
      })
      .slice(0, 12);
  }, [livraisons, query, typeFilter]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-[15px] font-semibold text-slate-900">
          Activités Récentes
        </h2>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher resto, code..."
              className="w-48 rounded-xl border border-slate-200/90 bg-slate-50/60 py-1.5 pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 outline-none transition-colors focus:border-[var(--accent-hot)] focus:bg-white"
            />
          </div>

          <div className="relative flex items-center">
            <Filter className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger
                aria-label="Filtrer par type"
                className="w-36 pl-8"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tous types</SelectItem>
                <SelectItem value="Simple">Simple</SelectItem>
                <SelectItem value="Double">Double</SelectItem>
                <SelectItem value="Triple">Triple</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
              <th className="py-2.5 pr-3 w-8"></th>
              <th className="py-2.5 px-2">Course / Restaurant</th>
              <th className="py-2.5 px-2">Date</th>
              <th className="py-2.5 px-2">Type</th>
              <th className="py-2.5 px-2 text-right">Distance</th>
              <th className="py-2.5 px-2 text-right">Gain réel</th>
              <th className="py-2.5 pl-2 text-right">Rentabilité</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100/80 text-xs">
            {filtered.map((item) => {
              const gain = Number(item['Gain réel (€)'] ?? 0);
              const dist = Number(item['Distance réelle (km)'] ?? 0);
              const ratio = dist > 0 ? gain / dist : 0;
              const isSelected = selectedIds.has(item.id);

              let badgeStyle = 'bg-slate-100 text-slate-600';
              let badgeDot = 'bg-slate-400';
              let badgeLabel = 'Standard';
              if (ratio >= 2.2) {
                badgeStyle = 'bg-[var(--accent-pink-soft)] text-[var(--accent-pink-ink)]';
                badgeDot = 'bg-[var(--accent-pink)]';
                badgeLabel = `${formatNumber(ratio, 2)} €/km`;
              } else if (ratio > 0 && ratio < 1.3) {
                badgeStyle = 'bg-[var(--accent-yellow-soft)] text-[var(--accent-yellow-ink)]';
                badgeDot = 'bg-[var(--accent-yellow)]';
                badgeLabel = `${formatNumber(ratio, 2)} €/km`;
              } else if (ratio > 0) {
                badgeLabel = `${formatNumber(ratio, 2)} €/km`;
              }

              return (
                <tr
                  key={item.id}
                  className={`transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-pink-soft)]'
                      : 'hover:bg-slate-50/70'
                  }`}
                >
                  <td className="py-3 pr-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[var(--accent-hot)] focus:ring-[var(--accent-hot)]"
                    />
                  </td>
                  <td className="py-3 px-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-hot-soft)] text-[var(--accent-hot)]">
                        <GeometricMark icon="restaurants" size="sm" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate max-w-[180px]">
                          {item.Restaurant || 'Restaurant inconnu'}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {item['Code Course'] || `#${item.id}`}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-2 text-slate-500 tabular-nums whitespace-nowrap">
                    {item.Date}
                  </td>
                  <td className="py-3 px-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {item.Type || 'Simple'}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-right text-slate-600 tabular-nums">
                    {formatNumber(dist, 2)} km
                  </td>
                  <td className="py-3 px-2 text-right font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(gain, hideAmounts)}
                  </td>
                  <td className="py-3 pl-2 text-right">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${badgeStyle}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${badgeDot}`} />
                      {badgeLabel}
                    </span>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  Aucune course trouvée pour cette recherche.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
