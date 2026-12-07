import { createClient } from '@supabase/supabase-js';
import type { GeocodeCache, Livraison, PlanningEntry } from '../types/database';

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
  : projectUrl;

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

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
  entry: Omit<PlanningEntry, 'id'>
): Promise<PlanningEntry> {
  const { data, error } = await supabase
    .from('planning')
    .insert(entry)
    .select('*')
    .single();

  if (error) throw error;
  return data as PlanningEntry;
}

export async function updatePlanning(
  id: number,
  changes: Partial<Omit<PlanningEntry, 'id'>>
): Promise<PlanningEntry> {
  const { data, error } = await supabase
    .from('planning')
    .update(changes)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return data as PlanningEntry;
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

export async function fetchAllLivraisons(): Promise<Livraison[]> {
  const allRows: Livraison[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('livraisons')
      .select('*')
      .order('id', { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...(data as Livraison[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

export async function fetchAllPlanning(): Promise<PlanningEntry[]> {
  const allRows: PlanningEntry[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('planning')
      .select('*')
      .order('id', { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...(data as PlanningEntry[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

export async function fetchAllGeocodeCache(): Promise<GeocodeCache[]> {
  const allRows: GeocodeCache[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('geocode_cache')
      .select('*')
      .order('adresse', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...(data as GeocodeCache[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}
