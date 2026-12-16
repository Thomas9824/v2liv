import { AuthClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import type { Livraison, PlanningEntry } from '../types/database';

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

/** Accounts and tables only: the full client also ships realtime, storage and functions. */
export const supabase = {
  auth,
  from: (table: 'livraisons' | 'planning') => database.from(table),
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

/** Newest rows first. `expectedPages` are requested together instead of one after the other. */
async function fetchAll<Row>(
  table: 'livraisons' | 'planning',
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

export const fetchAllPlanning = () => fetchAll<PlanningEntry>('planning', 1);
