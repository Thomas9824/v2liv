export const ANALYTICS_SECTIONS = [
  { id: 'resume', label: 'Résumé' },
  { id: 'creneaux', label: 'Créneaux' },
  { id: 'evolution', label: 'Évolution' },
  { id: 'pourboires', label: 'Pourboires' },
  { id: 'trajets', label: 'Trajets' },
] as const;

export type AnalyticsSection = (typeof ANALYTICS_SECTIONS)[number]['id'];

/** The section is part of the address: the back button and a reload keep it. */
export function readSection(hash: string): AnalyticsSection {
  const name = hash.replace(/^#\/?/, '').split('/')[1];
  return ANALYTICS_SECTIONS.find(({ id }) => id === name)?.id ?? 'resume';
}

export function openSection(section: AnalyticsSection) {
  window.location.hash = section === 'resume' ? '/analytics' : `/analytics/${section}`;
}
