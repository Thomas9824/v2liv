import { useMemo, useState } from 'react';
import { Pencil, Search, Trash2 } from 'lucide-react';
import type { Livraison } from '../types/database';
import {
  formatCurrency,
  formatNumber,
  parseFrenchDate,
} from '../lib/analytics';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  Dialog,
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
  hideAmounts,
  onUpdateCourse,
  onDeleteCourse,
}: CoursesViewProps) {
  const [query, setQuery] = useState('');
  const [extraFilter, setExtraFilter] = useState<ExtraFilter>('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCourse, setSelectedCourse] = useState<Livraison | null>(null);
  const [dialogMode, setDialogMode] = useState<'edit' | 'delete'>('edit');
  const [form, setForm] = useState<CourseFormValues>(EMPTY_FORM);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredCourses = useMemo(() => {
    const search = query.trim().toLowerCase();
    return livraisons
      .filter((course) => {
        if (extraFilter === 'TIP' && !course['Pourboire (€)']) return false;
        if (extraFilter === 'BONUS' && !course['Prime (€)']) return false;
        if (!search) return true;
        return [
          String(course.id),
          course.Date,
          course['Code Course'] ?? '',
          course.Restaurant ?? '',
          course.Type ?? '',
          course['Adresse livraison'] ?? '',
          course['Adresse restaurant'] ?? '',
        ].some((value) => value.toLowerCase().includes(search));
      })
      .slice()
      .sort((a, b) => {
        const dateA = parseFrenchDate(a.Date)?.getTime() ?? 0;
        const dateB = parseFrenchDate(b.Date)?.getTime() ?? 0;
        return dateB - dateA || b.id - a.id;
      });
  }, [livraisons, query, extraFilter]);
  const visibleCourses = filteredCourses.slice(0, visibleCount);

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
    { label: 'Gain réel', value: displayMoney(course['Gain réel (€)'], hideAmounts) },
    { label: 'Distance réelle', value: displayDistance(course['Distance réelle (km)']) },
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
              placeholder="Code, restaurant, adresse..."
              aria-label="Rechercher une course"
              className="w-full pl-8"
            />
          </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-2 p-3 xl:hidden">
          {visibleCourses.map((course) => (
            <article
              key={course.id}
              className="surface-inset min-w-0 rounded-lg p-3"
            >
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-zinc-950">
                    {displayText(course.Restaurant) === '—'
                      ? 'Course sans restaurant'
                      : displayText(course.Restaurant)}
                  </p>
                  <p className="mt-0.5 break-words text-[11px] text-zinc-500">
                    #{course.id} · {course.Date} · {displayText(course['Code Course'])}
                  </p>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  {displayText(course.Type)}
                </Badge>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-zinc-950/[0.07] pt-2.5 text-[11px] tabular-nums">
                {numberDetails(course).map((detail) => (
                  <div key={detail.label} className="min-w-0">
                    <p className="text-zinc-400">{detail.label}</p>
                    <p className="mt-0.5 truncate font-medium text-zinc-800">
                      {detail.value}
                    </p>
                  </div>
                ))}
                <div className="col-span-2 min-w-0">
                  <p className="text-zinc-400">Adresse livraison</p>
                  <p className="mt-0.5 break-words text-zinc-800">
                    {displayText(course['Adresse livraison'])}
                  </p>
                </div>
                <div className="col-span-2 min-w-0">
                  <p className="text-zinc-400">Adresse restaurant</p>
                  <p className="mt-0.5 break-words text-zinc-800">
                    {displayText(course['Adresse restaurant'])}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex gap-2 border-t border-zinc-950/[0.07] pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 flex-1"
                  onClick={() => openEditDialog(course)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Modifier
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 flex-1 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                  onClick={() => openDeleteDialog(course)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Supprimer
                </Button>
              </div>
            </article>
          ))}
          {filteredCourses.length === 0 && (
            <p className="py-8 text-center text-xs text-zinc-400">
              Aucune course trouvée.
            </p>
          )}
        </CardContent>

        <CardContent className="hidden p-0 xl:block">
          <Table className="min-w-[1420px]">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-20 bg-[var(--surface)] pl-4">
                  Actions
                </TableHead>
                <TableHead className="pl-5">ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Code course</TableHead>
                <TableHead>Restaurant</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Gain réel</TableHead>
                <TableHead className="text-right">Pourboire</TableHead>
                <TableHead className="text-right">Prime</TableHead>
                <TableHead className="text-right">Distance réelle</TableHead>
                <TableHead className="text-right">Gain affiché</TableHead>
                <TableHead className="text-right">Distance affichée</TableHead>
                <TableHead>Adresse livraison</TableHead>
                <TableHead>Adresse restaurant</TableHead>
                <TableHead className="text-right">Distance calculée</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleCourses.map((course) => (
                <TableRow key={course.id}>
                  <TableCell className="sticky left-0 z-10 bg-[var(--surface)] pl-4">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="Modifier la course"
                        aria-label={`Modifier la course ${course['Code Course']?.trim() || course.id}`}
                        onClick={() => openEditDialog(course)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                        title="Supprimer la course"
                        aria-label={`Supprimer la course ${course['Code Course']?.trim() || course.id}`}
                        onClick={() => openDeleteDialog(course)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell className="pl-5 text-zinc-500 tabular-nums">
                    {course.id}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-zinc-800 tabular-nums">
                    {course.Date}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-zinc-600">
                    {displayText(course['Code Course'])}
                  </TableCell>
                  <TableCell className="max-w-[200px] whitespace-normal break-words font-medium text-zinc-950">
                    {displayText(course.Restaurant)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{displayText(course.Type)}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-700 tabular-nums">
                    {displayMoney(course['Gain réel (€)'], hideAmounts)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                    {displayExtra(course['Pourboire (€)'], hideAmounts)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                    {displayExtra(course['Prime (€)'], hideAmounts)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                    {displayDistance(course['Distance réelle (km)'])}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                    {displayMoney(course['Gain affiché (€)'], hideAmounts)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                    {displayDistance(course['Distance affichée (km)'])}
                  </TableCell>
                  <TableCell className="max-w-[220px] whitespace-normal break-words text-zinc-600">
                    {displayText(course['Adresse livraison'])}
                  </TableCell>
                  <TableCell className="max-w-[220px] whitespace-normal break-words text-zinc-600">
                    {displayText(course['Adresse restaurant'])}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-zinc-600 tabular-nums">
                    {displayDistance(course['Distance calculée (km)'])}
                  </TableCell>
                </TableRow>
              ))}
              {filteredCourses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={13} className="py-8 text-center text-zinc-400">
                    Aucune course trouvée.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>

        {filteredCourses.length > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-[var(--line)] px-5 py-4 text-xs text-[var(--muted)] sm:flex-row">
            <p className="tabular-nums" aria-live="polite">
              {visibleCourses.length.toLocaleString('fr-FR')} sur{' '}
              {filteredCourses.length.toLocaleString('fr-FR')} courses affichées
            </p>
            {visibleCourses.length < filteredCourses.length && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                Afficher {Math.min(PAGE_SIZE, filteredCourses.length - visibleCourses.length)} de plus
              </Button>
            )}
          </div>
        )}
      </Card>

      <Dialog
        open={selectedCourse !== null}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="left-3 right-3 top-1/2 max-h-[calc(100dvh-2rem)] w-auto max-w-none translate-x-0 -translate-y-1/2 overflow-y-auto p-4 sm:left-[50%] sm:right-auto sm:w-full sm:max-w-2xl sm:-translate-x-1/2 sm:p-5">
          {selectedCourse && dialogMode === 'edit' && (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <DialogTitle>Modifier la course</DialogTitle>
                <DialogDescription className="mt-1">
                  Modifiez les informations de la course #{selectedCourse.id}.
                </DialogDescription>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
                  Date
                  <Input
                    type="date"
                    required
                    value={form.date}
                    onChange={(event) => updateFormField('date', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
                  Code course
                  <Input
                    value={form.code}
                    onChange={(event) => updateFormField('code', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
                  Restaurant
                  <Input
                    value={form.restaurant}
                    onChange={(event) =>
                      updateFormField('restaurant', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
                  Type
                  <Input
                    value={form.type}
                    onChange={(event) => updateFormField('type', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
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
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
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
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
                  Dont pourboire (€)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.tip}
                    onChange={(event) => updateFormField('tip', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
                  Dont prime (€)
                  <Input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.bonus}
                    onChange={(event) => updateFormField('bonus', event.target.value)}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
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
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500">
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
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500 sm:col-span-2">
                  Adresse de livraison
                  <Input
                    value={form.deliveryAddress}
                    onChange={(event) =>
                      updateFormField('deliveryAddress', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500 sm:col-span-2">
                  Adresse du restaurant
                  <Input
                    value={form.restaurantAddress}
                    onChange={(event) =>
                      updateFormField('restaurantAddress', event.target.value)
                    }
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-[11px] text-zinc-500 sm:col-span-2">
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
                <Button type="submit" disabled={saving} className="h-11 sm:h-9">
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
              </div>
            </form>
          )}

          {selectedCourse && dialogMode === 'delete' && (
            <div className="space-y-4">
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
