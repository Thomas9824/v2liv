import { AuthClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import type { Livraison, PlanningEntry, Repair, ShiftInput, TaxProfile } from '../types/database';
import { getShiftDayType, withDayType } from './planningDuration';

const isDev = import.meta.env.DEV;
const projectUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!projectUrl || !supabaseKey) {
  throw new Error(
    'Configurez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY avant de démarrer V2Liv.'
  );
}

const supabaseUrl = isDev
  ? `${window.location.origin}/supabase-proxy`
  : projectUrl.replace(/\/+$/, '');

const auth = new AuthClient({
  url: `${supabaseUrl}/auth/v1`,
  headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
  // Same key as the full Supabase client: open sessions stay open.
  storageKey: `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`,
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: true,
  flowType: 'pkce',
});

const database = new PostgrestClient(`${supabaseUrl}/rest/v1`, {
  fetch: async (input, init) => {
    const { data } = await auth.getSession();
    const headers = new Headers(init?.headers);
    headers.set('apikey', supabaseKey);
    headers.set('Authorization', `Bearer ${data.session?.access_token ?? supabaseKey}`);
    return fetch(input, { ...init, headers });
  },
});

type TableName = 'livraisons' | 'planning' | 'profil_fiscal' | 'frais_reparation';

/** Accounts and tables only: the full client also ships realtime, storage and functions. */
export const supabase = {
  auth,
  from: (table: TableName) => database.from(table),
};

const PAGE_SIZE = 1000;

export async function insertLivraisons(
  rows: Array<Omit<Livraison, 'id'>>
): Promise<Livraison[]> {
  const { data, error } = await supabase
    .from('livraisons')
    .insert(rows)
    .select('*');

  if (error) throw error;
  return (data ?? []) as Livraison[];
}

export async function updateLivraison(
  id: number,
  changes: Partial<Omit<Livraison, 'id'>>
): Promise<Livraison> {
  const { data, error } = await supabase
    .from('livraisons')
    .update(changes)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return data as Livraison;
}

export async function deleteLivraison(id: number): Promise<void> {
  const { error } = await supabase
    .from('livraisons')
    .delete()
    .eq('id', id)
    .select('id')
    .single();

  if (error) throw error;
}

export async function insertPlanning(
  entry: ShiftInput
): Promise<PlanningEntry> {
  const { data, error } = await supabase
    .from('planning')
    .insert({ ...entry, TYPE: getShiftDayType(entry.Date) })
    .select('*')
    .single();

  if (error) throw error;
  return withDayType(data as PlanningEntry);
}

export async function updatePlanning(
  id: number,
  changes: ShiftInput
): Promise<PlanningEntry> {
  const { data, error } = await supabase
    .from('planning')
    .update({ ...changes, TYPE: getShiftDayType(changes.Date) })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return withDayType(data as PlanningEntry);
}

export async function deletePlanning(id: number): Promise<void> {
  const { error } = await supabase
    .from('planning')
    .delete()
    .eq('id', id)
    .select('id')
    .single();

  if (error) throw error;
}

/** Newest rows first. `expectedPages` are requested together instead of one after the other. */
async function fetchAll<Row>(
  table: TableName,
  expectedPages: number
): Promise<Row[]> {
  const fetchPage = async (page: number) => {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order('id', { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) throw error;
    return (data ?? []) as Row[];
  };

  const pages = await Promise.all(
    Array.from({ length: expectedPages }, (_, page) => fetchPage(page))
  );
  while (pages[pages.length - 1].length === PAGE_SIZE) {
    pages.push(await fetchPage(pages.length));
  }
  return pages.flat();
}

export const fetchAllLivraisons = () => fetchAll<Livraison>('livraisons', 2);

export const fetchAllPlanning = async () =>
  (await fetchAll<PlanningEntry>('planning', 1)).map(withDayType);

export const fetchAllRepairs = () => fetchAll<Repair>('frais_reparation', 1);

/** Null until the user has described their situation. */
export async function fetchTaxProfile(): Promise<TaxProfile | null> {
  const { data, error } = await supabase.from('profil_fiscal').select('*').maybeSingle();
  if (error) throw error;
  return data as TaxProfile | null;
}

/** The owner is filled in by the database. */
export async function saveTaxProfile(profile: TaxProfile): Promise<TaxProfile> {
  const { regime, frequence, impot, acre, debut_activite, taux_autre } = profile;
  const { data, error } = await supabase
    .from('profil_fiscal')
    .upsert({ regime, frequence, impot, acre, debut_activite, taux_autre }, { onConflict: 'user_id' })
    .select('*')
    .single();
  if (error) throw error;
  return data as TaxProfile;
}

export async function insertRepair(repair: Omit<Repair, 'id'>): Promise<Repair> {
  const { data, error } = await supabase
    .from('frais_reparation')
    .insert(repair)
    .select('*')
    .single();
  if (error) throw error;
  return data as Repair;
}

export async function deleteRepair(id: number): Promise<void> {
  const { error } = await supabase
    .from('frais_reparation')
    .delete()
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
}
