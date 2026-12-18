import { useCallback, useEffect, useRef, useState } from 'react';
import type { Repair, TaxProfile } from '../types/database';
import {
  deleteRepair,
  fetchAllRepairs,
  fetchTaxProfile,
  insertRepair,
  saveTaxProfile,
} from '../lib/supabase';
import { getErrorMessage } from './ShiftForm';

interface FinancesData {
  userId: string;
  /** Null until the user has described their situation. */
  profile: TaxProfile | null;
  repairs: Repair[];
}

export interface Finances {
  data: FinancesData | null;
  error: string | null;
  reload: () => void;
  saveProfile: (profile: TaxProfile) => Promise<void>;
  addRepair: (repair: Omit<Repair, 'id'>) => Promise<void>;
  removeRepair: (id: number) => Promise<void>;
}

/** The situation and the repairs of the user, read when their page is first opened. */
export function useFinances(userId: string | undefined, active: boolean): Finances {
  const [stored, setStored] = useState<FinancesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  // Never shows the figures of the previous account.
  const data = stored?.userId === userId ? stored : null;

  const reload = useCallback(() => {
    if (!userId) return;
    const request = ++requestId.current;
    setError(null);
    Promise.all([fetchTaxProfile(), fetchAllRepairs()]).then(
      ([profile, repairs]) => {
        if (request === requestId.current) setStored({ userId, profile, repairs });
      },
      (caught: unknown) => {
        if (request === requestId.current) {
          setError(getErrorMessage(caught, 'Impossible de charger votre situation.'));
        }
      }
    );
  }, [userId]);

  useEffect(() => {
    if (active && !data) reload();
  }, [active, data, reload]);

  const change = (update: (current: FinancesData) => FinancesData) =>
    setStored((current) => (current && current.userId === userId ? update(current) : current));

  return {
    data,
    error,
    reload,
    saveProfile: async (next) => {
      const profile = await saveTaxProfile(next);
      change((current) => ({ ...current, profile }));
    },
    addRepair: async (next) => {
      const repair = await insertRepair(next);
      change((current) => ({ ...current, repairs: [repair, ...current.repairs] }));
    },
    removeRepair: async (id) => {
      await deleteRepair(id);
      change((current) => ({ ...current, repairs: current.repairs.filter((repair) => repair.id !== id) }));
    },
  };
}
