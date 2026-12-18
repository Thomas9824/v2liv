import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, CornerDownLeft, Search, X } from 'lucide-react';
import type { DeliveryRun, NavTab, PlanningEntry } from '../types/database';
import {
  aggregateRestaurants,
  buildPeriodSummaries,
  formatCurrency,
  formatNumber,
  splitPlanningByDate,
} from '../lib/analytics';
import {
  buildStats,
  dayPeriod,
  findAddresses,
  findStats,
  findUpcomingShifts,
  getTotals,
  isInPeriod,
  matchRun,
  normalizeText,
  parseQuery,
  shiftPeriod,
  type Period,
  type PeriodTotals,
  type SearchMetric,
  type StatUnit,
} from '../lib/search';
import { cn } from '../lib/utils';
import { ANALYTICS_SECTIONS, openSection, type AnalyticsSection } from './analytics/sections';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { GeometricMark, type GeometricMarkIcon } from './ui/geometric-mark';

export interface PaletteAction {
  id: string;
  label: string;
  keywords?: string;
  icon: GeometricMarkIcon;
  /** Only shown once searched for. */
  searchOnly?: boolean;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: NavTab) => void;
  /** Opens a view already filtered. */
  onFocusView: (tab: NavTab, query: string, period?: Period | null) => void;
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  actions: PaletteAction[];
  hideAmounts: boolean;
}

interface Option {
  id: string;
  title: string;
  meta?: string;
  value?: string;
  icon: GeometricMarkIcon;
  /** Continues the search instead of leaving it. */
  query?: string;
  onSelect?: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; keywords: string; icon: GeometricMarkIcon }[] = [
  { id: 'dashboard', label: 'Accueil', keywords: 'vue generale tableau de bord semaine', icon: 'dashboard' },
  { id: 'planning', label: 'Planning', keywords: 'shift creneau heures', icon: 'planning' },
  { id: 'courses', label: 'Courses', keywords: 'commandes livraisons historique', icon: 'courses' },
  { id: 'analytics', label: 'Analyse', keywords: 'analytics stats statistiques records', icon: 'analytics' },
  { id: 'net', label: 'Net et frais', keywords: 'urssaf cotisations impots simulation salaire declaration reparation acre', icon: 'net' },
  { id: 'restaurants', label: 'Restaurants', keywords: 'restos', icon: 'restaurants' },
  { id: 'map', label: 'Carte', keywords: 'adresses plan map', icon: 'map' },
  { id: 'settings', label: 'Réglages', keywords: 'parametres theme palette couleurs compte deconnexion regime statut declaration urssaf', icon: 'settings' },
];

const SUGGESTIONS = [
  'Aujourd’hui',
  'Hier',
  'Cette semaine',
  'Semaine dernière',
  'Ce mois',
  'Pourboires',
  'Meilleur jour',
  'Plus creux',
];

const METRIC_LABELS: Record<SearchMetric, string> = {
  total: 'Revenu',
  hourlyRate: 'Taux horaire',
  hours: 'Heures',
  orders: 'Commandes',
  distance: 'Distance',
  tips: 'Pourboires',
  bonuses: 'Primes',
  euroPerKm: 'Gain par km',
};
const METRIC_UNITS: Record<SearchMetric, StatUnit> = {
  total: 'money',
  hourlyRate: 'rate',
  hours: 'hours',
  orders: 'orders',
  distance: 'distance',
  tips: 'money',
  bonuses: 'money',
  euroPerKm: 'perKm',
};
/** Figures that need the planning: they mean nothing for a single restaurant. */
const SHIFT_METRICS: SearchMetric[] = ['hours', 'hourlyRate'];

function formatValue(value: number, unit: StatUnit, hideAmounts: boolean): string {
  switch (unit) {
    case 'money':
      return formatCurrency(value, hideAmounts);
    case 'rate':
      return hideAmounts ? '•• €/h' : `${formatNumber(value, 2)} €/h`;
    case 'perKm':
      return hideAmounts ? '•• €/km' : `${formatNumber(value, 2)} €/km`;
    case 'hours':
      return `${formatNumber(value, 1)} h`;
    case 'distance':
      return `${formatNumber(value, 1)} km`;
    case 'perHour':
      return `${formatNumber(value, 1)} cmd/h`;
    case 'orders':
      return `${value.toLocaleString('fr-FR')} cmd`;
  }
}

/** Where a figure is shown in detail. */
function getStatSection(id: string): AnalyticsSection {
  if (/^(shift|best-service|worst-service)/.test(id)) return 'creneaux';
  if (/^(tips|bonuses)/.test(id)) return 'pourboires';
  if (/^(per-run|per-km)/.test(id)) return 'trajets';
  if (/^(weekday|rate$)/.test(id)) return 'evolution';
  return 'resume';
}

export function CommandPalette(props: CommandPaletteProps) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="inset-x-3 bottom-auto top-[max(0.75rem,env(safe-area-inset-top))] w-auto overflow-hidden rounded-2xl pb-0 sm:top-[12%] sm:w-full sm:max-w-xl sm:translate-y-0">
        <DialogTitle className="sr-only">Recherche</DialogTitle>
        <DialogDescription className="sr-only">
          Cherchez une date, une statistique, un restaurant ou une adresse. Les flèches
          choisissent un résultat, Entrée l’ouvre.
        </DialogDescription>
        <SearchPanel {...props} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted with the dialog: nothing is computed while the search is closed. */
function SearchPanel({
  onClose,
  onSelectTab,
  onFocusView,
  runs,
  planning,
  actions,
  hideAmounts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const realized = useMemo(() => splitPlanningByDate(planning).realized, [planning]);
  const stats = useMemo(() => buildStats(runs, realized), [runs, realized]);

  const search = (text: string) => {
    setQuery(text);
    setActiveIndex(0);
    scrollRef.current?.scrollTo({ top: 0 });
    inputRef.current?.focus();
  };

  const { answer, groups } = useMemo(() => {
    const text = normalizeText(query);
    const { period, metric, words } = parseQuery(query);
    const money = (value: number) => formatCurrency(value, hideAmounts);

    const matches = (label: string, keywords = '') => {
      const haystack = normalizeText(`${label} ${keywords}`).split(' ');
      return text.split(' ').every((word) => haystack.some((other) => other.startsWith(word)));
    };
    const commands: { label: string; options: Option[] }[] = [
      {
        label: 'Aller à',
        options: [
          ...NAV_ITEMS.filter((item) => !text || matches(item.label, item.keywords)).map(
            (item) => ({
              id: `tab-${item.id}`,
              title: item.label,
              icon: item.icon,
              onSelect: () => onSelectTab(item.id),
            })
          ),
          ...ANALYTICS_SECTIONS.filter(
            ({ id, label }) => text && id !== 'resume' && matches(label, 'analytics')
          ).map(({ id, label }) => ({
            id: `section-${id}`,
            title: label,
            meta: 'Analyse',
            icon: 'analytics' as const,
            onSelect: () => openSection(id),
          })),
        ],
      },
      {
        label: 'Actions',
        options: actions
          .filter((action) => (text ? matches(action.label, action.keywords) : !action.searchOnly))
          .map((action) => ({ ...action, id: `action-${action.id}`, title: action.label })),
      },
    ];
    if (!text) return { answer: null, groups: commands };

    const inPeriod = period ? runs.filter((run) => isInPeriod(run.parsedDate, period)) : runs;
    const found = words.length > 0 ? inPeriod.filter((run) => matchRun(run, words)) : inPeriod;
    const results: { label: string; options: Option[] }[] = [];
    let answer: Answer | null = null;

    if (period) {
      const totals = getTotals(found, words.length > 0 ? [] : realized);
      const upcoming =
        found.length === 0 && words.length === 0
          ? findUpcomingShifts(planning).filter(({ date }) => isInPeriod(date, period))
          : [];
      answer = {
        period,
        metric: metric && words.length > 0 && SHIFT_METRICS.includes(metric) ? null : metric,
        subject: words.join(' '),
        totals,
        plannedHours: upcoming.reduce((sum, shift) => sum + shift.hours, 0),
      };
      const options: Option[] = [];
      if (found.length > 0) {
        options.push({
          id: 'open-period',
          title: 'Voir les courses',
          meta: period.label,
          value: `${totals.orders} cmd`,
          icon: 'courses',
          onSelect: () => onFocusView('courses', words.join(' '), period),
        });
      }
      if (period.kind !== 'day' && words.length === 0 && found.length > 0) {
        const dates = new Set(found.map((run) => run.date));
        const days = buildPeriodSummaries(
          found,
          realized.filter((shift) => dates.has(shift.Date)),
          'day'
        );
        if (days.length > 1) {
          const read = (day: (typeof days)[number]) =>
            metric === 'tips' ? day.tips : metric === 'bonuses' ? day.bonuses : day.totalPay;
          const best = days.reduce((a, b) => (read(b) > read(a) ? b : a));
          if (read(best) > 0) {
            options.push({
              id: 'best-in-period',
              title: 'Meilleure journée de la période',
              meta: best.subLabel,
              value: money(read(best)),
              icon: 'analytics',
              query: dayPeriod(best.startDate).query,
            });
          }
        }
      }
      results.push({ label: 'Période', options });
    } else {
      const options: Option[] = findStats(stats, query).map((stat) => ({
        id: `stat-${stat.id}`,
        title: stat.label,
        meta: stat.detail,
        value: formatValue(stat.value, stat.unit, hideAmounts),
        icon: 'analytics',
        query: stat.query,
        onSelect: stat.query ? undefined : () => openSection(getStatSection(stat.id)),
      }));
      if (metric && words.length === 0) {
        for (const label of ['cette semaine', 'ce mois']) {
          const { period: recent } = parseQuery(label);
          const totals = getTotals(
            runs.filter((run) => isInPeriod(run.parsedDate, recent!)),
            realized
          );
          options.push({
            id: `recent-${label}`,
            title: `${METRIC_LABELS[metric]} ${label}`,
            meta: recent!.label,
            value: formatValue(totals[metric], METRIC_UNITS[metric], hideAmounts),
            icon: 'time',
            query: `${METRIC_LABELS[metric]} ${label}`,
          });
        }
      }
      results.push({ label: 'Statistiques', options });

      if (/^(prochain|a venir|planning|shift)/.test(text)) {
        results.push({
          label: 'À venir',
          options: findUpcomingShifts(planning)
            .slice(0, 4)
            .map(({ date, hours }, index) => ({
              id: `shift-${index}`,
              title: dayPeriod(date).label,
              value: `${formatNumber(hours, 2)} h`,
              icon: 'planning',
              onSelect: () => onSelectTab('planning'),
            })),
        });
      }
    }

    if (words.length > 0) {
      results.push({
        label: 'Restaurants',
        options: aggregateRestaurants(found.flatMap((run) => run.orders))
          .filter(({ name }) => words.every((word) => normalizeText(name).includes(word)))
          .slice(0, 4)
          .map((restaurant) => ({
            id: `restaurant-${restaurant.name}`,
            title: restaurant.name,
            meta: `${restaurant.count} cmd · ${
              hideAmounts ? '••' : formatNumber(restaurant.avgRevenue, 2)
            } € en moyenne`,
            value: money(metric === 'tips' ? restaurant.tips : restaurant.totalRevenue),
            icon: 'restaurants',
            onSelect: () =>
              period
                ? onFocusView('courses', restaurant.name, period)
                : onFocusView('restaurants', restaurant.name),
          })),
      });
      results.push({
        label: 'Adresses',
        options: findAddresses(found, words).map((place) => ({
          id: `address-${place.address}`,
          title: place.address.replace(/, France$/i, ''),
          meta: `${place.count} livraison${place.count > 1 ? 's' : ''}`,
          value: money(place.total),
          icon: 'map',
          onSelect: () => onFocusView('map', place.address),
        })),
      });
    }
    if (words.length > 0 || period?.kind === 'day') {
      results.push({
        label: 'Trajets',
        options: found
          .filter((run) => run.orderCount > 0)
          .slice(0, words.length > 0 ? 6 : 20)
          .map((run) => ({
            id: `run-${run.id}`,
            title: run.restaurants.join(' + '),
            meta: `${period?.kind === 'day' ? '' : `${run.date} · `}${run.type} · ${run.codes.join(', ')}`,
            value: money(run.gainReal),
            icon: 'courses',
            onSelect: () => onFocusView('courses', run.codes[0].replace('#', ''), dayPeriod(run.parsedDate)),
          })),
      });
    }

    // "plann" looks for the view, "pourboires avril" for a figure.
    const namesCommand =
      !period &&
      commands.some(({ options }) =>
        options.some(
          // "Pourboires" asks for the figure before the page about it.
          ({ id, title }) => !id.startsWith('section-') && normalizeText(title).startsWith(text)
        )
      );
    return {
      answer,
      groups: (namesCommand ? [...commands, ...results] : [...results, ...commands]).filter(
        (group) => group.options.length > 0
      ),
    };
  }, [query, runs, planning, realized, stats, actions, hideAmounts, onSelectTab, onFocusView]);

  const options = groups.flatMap((group) => group.options);

  useEffect(() => {
    if (activeIndex === 0) return;
    scrollRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const select = (option: Option) => {
    if (option.query) {
      search(option.query);
      return;
    }
    onClose();
    option.onSelect?.();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (options.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + options.length) % options.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = options[activeIndex];
      if (option) select(option);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3.5">
        <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        <input
          ref={inputRef}
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={options[activeIndex] ? `palette-${activeIndex}` : undefined}
          aria-label="Rechercher une date, une statistique, un restaurant ou une adresse"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Date, stat, restaurant, adresse…"
          className="w-full min-w-0 bg-transparent text-base tracking-tight text-[var(--ink)] outline-none placeholder:text-[var(--muted)] sm:text-sm"
        />
        {query && (
          <button
            type="button"
            onClick={() => search('')}
            className="-my-2 min-h-11 shrink-0 cursor-pointer px-1 text-xs text-[var(--muted)] hover:text-[var(--ink)] sm:min-h-8"
          >
            Effacer
          </button>
        )}
        <kbd className="hidden rounded-md border border-[var(--line)] px-1.5 py-0.5 text-2xs text-[var(--muted)] sm:block">
          ESC
        </kbd>
        <DialogClose asChild>
          <Button variant="ghost" size="icon" aria-label="Fermer" className="-my-2 -mr-2 shrink-0 sm:hidden">
            <X className="h-4 w-4" />
          </Button>
        </DialogClose>
      </div>

      <div ref={scrollRef} className="max-h-[min(70dvh,34rem)] overflow-y-auto overscroll-contain p-2">
        {!query.trim() && (
          <div className="flex flex-wrap gap-1.5 px-2 pb-3 pt-1.5">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => search(suggestion)}
                className="min-h-9 cursor-pointer rounded-full border border-[var(--line)] bg-[var(--surface-raised)] px-3 text-xs text-[var(--ink)] transition-colors hover:border-[var(--muted)] sm:min-h-8"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {answer && <AnswerCard answer={answer} hideAmounts={hideAmounts} onSearch={search} />}

        <div id="palette-list" role="listbox" aria-label="Résultats">
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label} className="pb-2">
              <p className="px-3 py-1.5 text-2xs text-[var(--muted)]">{group.label}</p>
              {group.options.map((option) => {
                const index = options.indexOf(option);
                const active = index === activeIndex;
                return (
                  <div
                    key={option.id}
                    id={`palette-${index}`}
                    role="option"
                    aria-selected={active}
                    onPointerMove={() => setActiveIndex(index)}
                    onClick={() => select(option)}
                    className={cn(
                      'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 text-sm text-[var(--ink-soft)] sm:min-h-10 sm:text-[13px]',
                      active && 'bg-[var(--surface-muted)] text-[var(--ink)]'
                    )}
                  >
                    <GeometricMark
                      icon={option.icon}
                      size="md"
                      className={active ? 'text-[var(--accent-text)]' : 'text-[var(--muted)]'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{option.title}</p>
                      {option.meta && (
                        <p className="truncate text-2xs text-[var(--muted)]">{option.meta}</p>
                      )}
                    </div>
                    {option.value && (
                      <span className="shrink-0 font-medium tabular-nums text-[var(--ink)]">
                        {option.value}
                      </span>
                    )}
                    {active && (
                      <CornerDownLeft
                        aria-hidden="true"
                        className="hidden h-3.5 w-3.5 shrink-0 text-[var(--muted)] sm:block"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {options.length === 0 && !answer && (
          <div className="px-3 py-8 text-center text-xs text-[var(--muted)]">
            <p className="text-[var(--ink)]">Aucun résultat pour « {query} ».</p>
            <p className="mt-1.5">Essayez « 26 avril », « semaine 17 » ou « pourboires juin ».</p>
          </div>
        )}
      </div>
    </>
  );
}

interface Answer {
  period: Period;
  metric: SearchMetric | null;
  /** Restaurant or address the period is limited to. */
  subject: string;
  totals: PeriodTotals;
  plannedHours: number;
}

function AnswerCard({
  answer: { period, metric, subject, totals, plannedHours },
  hideAmounts,
  onSearch,
}: {
  answer: Answer;
  hideAmounts: boolean;
  onSearch: (query: string) => void;
}) {
  const headline = metric ?? 'total';
  const others = (Object.keys(METRIC_LABELS) as SearchMetric[]).filter(
    (key) =>
      key !== headline &&
      !(subject && SHIFT_METRICS.includes(key)) &&
      // Most days have neither.
      !((key === 'tips' || key === 'bonuses') && totals[key] === 0)
  );
  const keep = [metric && METRIC_LABELS[metric], subject].filter(Boolean).join(' ');
  const steps = [
    { step: -1 as const, label: 'Période précédente', Icon: ChevronLeft },
    { step: 1 as const, label: 'Période suivante', Icon: ChevronRight },
  ];

  return (
    <section
      aria-label={period.label}
      className="mx-1 mb-2 mt-1 rounded-xl border border-[var(--line)] bg-[var(--surface-raised)] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-[var(--muted)]">
            {period.label}
            {subject && ` · « ${subject} »`}
          </p>
          {totals.orders > 0 || totals.deliveryPay !== 0 ? (
            <p aria-live="polite" className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
              <span className="stat-number text-2xl font-semibold text-[var(--ink)]">
                {formatValue(totals[headline], METRIC_UNITS[headline], hideAmounts)}
              </span>
              <span className="text-xs text-[var(--muted)]">
                {subject && headline === 'total' ? 'Gains des courses' : METRIC_LABELS[headline]}
              </span>
            </p>
          ) : (
            <p aria-live="polite" className="mt-1.5 text-sm text-[var(--ink)]">
              {plannedHours > 0
                ? `${formatNumber(plannedHours, 2)} h prévues au planning`
                : 'Aucune course sur cette période'}
            </p>
          )}
        </div>
        {period.kind !== 'range' && (
          <div className="-mr-2 -mt-2 flex shrink-0">
            {steps.map(({ step, label, Icon }) => (
              <Button
                key={step}
                type="button"
                variant="ghost"
                size="icon"
                aria-label={label}
                onClick={() => onSearch(`${keep} ${shiftPeriod(period, step)!.query}`.trim())}
              >
                <Icon className="h-4 w-4" />
              </Button>
            ))}
          </div>
        )}
      </div>
      {totals.orders > 0 && (
        <dl className="mt-4 grid grid-cols-3 gap-x-3 gap-y-3 sm:grid-cols-4">
          {others.map((key) => (
            <div key={key} className="min-w-0">
              <dt className="truncate text-2xs text-[var(--muted)]">{METRIC_LABELS[key]}</dt>
              <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-[var(--ink)]">
                {formatValue(totals[key], METRIC_UNITS[key], hideAmounts)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
