import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Repair } from '../types/database';
import { formatCurrency } from '../lib/analytics';
import { parseAmount } from '../lib/net';
import { getErrorMessage, toInputValue } from './ShiftForm';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { DateTile } from './ui/list-row';

interface RepairsCardProps {
  /** Those of the period on screen. */
  repairs: Repair[];
  hideAmounts: boolean;
  onAdd: (repair: Omit<Repair, 'id'>) => Promise<void>;
  onRemove: (id: number) => Promise<void>;
}

export function RepairsCard({ repairs, hideAmounts, onAdd, onRemove }: RepairsCardProps) {
  const [date, setDate] = useState(() => toInputValue(new Date()));
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (caught) {
      setError(getErrorMessage(caught, fallback));
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const montant = parseAmount(amount);
    const libelle = label.trim();
    if (!date || !libelle || !montant || montant >= 100000) {
      setError('Indiquez une date, ce qui a été réparé et un montant, par exemple 45,90.');
      return;
    }
    void run(async () => {
      await onAdd({ date, libelle, montant });
      setLabel('');
      setAmount('');
    }, 'Impossible d’ajouter ces frais.');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Frais de réparation</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleAdd} className="grid grid-cols-2 items-end gap-3">
          <label className="col-span-2 flex min-w-0 flex-col gap-1.5 text-2xs text-[var(--muted)]">
            Réparation
            <Input
              value={label}
              maxLength={80}
              placeholder="Pneu, freins, batterie…"
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-[var(--muted)]">
            Date
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-2xs text-[var(--muted)]">
            Montant (€)
            <Input
              inputMode="decimal"
              value={amount}
              placeholder="45,90"
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy} className="col-span-2">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Ajouter
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-3 text-xs text-[var(--status-error)]">
            {error}
          </p>
        )}
      </CardContent>
      {repairs.length === 0 ? (
        <p className="border-t border-[var(--line)] px-4 py-5 text-[13px] text-[var(--muted)] sm:px-5">
          Aucune réparation sur cette période.
        </p>
      ) : (
        <ul className="border-t border-[var(--line)]">
          {repairs.map((repair) => (
            <li
              key={repair.id}
              className="flex min-h-[4.25rem] items-center gap-3 border-b border-[var(--line)] px-4 py-2.5 last:border-0 sm:px-5"
            >
              <DateTile date={new Date(`${repair.date}T12:00:00`)} />
              <span className="min-w-0 flex-1">
                <span className="row-title">{repair.libelle}</span>
                <span className="row-meta">{formatCurrency(Number(repair.montant), hideAmounts)}</span>
              </span>
              {confirming === repair.id ? (
                <span className="flex shrink-0 gap-1">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    Annuler
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="text-[var(--status-error)]"
                    disabled={busy}
                    onClick={() => void run(() => onRemove(repair.id), 'Impossible de supprimer ces frais.')}
                  >
                    Supprimer
                  </Button>
                </span>
              ) : (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Supprimer ${repair.libelle}`}
                  onClick={() => setConfirming(repair.id)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
