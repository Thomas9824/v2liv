import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ImageUp, LoaderCircle, X } from 'lucide-react';
import type { Livraison } from '../types/database';
import { formatNumber, getDayKey, parseFrenchDate } from '../lib/analytics';
import { navigate } from '../lib/navigation';
import { cn } from '../lib/utils';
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

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count > 1 ? many : one}`;

/** Days of the saved orders, as the filter of the Courses page. */
function getSavedPeriod(dates: string[]): string | null {
  const keys = dates
    .flatMap((text) => parseFrenchDate(text) ?? [])
    .map(getDayKey)
    .sort();
  if (keys.length === 0) return null;
  const last = keys[keys.length - 1];
  return keys[0] === last ? last : `${keys[0]}..${last}`;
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
      : getRunBonus({
          gain,
          distanceKm,
          type,
          date,
          time: review.extracted.completedAt,
          pay: { ...review.extracted.pay, tip },
        });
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
  const [done, setDone] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [savedPeriod, setSavedPeriod] = useState<string | null>(null);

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

  // Stays true once the date is given, so that it can still be corrected.
  const needsDate = reviews.some(({ extracted }) => !extracted.date);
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

  const busy = processing || saving;

  /** Reading starts as soon as the images are chosen: nothing is saved before the review. */
  const chooseFiles = (list: FileList | null) => {
    if (busy) return;
    const images = Array.from(list ?? [])
      .filter((file) => file.type.startsWith('image/'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    // The same images can be chosen again after a failure.
    if (inputRef.current) inputRef.current.value = '';
    if (images.length === 0) return;
    setFiles(images);
    void processImages(images);
  };

  const processImages = async (images: File[]) => {
    const fallbackDate = formatSelectedDate(selectedDate) ?? '';
    setProcessing(true);
    setDone(0);
    setSavedPeriod(null);
    setProgress('Préparation de la lecture…');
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
        // Served by the app itself (scripts/copy-ocr.mjs): no code comes from a CDN.
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr',
        langPath: '/ocr',
        workerBlobURL: false,
        logger: (event) => {
          if (event.status === 'loading language traineddata') {
            setProgress('Premier import : téléchargement du lecteur…');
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
      for (const [fileIndex, file] of images.entries()) {
        setProgress(`Lecture de la capture ${fileIndex + 1} sur ${images.length}`);
        readings.push(await readScreenshot(file, prefixes, recognize));
        setDone(fileIndex + 1);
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
        setError('Aucune course lisible sur ces captures. Choisissez des captures de l’historique de livraisons.');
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
        [
          insertedCount > 0 && plural(insertedCount, 'course ajoutée', 'courses ajoutées'),
          updatedCount > 0 && plural(updatedCount, 'course complétée', 'courses complétées'),
        ]
          .filter(Boolean)
          .join(', ') || 'Tout était déjà à jour.'
      );
      setSavedPeriod(getSavedPeriod(selected.map(({ fields }) => fields.date)));
      setReviews((current) =>
        current.map((review) => ({ ...review, selected: false }))
      );
    } catch (caught) {
      setError(
        `Import interrompu après ${plural(insertedCount, 'ajout')} et ${plural(updatedCount, 'mise à jour', 'mises à jour')} : ${errorMessage(caught)}. Actualisez les données avant de réessayer.`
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
      setMessage(`${plural(saved, 'heure ajoutée', 'heures ajoutées')}.`);
    } catch (caught) {
      setError(`Ajout interrompu après ${plural(saved, 'heure')} : ${errorMessage(caught)}.`);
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
    setSavedPeriod(null);
    setDone(0);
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
        <Card className="min-w-0 overflow-visible rounded-none border-0 shadow-none">
          <CardHeader className="relative pr-14">
            <DialogTitle asChild>
              <CardTitle className="font-display text-xl">Importer des captures</CardTitle>
            </DialogTitle>
            <DialogDescription asChild>
              <p className="max-w-[62ch] text-[13px] leading-relaxed text-[var(--muted)]">
                Les captures sont lues sur cet appareil et n’en sortent pas. Vous vérifiez avant
                d’enregistrer.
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
            {(reviews.length === 0 || processing) && (
              <label
                data-dragging={dragging}
                className={cn('drop-zone', busy && 'pointer-events-none')}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  chooseFiles(event.dataTransfer.files);
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/heic"
                  multiple
                  disabled={busy}
                  onChange={(event) => chooseFiles(event.target.files)}
                  className="sr-only"
                />
                {processing ? (
                  <span role="status" className="flex w-full max-w-xs flex-col items-center gap-4">
                    <span className="text-[15px] font-semibold tabular-nums">{progress}</span>
                    <span className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                      <span
                        className="block h-full origin-left rounded-full bg-[var(--ink)] transition-transform duration-500"
                        style={{ transform: `scaleX(${files.length ? Math.max(0.03, done / files.length) : 0})` }}
                      />
                    </span>
                  </span>
                ) : (
                  <>
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                      <ImageUp size={22} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="text-[15px] font-semibold">Choisir les captures</span>
                    <span className="text-[13px] text-[var(--muted)]">
                      <span className="hidden sm:inline">ou déposez-les ici. </span>
                      Plusieurs à la fois, dans n’importe quel ordre.
                    </span>
                  </>
                )}
              </label>
            )}

            {!message && !processing && (needsDate || reviews.length === 0) && (
              <label
                htmlFor="screenshot-batch-date"
                className="flex flex-col gap-2 text-[13px] text-[var(--ink)] sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  {undatedCount > 0 ? (
                    <span role="status" className="font-medium text-[var(--status-warning)]">
                      {plural(undatedCount, 'course')} sans jour visible : indiquez la date
                    </span>
                  ) : (
                    <>
                      Date des courses{' '}
                      <span className="text-[var(--muted)]">
                        {needsDate
                          ? 'dont le jour n’est pas visible'
                          : '(seulement si le jour n’apparaît pas sur les captures)'}
                      </span>
                    </>
                  )}
                </span>
                <Input
                  id="screenshot-batch-date"
                  type="date"
                  value={selectedDate}
                  disabled={busy}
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
                  className="shrink-0 sm:w-44"
                />
              </label>
            )}

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-800">
                <span>{error}</span>
              </div>
            )}
            {message && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-4 text-[13px] font-medium text-emerald-800"
              >
                <span className="flex items-center gap-2">
                  <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  {message}
                </span>
                {savedPeriod && (
                  <Button
                    onClick={() => {
                      onOpenChange(false);
                      reset();
                      navigate('courses', { periode: savedPeriod });
                    }}
                  >
                    Voir ces courses
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            )}

            {foundTimes.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-3 text-xs">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium text-[var(--ink)]">
                    {plural(foundTimes.length, 'heure retrouvée', 'heures retrouvées')} pour des courses déjà enregistrées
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
                  <p className="text-[13px] font-medium text-[var(--ink)]">
                    {plural(reviews.length, 'course reconnue', 'courses reconnues')} sur{' '}
                    {plural(files.length, 'capture')}
                  </p>
                  <p className="tabular-nums text-[var(--muted)]">
                    {plural(readyCount, 'prête à enregistrer', 'prêtes à enregistrer')}
                  </p>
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
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-[var(--ink)]">
                              {review.fields.restaurant || 'Restaurant à vérifier'}
                            </span>
                            <span className="mt-0.5 block truncate text-xs tabular-nums text-[var(--muted)]">
                              {[
                                review.fields.code || 'Code à vérifier',
                                review.fields.date || 'Sans date',
                                review.fields.type,
                              ].join(' · ')}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums text-[var(--ink)]">
                            {toNumber(review.fields.gain) === null
                              ? '— €'
                              : `${formatNumber(toNumber(review.fields.gain) ?? 0, 2)} €`}
                          </span>
                          <Badge className="hidden sm:inline-flex" variant={review.ambiguous ? 'default' : review.existing ? 'secondary' : 'outline'}>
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
                            <span className="text-2xs text-amber-700">
                              <span className="sm:hidden">À corriger</span>
                              <span className="hidden sm:inline">Champs requis à vérifier</span>
                            </span>
                          )}
                          <ChevronDown
                            size={16}
                            strokeWidth={1.8}
                            aria-hidden="true"
                            className="menu-accordion-arrow shrink-0 text-[var(--muted)]"
                          />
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
                              {plural(review.sources.length, 'capture')} · {review.extracted.completedAt || 'heure non détectée'}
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

                {(incompleteCodes.length > 0 || noCards.length > 0) && (
                  <p className="text-2xs text-amber-700">
                    {incompleteCodes.length > 0 &&
                      `Coupées sur les captures, à reprendre en entier : ${incompleteCodes.join(', ')}. `}
                    {noCards.length > 0 &&
                      `${plural(noCards.length, 'image ignorée', 'images ignorées')} : aucune livraison détectée.`}
                  </p>
                )}

                <div className="sticky bottom-0 -mx-4 flex flex-col-reverse justify-between gap-2 border-t border-[var(--line)] bg-[var(--surface-raised)] px-4 py-3 sm:-mx-5 sm:flex-row sm:items-center sm:px-5">
                  <Button variant="ghost" onClick={reset} disabled={saving || processing}>
                    {message ? 'Importer d’autres captures' : 'Recommencer'}
                  </Button>
                  <Button onClick={saveCourses} disabled={readyCount === 0 || saving || processing}>
                    {saving ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    Enregistrer {plural(readyCount, 'course')}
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
