import { navigate } from '../../lib/navigation';
import { splitHash } from '../../lib/route';

export const ANALYTICS_SECTIONS = [
  { id: 'resume', label: 'Résumé' },
  { id: 'records', label: 'Records' },
  { id: 'leviers', label: 'Leviers' },
  { id: 'creneaux', label: 'Créneaux' },
  { id: 'evolution', label: 'Évolution' },
  { id: 'pourboires', label: 'Pourboires' },
  { id: 'trajets', label: 'Trajets' },
] as const;

export type AnalyticsSection = (typeof ANALYTICS_SECTIONS)[number]['id'];

/** The section is part of the address: the back button and a reload keep it. */
export function readSection(hash: string): AnalyticsSection {
  const name = splitHash(hash).path[1];
  return ANALYTICS_SECTIONS.find(({ id }) => id === name)?.id ?? 'resume';
}

export function openSection(section: AnalyticsSection) {
  navigate(section === 'resume' ? 'analytics' : `analytics/${section}`);
}

/** Opens the orders behind a figure. The key of a period is also its name in the address. */
export function openPeriod(key: string, filtre?: string) {
  navigate('courses', { periode: key, filtre });
}
