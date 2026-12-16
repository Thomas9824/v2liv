import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { PlanningEntry } from '../types/database';
import { getPlanningDuration } from '../lib/planningDuration';
import { cn } from '../lib/utils';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return fallback;
}

export function toInputValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function getTomorrow(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

const getDayType = (date: Date) =>
  date.getDay() === 0 || date.getDay() === 6 ? 'Week-End' : 'Semaine';

export const inputValueToDate = (value: string) => {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
};

interface DurationFieldsProps {
  hours: string;
  minutes: string;
  onHoursChange: (value: string) => void;
  onMinutesChange: (value: string) => void;
  label: string;
}

export function DurationFields({
  hours,
  minutes,
  onHoursChange,
  onMinutesChange,
  label,
}: DurationFieldsProps) {
  const minuteOptions =
    hours === '12'
      ? [0]
      : Array.from({ length: 12 }, (_, index) => index * 5);

  return (
    <>
      <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
        Heures
        <Select value={hours} onValueChange={onHoursChange}>
          <SelectTrigger
            aria-label={`Heures ${label}`}
            className="h-11 w-full sm:h-9"
          >
            <SelectValue placeholder="Heures" />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 13 }, (_, value) => (
              <SelectItem key={value} value={String(value)}>
                {value} h
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
        Minutes
        <Select value={minutes} onValueChange={onMinutesChange}>
          <SelectTrigger
            aria-label={`Minutes ${label}`}
            className="h-11 w-full sm:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {minuteOptions.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {String(value).padStart(2, '0')} min
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
    </>
  );
}

interface ShiftFormProps {
  planning: PlanningEntry[];
  onAddPlanning: (entry: Omit<PlanningEntry, 'id'>) => Promise<void>;
  onAdded: () => void;
  /** On one line when the screen allows it. */
  wide?: boolean;
}

export function ShiftForm({ planning, onAddPlanning, onAdded, wide = false }: ShiftFormProps) {
  const [newDate, setNewDate] = useState(() => toInputValue(getTomorrow()));
  const [newType, setNewType] = useState<'Semaine' | 'Week-End'>(() => getDayType(getTomorrow()));
  const [newHours, setNewHours] = useState('');
  const [newMinutes, setNewMinutes] = useState('0');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const handleAddPlanning = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const duration = getPlanningDuration(newHours, newMinutes);
    if (!newDate || !duration) {
      setCreateError(
        'Indiquez une date et une durée par pas de 5 minutes, supérieure à 0 et limitée à 12 heures.'
      );
      return;
    }

    const date = inputValueToDate(newDate);
    if (
      planning.some(
        (entry) =>
          entry.Date === date &&
          entry.TYPE === newType &&
          Math.round(Number(entry.Heure) * 60) === duration.minutes
      )
    ) {
      setCreateError('Ce shift existe déjà dans le planning.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      await onAddPlanning({
        Date: date,
        TYPE: newType,
        Heure: duration.decimalHours,
      });
      // The next shift is often the day after.
      const [year, month, day] = newDate.split('-').map(Number);
      const next = new Date(year, month - 1, day + 1);
      setNewDate(toInputValue(next));
      setNewType(getDayType(next));
      setNewHours('');
      setNewMinutes('0');
      onAdded();
    } catch (error) {
      setCreateError(
        getErrorMessage(error, 'Impossible d’ajouter ce shift au planning.')
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <form
        onSubmit={handleAddPlanning}
        className={cn(
          'grid min-w-0 grid-cols-2 items-end gap-3',
          wide && 'xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(5rem,0.7fr)_minmax(5rem,0.7fr)_auto]'
        )}
      >
        <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
          Date
          <Input
            type="date"
            required
            value={newDate}
            onChange={(event) => {
              const value = event.target.value;
              setNewDate(value);
              if (value) {
                const weekday = new Date(`${value}T12:00:00`).getDay();
                setNewType(weekday === 0 || weekday === 6 ? 'Week-End' : 'Semaine');
              }
            }}
          />
        </label>
        <label className="flex min-w-0 w-full flex-col gap-1.5 text-2xs text-zinc-500">
          Type
          <Select
            value={newType}
            onValueChange={(value) =>
              setNewType(value === 'Week-End' ? 'Week-End' : 'Semaine')
            }
          >
            <SelectTrigger
              aria-label="Type du shift"
              className="h-11 w-full sm:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Semaine">Semaine</SelectItem>
              <SelectItem value="Week-End">Week-End</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <DurationFields
          hours={newHours}
          minutes={newMinutes}
          onHoursChange={(value) => {
            setNewHours(value);
            if (value === '12') setNewMinutes('0');
          }}
          onMinutesChange={setNewMinutes}
          label="du shift"
        />
        <Button
          type="submit"
          disabled={creating}
          className={cn('col-span-2 w-full shrink-0', wide && 'xl:col-span-1 xl:w-auto')}
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? 'Ajout…' : 'Ajouter'}
        </Button>
      </form>
      {createError && (
        <p role="alert" className="mt-3 text-xs text-[var(--status-error)]">
          {createError}
        </p>
      )}
    </>
  );
}
