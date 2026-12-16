import { useState } from 'react';
import { CalendarPlus, ImagePlus } from 'lucide-react';
import type { PlanningEntry } from '../types/database';
import { ShiftForm } from './ShiftForm';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { LinkRow } from './ui/list-row';

interface AddSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planning: PlanningEntry[];
  onAddPlanning: (entry: Omit<PlanningEntry, 'id'>) => Promise<void>;
  onOpenImport: () => void;
}

/** Behind the + of the mobile bar: what can be added, from any page. */
export function AddSheet({ open, onOpenChange, planning, onAddPlanning, onOpenImport }: AddSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted with the sheet: it always opens on the two choices. */}
        <AddChoices
          planning={planning}
          onAddPlanning={onAddPlanning}
          onOpenImport={onOpenImport}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function AddChoices({
  planning,
  onAddPlanning,
  onOpenImport,
  onClose,
}: Omit<AddSheetProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [addingShift, setAddingShift] = useState(false);
  if (addingShift) {
    return (
      <div className="p-4 pb-5 sm:p-5">
        <DialogTitle>Ajouter un shift</DialogTitle>
        <DialogDescription className="mb-4 mt-1">La date et la durée prévues.</DialogDescription>
        <ShiftForm planning={planning} onAddPlanning={onAddPlanning} onAdded={onClose} />
      </div>
    );
  }
  return (
    <div className="pb-3 pt-4 sm:pt-5">
      <DialogTitle className="px-4">Ajouter</DialogTitle>
      <DialogDescription className="sr-only">Choisissez ce que vous voulez ajouter.</DialogDescription>
      <ul className="rows-ruled mt-2">
        <li>
          <LinkRow
            onClick={() => {
              onClose();
              onOpenImport();
            }}
            lead={
              <span className="initials-tile">
                <ImagePlus size={19} strokeWidth={1.8} aria-hidden="true" />
              </span>
            }
            title="Importer des captures"
            meta="Vos courses livrées"
          />
        </li>
        <li>
          <LinkRow
            onClick={() => setAddingShift(true)}
            lead={
              <span className="initials-tile">
                <CalendarPlus size={19} strokeWidth={1.8} aria-hidden="true" />
              </span>
            }
            title="Ajouter un shift"
            meta="Un créneau à venir ou déjà fait"
          />
        </li>
      </ul>
    </div>
  );
}
