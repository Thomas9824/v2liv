import type { TaxProfile } from '../types/database';
import { TaxProfileForm } from './TaxProfileForm';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

interface TaxProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: TaxProfile | null;
  onSave: (profile: TaxProfile) => Promise<void>;
}

/** The same form from the page "Net et frais" and from the settings. */
export function TaxProfileDialog({ open, onOpenChange, profile, onSave }: TaxProfileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="p-4 pb-5 sm:p-5">
          <DialogTitle>Votre situation</DialogTitle>
          <DialogDescription className="mb-5 mt-1">
            {profile
              ? 'Le nouveau calcul s’applique à toutes les périodes.'
              : 'Elle sert à calculer ce qu’il vous reste après l’Urssaf.'}
          </DialogDescription>
          <TaxProfileForm
            profile={profile}
            onCancel={() => onOpenChange(false)}
            onSave={async (next) => {
              await onSave(next);
              onOpenChange(false);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
