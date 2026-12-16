import { useMemo, useState } from 'react';
import { Pencil, Search, Trash2, X } from 'lucide-react';
import type { Livraison } from '../types/database';
import {
  formatCurrency,
  formatNumber,
  parseFrenchDate,
} from '../lib/analytics';
import { isInPeriod, normalizeText, type ViewFocus } from '../lib/search';
import { ListDetails, ListGroupHeader, ListRow, LoadMore } from './ui/list-row';
import { Badge } from './ui/badge';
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

interface CoursesViewProps {
  /** Search the view opens with. */
  focus: ViewFocus | null;
  livraisons: Livraison[];
  hideAmounts: boolean;
  onUpdateCourse: (
    id: number,
    changes: Partial<Omit<Livraison, 'id'>>
  ) => Promise<void>;
  onDeleteCourse: (id: number) => Promise<void>;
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

/** Most orders have neither tip nor bonus: a dash keeps the others visible. */
function displayExtra(value: number | null | undefined, hideAmounts: boolean): string {
  return value ? formatCurrency(value, hideAmounts) : '—';
}

type ExtraFilter = 'ALL' | 'TIP' | 'BONUS';

const PAGE_SIZE = 50;

export function CoursesView({
  livraisons,
  focus,
  hideAmounts,
  onUpdateCourse,
  onDeleteCourse,
}: CoursesViewProps) {
  const [query, setQuery] = useState(focus?.query ?? '');
  const [period, setPeriod] = useState(focus?.period ?? null);
  const [extraFilter, setExtraFilter] = useState<ExtraFilter>('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCourse, setSelectedCourse] = useState<Livraison | null>(null);
  const [dialogMode, setDialogMode] = useState<'edit' | 'delete'>('edit');
  const [form, setForm] = useState<CourseFormValues>(EMPTY_FORM);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredCourses = useMemo(() => {
    const search = normalizeText(query);
    return livraisons
      .filter((course) => {
        if (extraFilter === 'TIP' && !course['Pourboire (€)']) return false;
        if (extraFilter === 'BONUS' && !course['Prime (€)']) return false;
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
  }, [livraisons, query, period, extraFilter]);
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
    { label: 'Distance calculée', value: displayDistance(course['Distance calculée (km)']) },
    ...(course['Pourboire (€)']
      ? [{ label: 'Pourboire', value: displayMoney(course['Pourboire (€)'], hideAmounts) }]
      : []),
    ...(course['Prime (€)']
      ? [{ label: 'Prime', value: displayMoney(course['Prime (€)'], hideAmounts) }]
      : []),
  ];

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <CardTitle>Courses ({filteredCourses.length})</CardTitle>
              {period && (
                <button
                  type="button"
                  onClick={() => setPeriod(null)}
                  aria-label={`Retirer le filtre ${period.label}`}
                  className="mt-2 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-3 text-xs text-[var(--ink)]"
                >
                  {period.label}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={extraFilter}
            onValueChange={(value) => {
              setExtraFilter(value as ExtraFilter);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filtrer les courses">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Toutes</SelectItem>
              <SelectItem value="TIP">Pourboires</SelectItem>
              <SelectItem value="BONUS">Primes</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative min-w-0 sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Code, restaurant, adresse…"
              type="search"
              enterKeyHint="search"
              aria-label="Rechercher une course"
              className="w-full pl-8"
            />
          </div>
          </div>
        </CardHeader>

        <CardContent className="p-0 sm:p-0 xl:hidden">
          {visibleDays.map((day) => (
            <section key={day.date}>
              <ListGroupHeader
                label={
                  parseFrenchDate(day.date)?.toLocaleDateString('fr-FR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }) ?? day.date
                }
              />
              {day.courses.map((course) => (
                <ListRow
                  key={course.id}
                  title={course.Restaurant?.trim() || 'Course sans restaurant'}
                  meta={`${displayText(course['Code Course'])} · ${displayText(course.Type)}`}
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
                <TableHead className="pl-5">Date</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Restaurant</TableHead>
                <TableHead>Livraison</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Gain</TableHead>
                <TableHead className="text-right">Pourboire</TableHead>
                <TableHead className="text-right">Prime</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">Calculée</TableHead>
                <TableHead className="pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleCourses.map((course) => {
                const grouped = course['Gain affiché (€)'] !== course['Gain réel (€)'];
                const name = course['Code Course']?.trim() || course.id;
                return (
                  <TableRow key={course.id}>
                    <TableCell className="whitespace-nowrap pl-5 text-zinc-800 tabular-nums">
                      {course.Date}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      <p className="text-zinc-800">{displayText(course['Code Course'])}</p>
                      <p className="text-2xs text-[var(--muted)]">#{course.id}</p>
                    </TableCell>
                    <TableCell className="min-w-[150px] max-w-[240px] whitespace-normal">
                      <p className="font-medium text-zinc-950">{displayText(course.Restaurant)}</p>
                      <p className="text-2xs text-[var(--muted)]">
                        {displayText(course['Adresse restaurant'])}
                      </p>
                    </TableCell>
                    <TableCell className="min-w-[140px] max-w-[240px] whitespace-normal text-zinc-600">
                      {displayText(course['Adresse livraison'])}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{displayText(course.Type)}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      <p className="font-semibold text-zinc-950">
                        {displayMoney(course['Gain réel (€)'], hideAmounts)}
                      </p>
                      {grouped && (
                        <p className="text-2xs text-[var(--muted)]">
                          affiché {displayMoney(course['Gain affiché (€)'], hideAmounts)}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                      {displayExtra(course['Pourboire (€)'], hideAmounts)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                      {displayExtra(course['Prime (€)'], hideAmounts)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      <p className="text-zinc-800">
                        {displayDistance(course['Distance réelle (km)'])}
                      </p>
                      {course['Distance affichée (km)'] !== course['Distance réelle (km)'] && (
                        <p className="text-2xs text-[var(--muted)]">
                          affichée {displayDistance(course['Distance affichée (km)'])}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                      {displayDistance(course['Distance calculée (km)'])}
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
                          className="text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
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
              {filteredCourses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="py-8 text-center text-[var(--muted)]">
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
    </>
  );
}
