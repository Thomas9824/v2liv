import { useRef } from 'react';
import { parseFrenchDate } from '../lib/analytics';
import { formatLongDay } from '../lib/display';
import { formatDuration } from '../lib/week';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

export interface DuplicateShift {
  date: string;
  /** Null when the shift comes from another device and is not loaded here. */
  hours: number | null;
}

interface DuplicateShiftDialogProps {
  shift: DuplicateShift | null;
  onClose: () => void;
}

/** Explains why a second shift on the same day is refused, and what to do instead. */
export function DuplicateShiftDialog({ shift, onClose }: DuplicateShiftDialogProps) {
  // Kept while the window fades out.
  const last = useRef(shift);
  if (shift) last.current = shift;
  const shown = shift ?? last.current;
  const day = shown && parseFrenchDate(shown.date);

  return (
    <Dialog open={shift !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="alertdialog" className="sm:max-w-sm">
        <div className="space-y-4 p-5">
          <div>
            <DialogTitle>Il y a déjà un shift ce jour-là</DialogTitle>
            <DialogDescription className="mt-2">
              {day ? formatLongDay(day) : shown?.date}
              {shown?.hours ? ` : ${formatDuration(shown.hours)} déjà au planning.` : ' est déjà au planning.'}{' '}
              Une journée ne compte qu’un seul shift, avec le total de ses heures. Pour le changer,
              modifiez la durée du shift existant dans Planning.
            </DialogDescription>
          </div>
          <Button type="button" className="w-full" onClick={onClose}>
            Compris
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
