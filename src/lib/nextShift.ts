import { formatNumber } from './analytics';
import { formatDayName } from './display';
import { formatDuration } from './week';

interface NextShift {
  date: Date;
  Heure: number;
  expected: number;
}

/** What the next shift says, the same on every page that shows it. */
export function getNextShiftAnswer(shift: NextShift | undefined, hideAmounts: boolean) {
  return {
    label: 'Prochain shift',
    value: !shift ? 'Rien de prévu' : hideAmounts ? '•• €' : `≈ ${formatNumber(shift.expected, 0)} €`,
    pills: shift
      ? [
          formatDayName(shift.date),
          shift.date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }),
          formatDuration(shift.Heure),
        ]
      : ['Ajoutez un shift au planning'],
  };
}
