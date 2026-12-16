/** Shifts a courier can book, from the planning of the courier app. Times are in minutes. */
export type ServiceKind = 'midi' | 'apres-midi' | 'soir';

export interface ShiftTemplate {
  key: string;
  kind: ServiceKind;
  start: number;
  end: number;
}

export type DayGroup = 'semaine' | 'vendredi' | 'samedi' | 'dimanche';

export const DAY_GROUPS: { id: DayGroup; label: string }[] = [
  { id: 'semaine', label: 'Lun–jeu' },
  { id: 'vendredi', label: 'Vendredi' },
  { id: 'samedi', label: 'Samedi' },
  { id: 'dimanche', label: 'Dimanche' },
];

export const SERVICE_LABELS: Record<ServiceKind, string> = {
  midi: 'Midi',
  'apres-midi': 'Après-midi',
  soir: 'Soir',
};

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

function parseTemplates(text: string): ShiftTemplate[] {
  return text.split(' ').map((key) => {
    const [start, end] = key.split('-').map(toMinutes);
    const kind = start < 14 * 60 ? 'midi' : start < 18 * 60 ? 'apres-midi' : 'soir';
    return { key, kind, start, end };
  });
}

export const SHIFT_TEMPLATES: Record<DayGroup, ShiftTemplate[]> = {
  semaine: parseTemplates(
    '11:00-13:00 11:30-13:30 12:00-14:00 12:00-14:30 12:00-15:00 15:00-18:00 18:00-21:00 18:30-21:00 19:00-21:30 19:00-22:15 20:00-23:00'
  ),
  vendredi: parseTemplates(
    '11:00-13:00 11:30-13:30 12:00-14:00 12:00-14:30 12:00-15:00 15:00-18:00 18:00-21:00 18:00-21:30 18:30-21:00 18:30-22:15 19:00-21:30 19:00-22:15 19:30-23:00'
  ),
  samedi: parseTemplates(
    '11:00-13:00 11:30-13:30 12:00-14:00 12:00-14:30 12:00-15:00 14:00-18:00 18:00-21:00 18:30-21:30 19:00-21:30 19:00-22:15 19:30-23:00'
  ),
  dimanche: parseTemplates(
    '11:00-13:30 11:30-13:30 12:00-14:00 12:00-14:30 12:00-15:00 14:00-18:30 18:00-21:00 18:30-21:00 19:00-21:30 19:00-22:15 19:30-23:00'
  ),
};

/** Public holidays follow the Sunday planning. */
export function getDayGroup(date: Date, isWeekendRate: boolean): DayGroup {
  const day = date.getDay();
  if (day === 5) return 'vendredi';
  if (day === 6) return 'samedi';
  return day === 0 || isWeekendRate ? 'dimanche' : 'semaine';
}

/** Deliveries this close to the start of a shift still belong to the one before. */
const HANDOVER_MINUTES = 10;
/** Beyond, the planned hours and the deliveries do not describe any known shift. */
const MAX_COST = 90;
/** Answers this close are equally likely. */
const TIE_MINUTES = 5;
/** A quiet start or end says little: what it costs stops here. */
const MAX_QUIET_COST = 12;

/** How badly the deliveries of a service fit a shift, in minutes. */
function getServiceCost({ start, end }: ShiftTemplate, deliveries: number[]): number {
  // An afternoon can go by without any order, but it is the last thing to assume.
  if (deliveries.length === 0) return 15;
  const first = deliveries[0] - start;
  const last = deliveries[deliveries.length - 1] - end;
  return (
    Math.max(0, 5 - first) +
    Math.min(MAX_QUIET_COST, Math.max(0, first - 25) * 0.3) +
    Math.max(0, last - 20) +
    Math.min(MAX_QUIET_COST, Math.max(0, -last - 20) * 0.3)
  );
}

export function splitByShift(shifts: ShiftTemplate[], deliveries: number[]): number[][] {
  const split: number[][] = shifts.map(() => []);
  for (const minute of deliveries) {
    let index = shifts.length - 1;
    while (index > 0 && minute < shifts[index].start + HANDOVER_MINUTES) {
      // Without a shift that just ended, an early delivery opens the next one.
      if (minute - shifts[index - 1].end > 60) break;
      index -= 1;
    }
    split[index].push(minute);
  }
  return split;
}

export interface ShiftMatch {
  shifts: ShiftTemplate[];
  /** False when other shifts fit the day just as well. */
  certain: boolean;
}

/**
 * Finds the shifts worked on a day: at most one per service, whose lengths add up to the planned
 * hours and whose times surround the deliveries. Between equally likely answers, the shortest
 * one wins, then the shifts usually worked.
 */
export function matchShifts(
  group: DayGroup,
  plannedHours: number,
  deliveries: number[],
  usual: Map<string, number> = new Map()
): ShiftMatch | null {
  if (deliveries.length === 0 || plannedHours <= 0) return null;
  const sorted = [...deliveries].sort((a, b) => a - b);
  const options = (kind: ServiceKind) => [
    null,
    ...SHIFT_TEMPLATES[group].filter((template) => template.kind === kind),
  ];
  const matches: { shifts: ShiftTemplate[]; cost: number; length: number }[] = [];
  for (const lunch of options('midi')) {
    for (const afternoon of options('apres-midi')) {
      if (lunch && afternoon && afternoon.start < lunch.end) continue;
      for (const evening of options('soir')) {
        if (afternoon && evening && evening.start < afternoon.end) continue;
        const shifts = [lunch, afternoon, evening].filter((shift) => shift !== null);
        if (shifts.length === 0) continue;
        const split = splitByShift(shifts, sorted);
        // Only an afternoon may stay empty.
        if (shifts.some((shift, index) => shift.kind !== 'apres-midi' && split[index].length === 0)) continue;
        const length = shifts.reduce((sum, { start, end }) => sum + end - start, 0);
        matches.push({
          shifts,
          length,
          cost:
            Math.abs(plannedHours * 60 - length) +
            shifts.reduce((sum, shift, index) => sum + getServiceCost(shift, split[index]), 0),
        });
      }
    }
  }
  const lowest = Math.min(...matches.map(({ cost }) => cost));
  if (lowest > MAX_COST) return null;
  const habit = (shifts: ShiftTemplate[]) =>
    shifts.reduce((sum, { key }) => sum + (usual.get(key) ?? 0), 0);
  const likely = matches
    .filter(({ cost }) => cost < lowest + TIE_MINUTES)
    .sort((a, b) => a.length - b.length || habit(b.shifts) - habit(a.shifts) || a.cost - b.cost);
  return { shifts: likely[0].shifts, certain: likely.length === 1 };
}
