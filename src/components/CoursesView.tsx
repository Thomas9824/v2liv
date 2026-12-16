import { Fragment, useMemo, useState } from 'react';
import { Download, Pencil, Search, Trash2, X } from 'lucide-react';
import type { Livraison } from '../types/database';
import {
  formatCurrency,
  formatNumber,
  getDayKey,
  parseFrenchDate,
} from '../lib/analytics';
import { formatLongDay, splitAddress } from '../lib/display';
import { useRouteParam } from '../lib/navigation';
import { parsePeriod, splitAddresses } from '../lib/route';
import { isInPeriod, normalizeText } from '../lib/search';
import { InitialsTile, ListDetails, ListGroupHeader, ListRow, LoadMore } from './ui/list-row';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { Input } from './ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { Money } from './ui/money';
import { Overview } from './ui/overview';
import { PayExtras } from './PayExtras';

interface CoursesViewProps {
  livraisons: Livraison[];
  hideAmounts: boolean;
  onUpdateCourse: (
    id: number,
    changes: Partial<Omit<Livraison, 'id'>>
  ) => Promise<void>;
  onDeleteCourse: (id: number) => Promise<void>;
  onExport: () => void;
}

interface CourseFormValues {
  date: string;
  code: string;
  restaurant: string;
  type: string;
  gainReal: string;
  distanceReal: string;
  gainDisplayed: string;
  distanceDisplayed: string;
  deliveryAddress: string;
  restaurantAddress: string;
  distanceCalculated: string;
  tip: string;
  bonus: string;
  time: string;
}

const EMPTY_FORM: CourseFormValues = {
  date: '',
  code: '',
  restaurant: '',
  type: '',
  gainReal: '',
  distanceReal: '',
  gainDisplayed: '',
  distanceDisplayed: '',
  deliveryAddress: '',
  restaurantAddress: '',
  distanceCalculated: '',
  tip: '',
  bonus: '',
  time: '',
};

function toInputDate(date: string): string {
  const parsed = parseFrenchDate(date);
  if (!parsed) return '';
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toFrenchDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function optionalNumber(value: string): number | null {
  if (!value.trim()) return null;
  return Number(value.replace(',', '.'));
}

function displayText(value: string | null): string {
  return value?.trim() || '—';
}

function displayMoney(value: number | null | undefined, hideAmounts: boolean): string {
  return value === null || value === undefined ? '—' : formatCurrency(value, hideAmounts);
}

function displayDistance(value: number | null): string {
  return value === null ? '—' : `${formatNumber(value, 2)} km`;
}

const FILTERS = [
  { id: 'toutes', label: 'Toutes' },
  { id: 'simple', label: 'Simples' },
  { id: 'double', label: 'Doubles' },
  { id: 'triple', label: 'Triples' },
  { id: 'pourboires', label: 'Pourboires' },
  { id: 'primes', label: 'Primes' },
];
const NO_FILTER = FILTERS[0].id;

const PAGE_SIZE = 50;

/** Days drawn beside the total. */
const BAR_DAYS = 30;

export function CoursesView({
  livraisons,
  hideAmounts,
  onUpdateCourse,
  onDeleteCourse,
  onExport,
}: CoursesViewProps) {
  const [query, setQuery] = useRouteParam('q');
  const [periodText, setPeriodText] = useRouteParam('periode');
  const [place, setPlace] = useRouteParam('lieu');
  const [filter, setFilter] = useRouteParam('filtre', NO_FILTER);
  const period = useMemo(() => parsePeriod(periodText), [periodText]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCourse, setSelectedCourse] = useState<Livraison | null>(null);
  const [dialogMode, setDialogMode] = useState<'edit' | 'delete'>('edit');
  const [form, setForm] = useState<CourseFormValues>(EMPTY_FORM);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredCourses = useMemo(() => {
    const search = normalizeText(query);
    const addresses = new Set(splitAddresses(place));
    return livraisons
      .filter((course) => {
        if (filter === 'pourboires' && !course['Pourboire (€)']) return false;
        if (filter === 'primes' && !course['Prime (€)']) return false;
        if (
          ['simple', 'double', 'triple'].includes(filter) &&
          course.Type?.trim().toLowerCase() !== filter
        ) {
          return false;
        }
        if (addresses.size > 0 && !addresses.has(course['Adresse livraison']?.trim() ?? '')) {
          return false;
        }
        if (period && !isInPeriod(parseFrenchDate(course.Date), period)) return false;
        if (!search) return true;
        return [
          String(course.id),
          course.Date,
          course['Code Course'] ?? '',
          course.Restaurant ?? '',
          course.Type ?? '',
          course['Adresse livraison'] ?? '',
          course['Adresse restaurant'] ?? '',
        ].some((value) => normalizeText(value).includes(search));
      })
      .slice()
      .sort((a, b) => {
        const dateA = parseFrenchDate(a.Date)?.getTime() ?? 0;
        const dateB = parseFrenchDate(b.Date)?.getTime() ?? 0;
        return dateB - dateA || b.id - a.id;
      });
  }, [livraisons, query, period, place, filter]);
  const chips = [
    ...(period ? [{ label: period.label, clear: setPeriodText }] : []),
    ...(place ? [{ label: splitAddresses(place)[0], clear: setPlace }] : []),
  ];
  const totals = useMemo(() => {
    const gainByDate = new Map<string, number>();
    const countByDate = new Map<string, number>();
    let gain = 0;
    let distance = 0;
    let tips = 0;
    let tipped = 0;
    for (const course of filteredCourses) {
      const courseGain = course['Gain réel (€)'] ?? 0;
      gain += courseGain;
      distance += course['Distance réelle (km)'] ?? 0;
      tips += course['Pourboire (€)'] ?? 0;
      if (course['Pourboire (€)']) tipped += 1;
      gainByDate.set(course.Date, (gainByDate.get(course.Date) ?? 0) + courseGain);
      countByDate.set(course.Date, (countByDate.get(course.Date) ?? 0) + 1);
    }
    return { gain, distance, tips, tipped, gainByDate, countByDate };
  }, [filteredCourses]);
  // An older column, empty in recent imports: it only takes room when it holds something.
  const hasCalculated = livraisons.some((course) => course['Distance calculée (km)'] !== null);
  const visibleCourses = filteredCourses.slice(0, visibleCount);
  const visibleDays: { date: string; courses: Livraison[] }[] = [];
  for (const course of visibleCourses) {
    const last = visibleDays[visibleDays.length - 1];
    if (last?.date === course.Date) last.courses.push(course);
    else visibleDays.push({ date: course.Date, courses: [course] });
  }

  const updateFormField = (field: keyof CourseFormValues, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const openEditDialog = (course: Livraison) => {
    setDialogMode('edit');
    setSelectedCourse(course);
    setDialogError(null);
    setForm({
      date: toInputDate(course.Date),
      code: course['Code Course'] ?? '',
      restaurant: course.Restaurant ?? '',
      type: course.Type ?? '',
      gainReal: String(course['Gain réel (€)'] ?? ''),
      distanceReal: String(course['Distance réelle (km)'] ?? ''),
      gainDisplayed: String(course['Gain affiché (€)'] ?? ''),
      distanceDisplayed: String(course['Distance affichée (km)'] ?? ''),
      deliveryAddress: course['Adresse livraison'] ?? '',
      restaurantAddress: course['Adresse restaurant'] ?? '',
      distanceCalculated: String(course['Distance calculée (km)'] ?? ''),
      tip: String(course['Pourboire (€)'] ?? ''),
      bonus: String(course['Prime (€)'] ?? ''),
      time: course['Heure livraison'] ?? '',
    });
  };

  const openDeleteDialog = (course: Livraison) => {
    setDialogMode('delete');
    setSelectedCourse(course);
    setDialogError(null);
  };

  const closeDialog = () => {
    if (saving) return;
    setSelectedCourse(null);
    setDialogError(null);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCourse) return;
    if (!form.date) {
      setDialogError('Indiquez une date valide pour cette course.');
      return;
    }

    const numberValues = [
      form.gainReal,
      form.distanceReal,
      form.gainDisplayed,
      form.distanceDisplayed,
      form.distanceCalculated,
      form.tip,
      form.bonus,
    ];
    if (
      numberValues.some(
        (value) =>
          value.trim() !== '' &&
          !Number.isFinite(Number(value.replace(',', '.')))
      )
    ) {
      setDialogError('Vérifiez les valeurs numériques saisies.');
      return;
    }

    setSaving(true);
    setDialogError(null);
    try {
      await onUpdateCourse(selectedCourse.id, {
        Date: toFrenchDate(form.date),
        'Code Course': form.code.trim() || null,
        Restaurant: form.restaurant.trim() || null,
        Type: form.type.trim() || null,
        'Gain réel (€)': optionalNumber(form.gainReal),
        'Distance réelle (km)': optionalNumber(form.distanceReal),
        'Gain affiché (€)': optionalNumber(form.gainDisplayed),
        'Distance affichée (km)': optionalNumber(form.distanceDisplayed),
        'Adresse livraison': form.deliveryAddress.trim() || null,
        'Adresse restaurant': form.restaurantAddress.trim() || null,
        'Distance calculée (km)': optionalNumber(form.distanceCalculated),
        'Pourboire (€)': optionalNumber(form.tip),
        'Prime (€)': optionalNumber(form.bonus),
        ...('Heure livraison' in selectedCourse ? { 'Heure livraison': form.time || null } : {}),
      });
      setSelectedCourse(null);
    } catch (error) {
      setDialogError(
        error instanceof Error
          ? error.message
          : 'Impossible de modifier cette course.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedCourse) return;

    setSaving(true);
    setDialogError(null);
    try {
      await onDeleteCourse(selectedCourse.id);
      setSelectedCourse(null);
    } catch (error) {
      setDialogError(
        error instanceof Error
          ? error.message
          : 'Impossible de supprimer cette course.'
      );
    } finally {
      setSaving(false);
    }
  };

  const numberDetails = (course: Livraison) => [
    { label: 'Identifiant', value: `#${course.id}` },
    ...(course['Heure livraison']
      ? [{ label: 'Livrée à', value: course['Heure livraison'] }]
      : []),
    { label: 'Gain affiché', value: displayMoney(course['Gain affiché (€)'], hideAmounts) },
    { label: 'Distance affichée', value: displayDistance(course['Distance affichée (km)']) },
    ...(hasCalculated
      ? [{ label: 'Distance calculée', value: displayDistance(course['Distance calculée (km)']) }]
      : []),
    ...(course['Pourboire (€)']
      ? [{ label: 'Pourboire', value: displayMoney(course['Pourboire (€)'], hideAmounts) }]
      : []),
    ...(course['Prime (€)']
      ? [{ label: 'Prime', value: displayMoney(course['Prime (€)'], hideAmounts) }]
      : []),
  ];

  const getDayLabel = (text: string) => {
    const date = parseFrenchDate(text);
    return date ? formatLongDay(date) : text;
  };
  const getDayDetail = (text: string) => {
    const count = totals.countByDate.get(text) ?? 0;
    return (
      <>
        {count} course{count > 1 ? 's' : ''}
        <span className="ml-3 font-semibold text-[var(--ink)]">
          {formatCurrency(totals.gainByDate.get(text) ?? 0, hideAmounts)}
        </span>
      </>
    );
  };
  const getCourseMeta = (course: Livraison) =>
    [course['Heure livraison'], course.Type?.trim(), course['Code Course']?.trim()]
      .filter(Boolean)
      .join(' · ') || '—';

  const count = filteredCourses.length;
  // The map keeps the order of the list: latest day first.
  const dayGains = [...totals.gainByDate];
  const [bestDay, bestGain] = dayGains.reduce((best, day) => (day[1] > best[1] ? day : best), ['', 0]);
  const bestDate = parseFrenchDate(bestDay);

  return (
    <div className="stack">
      {count > 0 && (
        <Overview
          compact
          hero={{
            label: 'Gains des courses',
            value: <Money value={totals.gain} hide={hideAmounts} />,
            pills: ['Hors base horaire', `${formatNumber(totals.distance, 0)} km`],
            bars: dayGains.slice(0, BAR_DAYS).map(([, gain]) => gain).reverse(),
          }}
          tiles={[
            {
              label: 'Par course',
              value: <Money value={totals.gain / count} hide={hideAmounts} />,
              pill: `${formatNumber(totals.distance / count, 1)} km`,
            },
            {
              label: 'Pourboires',
              value: <Money value={totals.tips} hide={hideAmounts} />,
              pill: `${totals.tipped} course${totals.tipped > 1 ? 's' : ''}`,
            },
          ]}
          night={
            bestDate && dayGains.length > 1
              ? {
                  label: 'Meilleure journée',
                  value: <Money value={bestGain} hide={hideAmounts} />,
                  pills: [
                    bestDate.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }),
                    `${totals.countByDate.get(bestDay)} courses`,
                  ],
                  onOpen: () => {
                    setPeriodText(getDayKey(bestDate));
                    setVisibleCount(PAGE_SIZE);
                  },
                }
              : undefined
          }
        />
      )}
      <Card>
        <CardHeader className="gap-3 space-y-0 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <CardTitle className="tabular-nums" aria-live="polite">
              {filteredCourses.length.toLocaleString('fr-FR')} course
              {filteredCourses.length > 1 ? 's' : ''}
            </CardTitle>
            {chips.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {chips.map(({ label, clear }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      clear('');
                      setVisibleCount(PAGE_SIZE);
                    }}
                    aria-label={`Retirer le filtre ${label}`}
                    className="inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-xs font-medium text-[var(--accent-ink)]"
                  >
                    <span className="truncate">{label}</span>
                    <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1 lg:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <Input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Code, resto, adresse…"
                type="search"
                enterKeyHint="search"
                aria-label="Rechercher une course"
                className="w-full pl-9"
              />
            </div>
            <Select
              value={FILTERS.some(({ id }) => id === filter) ? filter : NO_FILTER}
              onValueChange={(value) => {
                setFilter(value);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              <SelectTrigger className="w-[116px] shrink-0 sm:w-[140px]" aria-label="Filtrer les courses">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FILTERS.map(({ id, label }) => (
                  <SelectItem key={id} value={id}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              onClick={onExport}
              disabled={livraisons.length === 0}
              title="Exporter toutes les courses en CSV"
              className="hidden md:inline-flex"
            >
              <Download className="h-4 w-4" strokeWidth={1.7} />
              CSV
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0 sm:p-0 xl:hidden">
          {visibleDays.map((day) => (
            <section key={day.date}>
              <ListGroupHeader
                label={getDayLabel(day.date)}
                detail={getDayDetail(day.date)}
              />
              {day.courses.map((course) => (
                <ListRow
                  key={course.id}
                  lead={<InitialsTile name={course.Restaurant ?? ''} />}
                  title={course.Restaurant?.trim() || 'Course sans restaurant'}
                  meta={getCourseMeta(course)}
                  value={displayMoney(course['Gain réel (€)'], hideAmounts)}
                  valueMeta={displayDistance(course['Distance réelle (km)'])}
                >
                  <ListDetails
                    items={[
                      ...numberDetails(course),
                      {
                        label: 'Adresse livraison',
                        value: displayText(course['Adresse livraison']),
                        wide: true,
                      },
                      {
                        label: 'Adresse restaurant',
                        value: displayText(course['Adresse restaurant']),
                        wide: true,
                      },
                    ]}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={() => openEditDialog(course)}
                    >
                      <Pencil className="h-4 w-4" />
                      Modifier
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex-1 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                      onClick={() => openDeleteDialog(course)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Supprimer
                    </Button>
                  </div>
                </ListRow>
              ))}
            </section>
          ))}
          {filteredCourses.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">
              Aucune course trouvée.
            </p>
          )}
        </CardContent>

        <CardContent className="hidden p-0 sm:p-0 xl:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Restaurant</TableHead>
                <TableHead>Livraison</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">Gain</TableHead>
                <TableHead className="pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleDays.map((day) => (
                <Fragment key={day.date}>
                  <tr className="group-band border-y border-[var(--line)]">
                    <th
                      scope="rowgroup"
                      colSpan={2}
                      className="px-5 py-2.5 text-left text-[13px] font-semibold text-[var(--ink)]"
                    >
                      {getDayLabel(day.date)}
                    </th>
                    <td
                      colSpan={2}
                      className="px-[var(--cell-x)] py-2.5 text-right text-[13px] tabular-nums text-[var(--muted)]"
                    >
                      {getDayDetail(day.date)}
                    </td>
                    <td />
                  </tr>
                  {day.courses.map((course) => {
                const name = course['Code Course']?.trim() || course.id;
                const address = splitAddress(course['Adresse livraison']);
                return (
                  <TableRow key={course.id}>
                    <TableCell className="w-[36%] max-w-0 pl-5" title={course['Adresse restaurant'] ?? undefined}>
                      <span className="flex items-center gap-3">
                        <InitialsTile name={course.Restaurant ?? ''} />
                        <span className="min-w-0">
                          <span className="row-title">{displayText(course.Restaurant)}</span>
                          <span className="row-meta">{getCourseMeta(course)}</span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="w-[36%] max-w-0">
                      <span className="block truncate text-sm text-[var(--ink)]">{address.street || '—'}</span>
                      {address.town && <span className="row-meta">{address.town}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-[13px] tabular-nums text-[var(--muted)]">
                      {displayDistance(course['Distance réelle (km)'])}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <span className="row-value">{displayMoney(course['Gain réel (€)'], hideAmounts)}</span>
                      <PayExtras
                        tip={course['Pourboire (€)']}
                        bonus={course['Prime (€)']}
                        hideAmounts={hideAmounts}
                      />
                    </TableCell>
                    <TableCell className="pr-4">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title="Modifier la course"
                          aria-label={`Modifier la course ${name}`}
                          onClick={() => openEditDialog(course)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                          title="Supprimer la course"
                          aria-label={`Supprimer la course ${name}`}
                          onClick={() => openDeleteDialog(course)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
                  })}
                </Fragment>
              ))}
              {filteredCourses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-[var(--muted)]">
                    Aucune course trouvée.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>

        <LoadMore
          visible={visibleCount}
          total={filteredCourses.length}
          step={PAGE_SIZE}
          noun="courses"
          onMore={() => setVisibleCount((count) => count + PAGE_SIZE)}
        />
      </Card>

      <Dialog
        open={selectedCourse !== null}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="px-4 pt-5 sm:max-w-2xl sm:px-5">
          {selectedCourse && dialogMode === 'edit' && (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <DialogTitle>Modifier la course</DialogTitle>
                <DialogDescription className="mt-1">
                  Modifiez les informations de la course #{selectedCourse.id}.
                </DialogDescription>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Date
                  <Input
                    type="date"
                    required
                    value={form.date}
                    onChange={(event) => updateFormField('date', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Code course
                  <Input
                    value={form.code}
                    onChange={(event) => updateFormField('code', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Restaurant
                  <Input
                    value={form.restaurant}
                    onChange={(event) =>
                      updateFormField('restaurant', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Type
                  <Input
                    value={form.type}
                    onChange={(event) => updateFormField('type', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Gain réel (€)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.gainReal}
                    onChange={(event) =>
                      updateFormField('gainReal', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Distance réelle (km)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.distanceReal}
                    onChange={(event) =>
                      updateFormField('distanceReal', event.target.value)
                    }
                  />
                </label>
                {'Heure livraison' in selectedCourse && (
                  <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                    Heure de livraison
                    <Input
                      type="time"
                      value={form.time}
                      onChange={(event) => updateFormField('time', event.target.value)}
                    />
                  </label>
                )}
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Dont pourboire (€)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.tip}
                    onChange={(event) => updateFormField('tip', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Dont prime (€)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.bonus}
                    onChange={(event) => updateFormField('bonus', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Gain affiché (€)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.gainDisplayed}
                    onChange={(event) =>
                      updateFormField('gainDisplayed', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                  Distance affichée (km)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.distanceDisplayed}
                    onChange={(event) =>
                      updateFormField('distanceDisplayed', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500 col-span-2">
                  Adresse de livraison
                  <Input
                    value={form.deliveryAddress}
                    onChange={(event) =>
                      updateFormField('deliveryAddress', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500 col-span-2">
                  Adresse du restaurant
                  <Input
                    value={form.restaurantAddress}
                    onChange={(event) =>
                      updateFormField('restaurantAddress', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500 col-span-2">
                  Distance calculée (km)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.distanceCalculated}
                    onChange={(event) =>
                      updateFormField('distanceCalculated', event.target.value)
                    }
                  />
                </label>
              </div>
              {dialogError && (
                <p role="alert" className="text-xs text-red-700">
                  {dialogError}
                </p>
              )}
              <DialogActions>
                <Button type="button" variant="ghost" disabled={saving} onClick={closeDialog}>
                  Annuler
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
              </DialogActions>
            </form>
          )}

          {selectedCourse && dialogMode === 'delete' && (
            <div className="space-y-4 pb-5">
              <div>
                <DialogTitle>Supprimer cette course ?</DialogTitle>
                <DialogDescription className="mt-1">
                  La course #{selectedCourse.id} (
                  {displayText(selectedCourse['Code Course'])}) sera supprimée des
                  livraisons et des totaux.
                </DialogDescription>
              </div>
              {dialogError && (
                <p role="alert" className="text-xs text-red-700">
                  {dialogError}
                </p>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={closeDialog}
                  className="h-11 sm:h-9"
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 border-red-200 text-red-700 hover:bg-red-50 sm:h-9"
                  disabled={saving}
                  onClick={handleDelete}
                >
                  {saving ? 'Suppression…' : 'Supprimer la course'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
