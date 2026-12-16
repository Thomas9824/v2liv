import { useMemo, useRef, useState } from 'react';
import { LoaderCircle, Upload, X } from 'lucide-react';
import type { Livraison } from '../types/database';
import { insertLivraisons, updateLivraison } from '../lib/supabase';
import type { LineKind } from '../lib/cardReader';
import { codeKey, collectPrefixes } from '../lib/ocrText';
import { findMissingTimes, type FoundTime } from '../lib/missingTimes';
import { ORDER_COUNT, findPayIssue, getRunBonus } from '../lib/pay';
import { assembleScreenshots, type ScreenshotReading } from '../lib/screenshotAssembly';
import { getPerOrderValue, type ExtractedCourse } from '../lib/screenshotImport';
import { readScreenshot } from '../lib/screenshotReader';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  Dialog,
  DialogClose,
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
import { GeometricMark } from './ui/geometric-mark';

interface ScreenshotImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  livraisons: Livraison[];
  onSaved: () => Promise<void>;
}

const CODE_CHARACTERS = '#-&ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

interface CourseFields {
  date: string;
  code: string;
  restaurant: string;
  type: ExtractedCourse['type'];
  restaurantAddress: string;
  deliveryAddress: string;
  gain: string;
  distance: string;
  tip: string;
}

interface CourseReview {
  id: string;
  fields: CourseFields;
  extracted: ExtractedCourse;
  sources: string[];
  existing: Livraison | null;
  ambiguous: boolean;
  selected: boolean;
  replaceExisting: boolean;
}

function normalizeCode(code: string | null): string {
  return (code ?? '').replace(/[\s#]+/g, '').toUpperCase();
}

function normalizeDate(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return trimmed;
  return `${match[1].padStart(2, '0')}/${match[2].padStart(2, '0')}/${match[3]}`;
}

function deliveryIdentity(code: string, date: string): string {
  return JSON.stringify([normalizeCode(code), normalizeDate(date)]);
}

function toNumber(value: string): number | null {
  const parsed = Number(value.replace(',', '.'));
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed : null;
}

function isValidFrenchDate(value: string): boolean {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function formatSelectedDate(value: string): string | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = `${match[3]}/${match[2]}/${match[1]}`;
  return isValidFrenchDate(date) ? date : null;
}

function formatAmount(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

/** Tip and bonus shares of one order, both included in its gain. */
function getPayShares(review: CourseReview): { tip: number; bonus: number } {
  const { type, date } = review.fields;
  const tip = toNumber(review.fields.tip) ?? 0;
  const gain = toNumber(review.fields.gain);
  const distanceKm = toNumber(review.fields.distance);
  const bonus =
    gain === null || distanceKm === null
      ? 0
      : getRunBonus({ gain, distanceKm, type, date, pay: { ...review.extracted.pay, tip } });
  return { tip: getPerOrderValue(tip, type), bonus: getPerOrderValue(bonus, type) };
}

function getPayWarning(review: CourseReview): string | null {
  const gain = toNumber(review.fields.gain);
  const distanceKm = toNumber(review.fields.distance);
  if (gain === null || distanceKm === null) return null;
  const issue = findPayIssue({
    gain,
    distanceKm,
    orderCount: ORDER_COUNT[review.fields.type],
    pay: { ...review.extracted.pay, tip: toNumber(review.fields.tip) ?? 0 },
  });
  if (issue === 'tip') {
    return 'Pourboire à vérifier : un montant rond moins 0,22 € de frais est attendu (0,78 €, 1,78 €…).';
  }
  return issue === 'total'
    ? 'Montants à vérifier : le gain ne correspond pas à la distance, au pourboire et à la prime.'
    : null;
}

function getMatches(
  livraisons: Livraison[],
  code: string,
  date: string
): Livraison[] {
  const normalized = normalizeCode(code);
  if (!normalized) return [];
  return livraisons.filter(
    (delivery) =>
      // Older rows may hold a misread code, such as P1Z for PIZ.
      codeKey(normalizeCode(delivery['Code Course'])) === codeKey(normalized) &&
      (!date.trim() || normalizeDate(delivery.Date) === normalizeDate(date))
  );
}

function resolveReviewMatch(
  review: CourseReview,
  livraisons: Livraison[]
): CourseReview {
  const matches = getMatches(
    livraisons,
    review.fields.code,
    review.fields.date
  );
  const existing = matches.length === 1 ? matches[0] : null;

  if (!existing) {
    return { ...review, existing: null, ambiguous: matches.length > 1 };
  }

  return {
    ...review,
    existing,
    ambiguous: false,
    fields: {
      ...review.fields,
      date: review.fields.date || existing.Date,
      restaurant: review.fields.restaurant || existing.Restaurant || '',
      restaurantAddress:
        review.fields.restaurantAddress ||
        existing['Adresse restaurant'] ||
        '',
      deliveryAddress:
        review.fields.deliveryAddress ||
        existing['Adresse livraison'] ||
        '',
      gain:
        review.fields.gain ||
        formatAmount(existing['Gain affiché (€)'] ?? existing['Gain réel (€)']),
      distance:
        review.fields.distance ||
        formatAmount(
          existing['Distance affichée (km)'] ??
            existing['Distance réelle (km)']
        ),
    },
  };
}

function isReviewReady(review: CourseReview): boolean {
  return (
    review.fields.code.trim() !== '' &&
    isValidFrenchDate(review.fields.date) &&
    review.fields.restaurantAddress.trim() !== '' &&
    review.fields.deliveryAddress.trim() !== '' &&
    toNumber(review.fields.gain) !== null &&
    toNumber(review.fields.distance) !== null
  );
}

function getDuplicateReviewIds(reviews: CourseReview[]): Set<string> {
  const byIdentity = new Map<string, string[]>();
  for (const review of reviews) {
    if (!review.selected || !isReviewReady(review)) continue;
    const identity = deliveryIdentity(review.fields.code, review.fields.date);
    const ids = byIdentity.get(identity) ?? [];
    ids.push(review.id);
    byIdentity.set(identity, ids);
  }

  return new Set(
    [...byIdentity.values()]
      .filter((ids) => ids.length > 1)
      .flat()
  );
}

function getDifferences(
  review: CourseReview,
  existing: Livraison
): Array<[string, string, string]> {
  const differences: Array<[string, string, string]> = [];
  const compareText = (
    label: string,
    value: string,
    stored: string | null
  ) => {
    if (value.trim() && stored?.trim() && value.trim() !== stored.trim()) {
      differences.push([label, value.trim(), stored.trim()]);
    }
  };

  compareText('Restaurant', review.fields.restaurant, existing.Restaurant);
  compareText('Type', review.fields.type, existing.Type);
  compareText(
    'Adresse restaurant',
    review.fields.restaurantAddress,
    existing['Adresse restaurant']
  );
  compareText(
    'Adresse livraison',
    review.fields.deliveryAddress,
    existing['Adresse livraison']
  );

  const gain = toNumber(review.fields.gain);
  const storedGain =
    existing['Gain affiché (€)'] ?? existing['Gain réel (€)'];
  if (
    gain !== null &&
    storedGain !== null &&
    storedGain !== undefined &&
    gain !== storedGain
  ) {
    differences.push(['Gain', String(gain), String(storedGain)]);
  }

  const distance = toNumber(review.fields.distance);
  const storedDistance =
    existing['Distance affichée (km)'] ??
    existing['Distance réelle (km)'];
  if (
    distance !== null &&
    storedDistance !== null &&
    storedDistance !== undefined &&
    distance !== storedDistance
  ) {
    differences.push(['Distance', String(distance), String(storedDistance)]);
  }

  const shares = getPayShares(review);
  for (const [label, value, stored] of [
    ['Pourboire', shares.tip, existing['Pourboire (€)']],
    ['Prime', shares.bonus, existing['Prime (€)']],
  ] as const) {
    if (typeof stored === 'number' && Math.abs(stored - value) > 0.005) {
      differences.push([label, value.toFixed(2), stored.toFixed(2)]);
    }
  }

  return differences;
}

function getChanges(
  review: CourseReview,
  existing: Livraison
): Partial<Omit<Livraison, 'id'>> {
  const changes: Partial<Omit<Livraison, 'id'>> = {};
  const setString = (
    key: keyof CourseFields,
    databaseKey: keyof Omit<Livraison, 'id'>
  ) => {
    const value = review.fields[key].trim();
    const current = existing[databaseKey];
    if (
      value &&
      (!current ||
        String(current).trim() === '' ||
        (review.replaceExisting && String(current).trim() !== value))
    ) {
      Object.assign(changes, { [databaseKey]: value });
    }
  };
  const setNumber = (
    key: 'gain' | 'distance',
    databaseKeys: [keyof Omit<Livraison, 'id'>, keyof Omit<Livraison, 'id'>]
  ) => {
    const displayedValue = toNumber(review.fields[key]);
    if (displayedValue === null) return;
    const realValue = getPerOrderValue(displayedValue, review.fields.type);
    const [realKey, displayedKey] = databaseKeys;
    for (const [databaseKey, value] of [
      [realKey, realValue],
      [displayedKey, displayedValue],
    ] as const) {
      const current = existing[databaseKey];
      if (
        (current === null || current === undefined) ||
        (review.replaceExisting && Number(current) !== value)
      ) {
        Object.assign(changes, { [databaseKey]: value });
      }
    }
  };

  setString('date', 'Date');
  setString('code', 'Code Course');
  setString('restaurant', 'Restaurant');
  setString('type', 'Type');
  setString('restaurantAddress', 'Adresse restaurant');
  setString('deliveryAddress', 'Adresse livraison');
  setNumber('gain', ['Gain réel (€)', 'Gain affiché (€)']);
  setNumber('distance', ['Distance réelle (km)', 'Distance affichée (km)']);
  const shares = getPayShares(review);
  for (const [key, value] of [
    ['Pourboire (€)', shares.tip],
    ['Prime (€)', shares.bonus],
  ] as const) {
    const stored = existing[key];
    if (typeof stored !== 'number' || (review.replaceExisting && Math.abs(stored - value) > 0.005)) {
      changes[key] = value;
    }
  }
  const time = review.extracted.completedAt;
  if (time && 'Heure livraison' in existing && !existing['Heure livraison']) {
    changes['Heure livraison'] = time;
  }
  return changes;
}

function makeNewDelivery(review: CourseReview, storesTime: boolean): Omit<Livraison, 'id'> {
  const gainDisplayed = toNumber(review.fields.gain);
  const distanceDisplayed = toNumber(review.fields.distance);
  if (gainDisplayed === null || distanceDisplayed === null) {
    throw new Error('Un montant ou une distance est invalide.');
  }
  const gainReal = getPerOrderValue(gainDisplayed, review.fields.type);
  const distanceReal = getPerOrderValue(
    distanceDisplayed,
    review.fields.type
  );
  const shares = getPayShares(review);
  return {
    Date: review.fields.date.trim(),
    'Code Course': review.fields.code.trim().toUpperCase(),
    Restaurant: review.fields.restaurant.trim() || null,
    Type: review.fields.type,
    'Gain réel (€)': gainReal,
    'Distance réelle (km)': distanceReal,
    'Gain affiché (€)': gainDisplayed,
    'Distance affichée (km)': distanceDisplayed,
    'Adresse livraison': review.fields.deliveryAddress.trim(),
    'Adresse restaurant': review.fields.restaurantAddress.trim(),
    'Distance calculée (km)': null,
    'Pourboire (€)': shares.tip,
    'Prime (€)': shares.bonus,
    ...(storesTime ? { 'Heure livraison': review.extracted.completedAt || null } : {}),
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message);
  }
  return 'Une erreur inconnue est survenue.';
}

export function ScreenshotImportDialog({
  open,
  onOpenChange,
  livraisons,
  onSaved,
}: ScreenshotImportDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [reviews, setReviews] = useState<CourseReview[]>([]);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [incompleteCodes, setIncompleteCodes] = useState<string[]>([]);
  const [foundTimes, setFoundTimes] = useState<FoundTime[]>([]);
  const [noCards, setNoCards] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const duplicateReviewIds = useMemo(
    () => getDuplicateReviewIds(reviews),
    [reviews]
  );
  const readyCount = useMemo(
    () =>
      reviews.filter(
        (review) =>
          review.selected &&
          !review.ambiguous &&
          !duplicateReviewIds.has(review.id) &&
          isReviewReady(review)
      ).length,
    [duplicateReviewIds, reviews]
  );

  const undatedCount = reviews.filter(({ fields }) => !fields.date).length;

  const updateReview = (
    id: string,
    update: (review: CourseReview) => CourseReview
  ) => {
    setReviews((current) =>
      current.map((review) => {
        if (review.id !== id) return review;
        const updated = update(review);
        const identityChanged =
          normalizeCode(updated.fields.code) !==
            normalizeCode(review.fields.code) ||
          normalizeDate(updated.fields.date) !==
            normalizeDate(review.fields.date);
        return resolveReviewMatch(
          {
            ...updated,
            replaceExisting: identityChanged
              ? false
              : updated.replaceExisting,
          },
          livraisons
        );
      })
    );
  };

  const processImages = async () => {
    const fallbackDate = formatSelectedDate(selectedDate) ?? '';
    if (files.length === 0) return;
    setProcessing(true);
    setProgress('Initialisation de la reconnaissance locale…');
    setReviews([]);
    setIncompleteCodes([]);
    setFoundTimes([]);
    setNoCards([]);
    setError(null);
    setMessage(null);

    let worker:
      | Awaited<ReturnType<typeof import('tesseract.js').createWorker>>
      | undefined;

    try {
      const { createWorker, PSM } = await import('tesseract.js');
      worker = await createWorker('fra', undefined, {
        logger: (event) => {
          if (event.status === 'loading language traineddata') {
            setProgress('Chargement du modèle OCR…');
          }
        },
      });
      const ocr = worker;
      let currentKind: LineKind | null = null;
      const recognize = async (line: HTMLCanvasElement, kind: LineKind) => {
        if (kind !== currentKind) {
          await ocr.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
            tessedit_char_whitelist: kind === 'code' ? CODE_CHARACTERS : '',
          });
          currentKind = kind;
        }
        return (await ocr.recognize(line)).data.text;
      };
      const prefixes = collectPrefixes(
        livraisons.map((delivery) => normalizeCode(delivery['Code Course']))
      );

      const readings: ScreenshotReading[] = [];
      for (const [fileIndex, file] of files.entries()) {
        setProgress(`Lecture de l’image ${fileIndex + 1}/${files.length}`);
        readings.push(await readScreenshot(file, prefixes, recognize));
      }
      const assembled = assembleScreenshots(readings, '');

      const parsed = assembled.courses.map(({ course, sources }, index) => {
        const review: CourseReview = {
          id: `${index}-${course.code}`,
          fields: {
            date: course.date || fallbackDate,
            code: course.code,
            restaurant: course.restaurant,
            type: course.type,
            restaurantAddress: course.restaurantAddress,
            deliveryAddress: course.deliveryAddress,
            gain: formatAmount(course.gain),
            distance: formatAmount(course.distanceKm),
            tip: course.pay.tip ? formatAmount(course.pay.tip) : '',
          },
          extracted: course,
          sources,
          existing: null,
          ambiguous: false,
          selected: true,
          replaceExisting: false,
        };
        const resolved = resolveReviewMatch(review, livraisons);
        return {
          ...resolved,
          selected:
            !resolved.existing ||
            Object.keys(getChanges(resolved, resolved.existing)).length > 0,
        } satisfies CourseReview;
      });

      setReviews(parsed);
      const { times, knownCodes } = findMissingTimes(assembled.partialOrders, livraisons);
      setFoundTimes(times);
      setIncompleteCodes(
        assembled.incompleteCodes.filter((code) => !knownCodes.has(codeKey(code)))
      );
      setNoCards(
        readings
          .filter(({ items }) => items.every(({ kind }) => kind !== 'card'))
          .map(({ name }) => name)
      );
      setProgress('');
      if (parsed.length === 0 && times.length === 0) {
        setMessage('Aucune course lisible.');
      }
    } catch (caught) {
      setError(`La lecture des images a échoué : ${errorMessage(caught)}`);
      setProgress('');
    } finally {
      if (worker) await worker.terminate();
      setProcessing(false);
    }
  };

  const saveCourses = async () => {
    const selectedReviews = reviews.filter((review) => review.selected);
    const selected = selectedReviews.map((review) =>
      resolveReviewMatch(review, livraisons)
    );
    const duplicateIds = getDuplicateReviewIds(selected);
    if (selected.some((review) => review.ambiguous)) {
      setError(
        'Plusieurs courses correspondent au même code et à la date sélectionnée dans la base. Vérifiez le code et les données de base.'
      );
      return;
    }
    if (duplicateIds.size > 0) {
      setError(
        'Plusieurs lignes sélectionnées ont le même code et la même date. Gardez une seule ligne ou corrigez le code.'
      );
      return;
    }
    if (selected.some((review) => !isReviewReady(review))) {
      setError('Complétez les champs requis avant l’enregistrement.');
      return;
    }
    if (selected.length === 0) return;

    setSaving(true);
    setError(null);
    setMessage(null);
    let insertedCount = 0;
    let updatedCount = 0;

    try {
      // The column is added by supabase/ADD_HEURE_LIVRAISON.sql.
      const storesTime = livraisons.some((livraison) => 'Heure livraison' in livraison);
      const newReviews = selected.filter((review) => !review.existing);
      if (newReviews.length > 0) {
        const inserted = await insertLivraisons(
          newReviews.map((review) => makeNewDelivery(review, storesTime))
        );
        insertedCount = inserted.length;
        setReviews((current) =>
          current.map((review) => {
            const created = inserted.find(
              (row) =>
                deliveryIdentity(row['Code Course'] ?? '', row.Date) ===
                deliveryIdentity(review.fields.code, review.fields.date)
            );
            return created ? { ...review, existing: created } : review;
          })
        );
      }

      for (const review of selected.filter((entry) => entry.existing)) {
        const existing = review.existing;
        if (!existing) continue;
        const changes = getChanges(review, existing);
        if (Object.keys(changes).length === 0) continue;
        const updated = await updateLivraison(existing.id, changes);
        updatedCount += 1;
        setReviews((current) =>
          current.map((entry) =>
            entry.id === review.id
              ? {
                  ...entry,
                  existing: updated,
                  fields: {
                    ...entry.fields,
                    date: updated.Date,
                    restaurant: updated.Restaurant ?? '',
                    type: entry.fields.type,
                    restaurantAddress: updated['Adresse restaurant'] ?? '',
                    deliveryAddress: updated['Adresse livraison'] ?? '',
                    gain: formatAmount(
                      updated['Gain affiché (€)'] ??
                        updated['Gain réel (€)']
                    ),
                    distance: formatAmount(
                      updated['Distance affichée (km)'] ??
                        updated['Distance réelle (km)']
                    ),
                  },
                  extracted: {
                    ...entry.extracted,
                    date: updated.Date,
                    restaurant: updated.Restaurant ?? '',
                    type: entry.fields.type,
                    restaurantAddress: updated['Adresse restaurant'] ?? '',
                    deliveryAddress: updated['Adresse livraison'] ?? '',
                    gain:
                      updated['Gain affiché (€)'] ??
                      updated['Gain réel (€)'] ??
                      null,
                    distanceKm:
                      updated['Distance affichée (km)'] ??
                      updated['Distance réelle (km)'] ??
                      null,
                  },
                  replaceExisting: false,
                }
              : entry
          )
        );
      }

      await onSaved();
      setMessage(
        `${insertedCount} course(s) ajoutée(s), ${updatedCount} course(s) complétée(s).`
      );
      setReviews((current) =>
        current.map((review) => ({ ...review, selected: false }))
      );
    } catch (caught) {
      setError(
        `Import interrompu après ${insertedCount} ajout(s) et ${updatedCount} mise(s) à jour : ${errorMessage(caught)}. Actualisez les données avant de réessayer.`
      );
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  const saveTimes = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    let saved = 0;
    try {
      for (const { id, time } of foundTimes) {
        await updateLivraison(id, { 'Heure livraison': time });
        saved += 1;
      }
      setMessage(`${saved} heure(s) ajoutée(s).`);
    } catch (caught) {
      setError(`Ajout interrompu après ${saved} heure(s) : ${errorMessage(caught)}.`);
    } finally {
      setFoundTimes((current) => current.slice(saved));
      await onSaved();
      setSaving(false);
    }
  };

  const reset = () => {
    setFiles([]);
    setSelectedDate('');
    setReviews([]);
    setIncompleteCodes([]);
    setFoundTimes([]);
    setNoCards([]);
    setProgress('');
    setMessage(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!processing && !saving) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-5xl">
        <Card className="min-w-0 rounded-none border-0 shadow-none">
          <CardHeader className="relative pr-14">
            <DialogTitle asChild>
              <CardTitle>Importer des images</CardTitle>
            </DialogTitle>
            <DialogDescription asChild>
              <p className="text-xs leading-relaxed text-zinc-500">
                Lecture locale : aucune capture n’est envoyée. Vérifiez les champs avant d’enregistrer ;
                les doublons (même code, même jour) sont regroupés.
              </p>
            </DialogDescription>
            <DialogClose asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Fermer l’import"
                className="absolute right-2 top-2 sm:right-4 sm:top-4"
              >
                <X className="h-4 w-4" />
              </Button>
            </DialogClose>
          </CardHeader>
          <CardContent className="space-y-4">
            <label
              htmlFor="screenshot-batch-date"
              className="block space-y-1 sm:max-w-xs text-2xs text-zinc-500"
            >
              Date (facultatif)
              <Input
                id="screenshot-batch-date"
                type="date"
                value={selectedDate}
                disabled={processing || saving}
                onChange={(event) => {
                  const date = formatSelectedDate(event.target.value) ?? '';
                  setSelectedDate(event.target.value);
                  setReviews((current) =>
                    current.map((review) =>
                      review.extracted.date
                        ? review
                        : resolveReviewMatch(
                            {
                              ...review,
                              fields: { ...review.fields, date },
                              replaceExisting: false,
                            },
                            livraisons
                          )
                    )
                  );
                }}
              />
              <span className="block text-2xs text-zinc-400">
                Pour les courses dont le jour n’est pas visible.
              </span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic"
                multiple
                disabled={processing || saving}
                onChange={(event) => {
                  const selected = Array.from(event.target.files ?? [])
                    .filter((file) => file.type.startsWith('image/'))
                    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
                  setFiles(selected);
                  setReviews([]);
                  setIncompleteCodes([]);
                  setNoCards([]);
                  setError(null);
                  setMessage(null);
                }}
                className="h-11 min-w-0 max-w-full py-2.5 text-xs file:mr-3 file:font-medium sm:h-10 sm:flex-1 sm:py-2 sm:text-2xs"
              />
              <Button
                onClick={processImages}
                disabled={
                  files.length === 0 ||
                  processing ||
                  saving
                }
                className="w-full shrink-0 sm:h-10 sm:w-auto"
              >
                {processing ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <GeometricMark icon="image" className="text-[var(--accent-text)]" />
                )}
                Lire {files.length ? `${files.length} image(s)` : 'les images'}
              </Button>
            </div>

            {progress && (
              <div className="flex items-center gap-2 text-xs text-zinc-600">
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                <span>{progress}</span>
              </div>
            )}

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-800">
                <GeometricMark
                  shape="circle"
                  size="md"
                  className="mt-0.5 shrink-0"
                />
                <span>{error}</span>
              </div>
            )}
            {message && (
              <div role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
                <GeometricMark shape="pixel" size="md" className="shrink-0" />
                <span>{message}</span>
              </div>
            )}

            {foundTimes.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-3 text-xs">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium text-[var(--ink)]">
                    {foundTimes.length} heure(s) retrouvée(s) pour des courses déjà enregistrées
                  </p>
                  <p className="mt-0.5 break-words text-2xs text-[var(--muted)]">
                    {foundTimes
                      .map(({ code, date, time }) => `${code} · ${date} · ${time}`)
                      .join(', ')}
                  </p>
                </div>
                <Button variant="outline" onClick={saveTimes} disabled={saving || processing}>
                  Ajouter les heures
                </Button>
              </div>
            )}

            {reviews.length > 0 && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-y border-zinc-950/[0.06] py-3 text-xs">
                  <p className="font-medium text-zinc-900">
                    {reviews.length} course(s) reconnue(s), doublons regroupés par code et jour
                  </p>
                  <Badge variant="outline">{readyCount} prête(s) à enregistrer</Badge>
                </div>

                <div className="space-y-2 sm:max-h-[48vh] sm:overflow-y-auto sm:pr-1">
                  {reviews.map((review) => {
                    const changes = review.existing
                      ? getChanges(review, review.existing)
                      : null;
                    const differences = review.existing
                      ? getDifferences(review, review.existing)
                      : [];
                    const hasDuplicateIdentity =
                      duplicateReviewIds.has(review.id);
                    const isReady = isReviewReady(review);

                    return (
                      <details
                        key={review.id}
                        className="menu-accordion rounded-xl border border-zinc-950/[0.08] bg-white"
                      >
                        <summary className="menu-accordion-trigger flex cursor-pointer list-none items-center gap-3 p-3">
                          <input
                            className="h-5 w-5 shrink-0 sm:h-4 sm:w-4"
                            type="checkbox"
                            aria-label={`Sélectionner ${review.fields.code}`}
                            checked={review.selected}
                            disabled={review.ambiguous || !isReady}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) =>
                              updateReview(review.id, (entry) => ({
                                ...entry,
                                selected: event.target.checked,
                              }))
                            }
                          />
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-zinc-900">
                            {review.fields.code || 'Code à vérifier'}
                          </span>
                          <Badge variant={review.ambiguous ? 'default' : review.existing ? 'secondary' : 'outline'}>
                            {hasDuplicateIdentity
                              ? 'Code + jour en double'
                              : review.ambiguous
                              ? 'Code/date ambigus en base'
                              : review.existing
                                ? changes && Object.keys(changes).length > 0
                                  ? 'À compléter'
                                  : 'Déjà en base'
                                : 'Nouvelle course'}
                          </Badge>
                          {isReady && getPayWarning(review) && (
                            <span className="text-2xs text-amber-700">À vérifier</span>
                          )}
                          {!isReady && (
                            <span className="hidden text-2xs text-amber-700 sm:inline">
                              Champs requis à vérifier
                            </span>
                          )}
                        </summary>
                        <div className="space-y-3 border-t border-zinc-950/[0.06] p-3">
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Code course
                              <Input
                                value={review.fields.code}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: { ...entry.fields, code: event.target.value },
                                  }))
                                }
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Date
                              <Input
                                value={review.fields.date}
                                readOnly
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Restaurant
                              <Input
                                value={review.fields.restaurant}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: { ...entry.fields, restaurant: event.target.value },
                                  }))
                                }
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Type
                              <Select
                                value={review.fields.type}
                                onValueChange={(value) => {
                                  if (
                                    value !== 'Simple' &&
                                    value !== 'Double' &&
                                    value !== 'Triple'
                                  ) {
                                    return;
                                  }
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: { ...entry.fields, type: value },
                                  }));
                                }}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Simple">Simple</SelectItem>
                                  <SelectItem value="Double">Double</SelectItem>
                                  <SelectItem value="Triple">Triple</SelectItem>
                                </SelectContent>
                              </Select>
                            </label>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Adresse restaurant
                              <Input
                                value={review.fields.restaurantAddress}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: {
                                      ...entry.fields,
                                      restaurantAddress: event.target.value,
                                    },
                                  }))
                                }
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Adresse de livraison
                              <Input
                                value={review.fields.deliveryAddress}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: {
                                      ...entry.fields,
                                      deliveryAddress: event.target.value,
                                    },
                                  }))
                                }
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Gain affiché (€)
                              <Input
                                inputMode="decimal"
                                value={review.fields.gain}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: { ...entry.fields, gain: event.target.value },
                                  }))
                                }
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Distance affichée (km)
                              <Input
                                inputMode="decimal"
                                value={review.fields.distance}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: { ...entry.fields, distance: event.target.value },
                                  }))
                                }
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-zinc-500">
                              Dont pourboire (€)
                              <Input
                                inputMode="decimal"
                                value={review.fields.tip}
                                onChange={(event) =>
                                  updateReview(review.id, (entry) => ({
                                    ...entry,
                                    fields: { ...entry.fields, tip: event.target.value },
                                  }))
                                }
                              />
                            </label>
                            <p className="self-end text-2xs text-zinc-400">
                              {getPayShares(review).bonus > 0 &&
                                `Prime ${getPayShares(review).bonus.toFixed(2)} € · `}
                              {review.sources.length} capture(s) · {review.extracted.completedAt || 'heure non détectée'}
                            </p>
                          </div>
                          {getPayWarning(review) && (
                            <p className="text-xs text-amber-700">{getPayWarning(review)}</p>
                          )}
                          {review.ambiguous && (
                            <p className="text-xs text-red-700">
                              Plusieurs courses correspondent à ce code et à la date sélectionnée dans la base. Vérifiez le code et les données de base.
                            </p>
                          )}
                          {hasDuplicateIdentity && (
                            <p className="text-xs text-red-700">
                              Une autre ligne sélectionnée a le même code et le même jour. Gardez une seule ligne ou corrigez le code.
                            </p>
                          )}
                          {differences.length > 0 && (
                            <div className="space-y-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                              <label className="flex items-start gap-2">
                                <input
                                  type="checkbox"
                                  checked={review.replaceExisting}
                                  onChange={(event) =>
                                    updateReview(review.id, (entry) => ({
                                      ...entry,
                                      replaceExisting: event.target.checked,
                                    }))
                                  }
                                />
                                <span>
                                  Remplacer en base les valeurs différentes par celles de la capture
                                </span>
                              </label>
                              <ul className="ml-5 list-disc space-y-1 break-words">
                                {differences.map(([name, captured, stored]) => (
                                  <li key={name}>
                                    <strong>{name} :</strong> capture « {captured} » · base « {stored} »
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </details>
                    );
                  })}
                </div>

                {undatedCount > 0 && (
                  <p role="status" className="text-xs text-[var(--status-warning)]">
                    {undatedCount} course(s) sans jour visible : indiquez la date ci-dessus.
                  </p>
                )}
                {(incompleteCodes.length > 0 || noCards.length > 0) && (
                  <p className="text-2xs text-amber-700">
                    {incompleteCodes.length > 0 &&
                      `Coupées sur les captures, à reprendre en entier : ${incompleteCodes.join(', ')}. `}
                    {noCards.length > 0 &&
                      `${noCards.length} image(s) sans carte rouge détectable ignorée(s).`}
                  </p>
                )}

                <div className="sticky bottom-0 -mx-4 flex flex-col-reverse justify-between gap-2 border-t border-[var(--line)] bg-[var(--surface-raised)] px-4 py-3 sm:-mx-5 sm:flex-row sm:items-center sm:px-5">
                  <Button variant="ghost" onClick={reset} disabled={saving || processing}>
                    Recommencer
                  </Button>
                  <Button onClick={saveCourses} disabled={readyCount === 0 || saving || processing}>
                    {saving ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Enregistrer {readyCount} course(s)
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </DialogContent>
    </Dialog>
  );
}
