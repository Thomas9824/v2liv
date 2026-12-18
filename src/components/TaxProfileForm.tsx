import { useState, type ReactNode } from 'react';
import type { TaxProfile } from '../types/database';
import { REGIMES, getRegimeLabel, parseAmount } from '../lib/net';
import { formatNumber } from '../lib/analytics';
import { getErrorMessage } from './ShiftForm';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Switch } from './ui/switch';

interface TaxProfileFormProps {
  profile: TaxProfile | null;
  onSave: (profile: TaxProfile) => Promise<void>;
  onCancel?: () => void;
}

function Choice({
  label,
  hint,
  value,
  onChange,
  options,
}: {
  label: string;
  hint?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="text-[13px] font-medium text-[var(--ink)]">{label}</p>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-11 w-full">
          <SelectValue placeholder="Choisir" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <p className="text-xs leading-relaxed text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

const REGIME_IDS: TaxProfile['regime'][] = ['bic_commercial', 'bic_artisan', 'bnc', 'autre'];
const BRACKETS = ['0', '11', '30', '41', '45'];

/** Nothing is chosen in advance: a wrong regime would give wrong amounts without a word. */
export function TaxProfileForm({ profile, onSave, onCancel }: TaxProfileFormProps) {
  const [regime, setRegime] = useState<string>(profile?.regime ?? '');
  const [frequence, setFrequence] = useState<string>(profile?.frequence ?? '');
  const [impot, setImpot] = useState<string>(profile?.impot ?? '');
  const [acre, setAcre] = useState(profile?.acre ?? false);
  const [start, setStart] = useState(profile?.debut_activite ?? '');
  const [rate, setRate] = useState(
    profile?.taux_autre == null ? '' : String(profile.taux_autre).replace('.', ',')
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const other = regime === 'autre';
  const micro = regime && !other ? REGIMES[regime as keyof typeof REGIMES] : null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedRate = parseAmount(rate);
    if (!regime || !frequence || (!other && !impot)) {
      setError('Répondez à chaque question pour calculer votre net.');
      return;
    }
    if (other && (parsedRate === null || parsedRate > 100)) {
      setError('Indiquez un taux entre 0 et 100 %.');
      return;
    }
    if (!other && acre && !start) {
      setError('Indiquez votre date de début d’activité : elle fixe le taux et la fin de l’Acre.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        regime: regime as TaxProfile['regime'],
        frequence: frequence as TaxProfile['frequence'],
        impot: other ? '0' : (impot as TaxProfile['impot']),
        acre: !other && acre,
        debut_activite: !other && acre ? start : null,
        taux_autre: other ? parsedRate : null,
      });
    } catch (caught) {
      setError(getErrorMessage(caught, 'Impossible d’enregistrer votre situation.'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <Choice
        label="Votre statut"
        value={regime}
        onChange={setRegime}
        options={REGIME_IDS.map((id) => ({ value: id, label: getRegimeLabel(id) }))}
        hint={
          micro
            ? `${formatNumber(micro.social, 1)} % de cotisations et ${formatNumber(micro.training, 1)} % de formation.`
            : 'Il figure sur votre espace autoentrepreneur.urssaf.fr. Un livreur relève en général des prestations commerciales ou artisanales.'
        }
      />
      {other && (
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[var(--ink)]">
          Part retenue sur vos revenus, en %
          <Input inputMode="decimal" placeholder="45" value={rate} onChange={(event) => setRate(event.target.value)} />
          <span className="text-xs font-normal leading-relaxed text-[var(--muted)]">
            Cotisations et impôt compris. Votre comptable peut vous la donner.
          </span>
        </label>
      )}
      <Choice
        label="Vous déclarez à l’Urssaf"
        value={frequence}
        onChange={setFrequence}
        options={[
          { value: 'mensuelle', label: 'Tous les mois' },
          { value: 'trimestrielle', label: 'Tous les trimestres' },
        ]}
      />
      {!other && (
        <>
          <Choice
            label="Votre impôt sur le revenu"
            value={impot}
            onChange={setImpot}
            options={[
              { value: 'liberatoire', label: 'Versement libératoire' },
              ...BRACKETS.map((bracket) => ({
                value: bracket,
                label: bracket === '0' ? 'Non imposable' : `Tranche à ${bracket} %`,
              })),
            ]}
            hint="Versement libératoire : l’impôt part avec chaque déclaration Urssaf. Sinon, choisissez la tranche la plus haute de votre avis d’impôt."
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-[var(--ink)]">J’ai obtenu l’Acre</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                  Cotisations réduites pendant environ un an après la création.
                </p>
              </div>
              <Switch label="J’ai obtenu l’Acre" checked={acre} onCheckedChange={setAcre} />
            </div>
            {acre && (
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[var(--ink)]">
                Début d’activité
                <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
              </label>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-[var(--status-error)]">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
            Annuler
          </Button>
        )}
        <Button type="submit" disabled={saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </div>
    </form>
  );
}
